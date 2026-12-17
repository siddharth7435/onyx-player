/*!
 * ONYX web bridge — gives the original app bundle everything the Electron
 * shell used to provide, so ONE UI runs unmodified in three places:
 *
 *   1. a browser, backed by the ONYX Node server (yt-dlp engine)
 *   2. the Android app, backed by the on-device NewPipe extractor
 *   3. anywhere else — falling through to the bundle's own public mirrors
 *
 * It also wires:
 *   • Media Session / native MediaSession → lock screen, notification,
 *     Bluetooth headset, car stereo and Android Auto controls
 *   • the native playback service → music survives screen-off & backgrounding
 *   • the PWA glue (manifest, service worker, install prompt)
 *
 * Loaded before the app bundle. Defensive by design: if anything in here fails,
 * the deck still boots — it just loses the platform niceties.
 */
(function () {
  'use strict'

  /* ---------------------------------------------------------------- */
  /* 0. environment                                                    */
  /* ---------------------------------------------------------------- */

  var CAP = (function () {
    try {
      return window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()
        ? window.Capacitor
        : null
    } catch (e) {
      return null
    }
  })()

  var NATIVE = !!(CAP && CAP.Plugins)
  var isAndroid = !!(CAP && CAP.getPlatform && CAP.getPlatform() === 'android')

  /** Native extractor plugin (Android). */
  function extractor() {
    if (!NATIVE) return null
    var p = CAP.Plugins.OnyxYtExtractor
    return p && typeof p.search === 'function' ? p : null
  }

  /** Native playback-session plugin (Android). */
  function session() {
    if (!NATIVE) return null
    return CAP.Plugins.OnyxSession || null
  }

  var TOKEN = (function () {
    try {
      var qs = new URLSearchParams(location.search)
      var fromUrl = qs.get('k') || qs.get('token')
      if (fromUrl) {
        localStorage.setItem('onyx.token', fromUrl)
        return fromUrl
      }
      return localStorage.getItem('onyx.token') || ''
    } catch (e) {
      return ''
    }
  })()

  /* ---------------------------------------------------------------- */
  /* 1. transports                                                     */
  /* ---------------------------------------------------------------- */

  /** --- 1a. ONYX Node backend (browser) --------------------------------- */
  function api(pathname, params, opts) {
    var url = pathname
    var qs = new URLSearchParams(params || {})
    if (TOKEN) qs.set('k', TOKEN)
    var keys = []
    qs.forEach(function (v, k) {
      keys.push(k)
    })
    if (keys.length) url += '?' + qs.toString()
    var ctrl = new AbortController()
    var timer = setTimeout(function () {
      ctrl.abort()
    }, (opts && opts.timeout) || 75000)
    return fetch(url, { signal: ctrl.signal, credentials: 'same-origin' })
      .then(function (r) {
        return r.json().catch(function () {
          throw new Error('Bad response from ONYX backend (HTTP ' + r.status + ')')
        })
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') throw new Error('ONYX backend timed out')
        throw err
      })
      .finally(function () {
        clearTimeout(timer)
      })
  }

  var httpTransport = {
    name: 'server',
    search: function (q, page) {
      return api('/api/search', { q: q, page: page }, { timeout: 60000 })
    },
    resolve: function (id, quality) {
      return api('/api/resolve', { id: id, quality: quality || 'best' }, { timeout: 80000 })
    },
    engineStatus: function () {
      return api('/api/engine/status', {})
    },
    updateEngine: function () {
      return api('/api/engine/update', {}, { timeout: 180000 })
    },
  }

  /** --- 1b. on-device extractor (Android) ------------------------------- */
  var nativeTransport = {
    name: 'device',
    search: function (q, page) {
      var ex = extractor()
      if (!ex) throw new Error('on-device extractor unavailable')
      return ex.search({ query: q, page: page }).then(function (r) {
        var items = (r && r.results) || []
        // Capacitor hands JSArray back as a plain array-ish object
        if (!Array.isArray(items) && items.length === undefined) items = []
        var list = []
        for (var i = 0; i < items.length; i++) list.push(items[i])
        return {
          ok: true,
          results: list.map(function (x) {
            return {
              id: x.id,
              title: x.title || 'Untitled',
              artist: x.artist || 'Unknown artist',
              duration: typeof x.duration === 'number' ? x.duration : null,
              thumb: x.thumb || 'https://i.ytimg.com/vi/' + x.id + '/hqdefault.jpg',
            }
          }),
          hasMore: !!r.hasMore,
          page: page,
        }
      })
    },
    resolve: function (id, quality) {
      var ex = extractor()
      if (!ex) throw new Error('on-device extractor unavailable')
      return ex.resolve({ id: id, quality: quality || 'best' }).then(function (r) {
        var streams = (r && r.streams) || []
        if (!streams.length) throw new Error('no playable streams')
        var candidates = []
        for (var i = 0; i < streams.length; i++) {
          candidates.push({
            url: streams[i].url,
            codec: streams[i].codec || 'audio/webm',
            abr: streams[i].abr || 0,
          })
        }
        // Last resort mirrors, exactly like the web build's ladder
        var mirrors = mirrorCandidates(id, quality)
        for (var j = 0; j < mirrors.length; j++) candidates.push(mirrors[j])
        return {
          ok: true,
          url: candidates[0].url,
          codec: candidates[0].codec,
          abr: candidates[0].abr,
          duration: typeof r.duration === 'number' ? r.duration : null,
          title: r.title || null,
          candidates: candidates,
        }
      })
    },
    engineStatus: function () {
      var ex = extractor()
      if (!ex) return Promise.resolve({ ok: false, error: 'extractor unavailable' })
      return ex.ping().then(function (p) {
        return {
          ok: true,
          version: 'device · newpipe ' + ((p && p.version) || ''),
          bundled: true,
          engine: (p && p.engine) || 'newpipe-extractor',
        }
      })
    },
    updateEngine: function () {
      // A compiled engine cannot self-update; report its identity instead.
      return nativeTransport.engineStatus()
    },
  }

  /** --- 1c. public mirrors (last resort, used by every platform) -------- */
  var PIPED = [
    'https://api.piped.private.coffee',
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.darkness.services',
    'https://pipedapi.reallyaweso.me',
    'https://pipedapi.leptons.xyz',
  ]
  var INVIDIOUS = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.f5.si', 'https://iv.melmac.space']

  function mirrorHosts() {
    var hosts = PIPED.slice()
    try {
      var saved = JSON.parse(localStorage.getItem('onyx.pool') || 'null')
      if (saved && saved.ranked && Date.now() - saved.at < 6 * 3600 * 1000) hosts = saved.ranked
    } catch (e) {}
    return hosts
  }

  function mirrorGet(path, timeoutMs) {
    var hosts = mirrorHosts();
    var each = Math.min(timeoutMs || 6000, 2200);
    function attempt(index) {
      if (index >= hosts.length) return Promise.reject(new Error('Online source unavailable. Try again later or play a local file.'));
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort() }, each);
      return fetch(hosts[index] + path, { signal: ctrl.signal })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
        .finally(function () { clearTimeout(timer) })
        .catch(function () { return attempt(index + 1) });
    }
    return attempt(0);
  }

  function videoIdOf(url) {
    var m = /[?&]v=([\w-]{6,20})/.exec(url || '')
    return m ? m[1] : null
  }

  function mirrorSearch(q) {
    return mirrorGet('/search?q=' + encodeURIComponent(q) + '&filter=music_songs').then(function (d) {
      var out = []
      var items = (d && d.items) || []
      for (var i = 0; i < items.length; i++) {
        var it = items[i]
        var id = videoIdOf(it.url)
        if (!id || !it.title) continue
        out.push({
          id: id,
          title: it.title,
          artist: it.uploaderName || 'Unknown artist',
          duration: typeof it.duration === 'number' && it.duration > 0 ? it.duration : null,
          thumb: it.thumbnail || 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
        })
      }
      return { ok: true, results: out, hasMore: false, page: 0 }
    })
  }

  function invidiousStream(id, itag, hostIndex) {
    var host = INVIDIOUS[(hostIndex || 0) % INVIDIOUS.length]
    return host + '/latest_version?id=' + id + '&itag=' + itag + '&local=true'
  }

  function mirrorCandidates(id, quality) {
    var itags = quality === 'eco' ? ['140', '139'] : ['251', '140']
    var out = []
    itags.forEach(function (t, i) {
      out.push({ url: invidiousStream(id, t, 0), codec: 'm4a/opus', abr: 0 })
      out.push({ url: invidiousStream(id, t, 1), codec: 'm4a/opus', abr: 0 })
    })
    return out
  }

  function mirrorResolve(id, quality) {
    return Promise.reject(new Error('__mirror_direct__')).catch(function () {
      // Try a structured resolve first (bitrate-accurate), then hand the
      // ladder's own candidates to the player.
      return mirrorGet('/streams/' + id, 4000).then(function (d) {
        var streams = ((d && d.audioStreams) || []).filter(function (s) {
          return s && s.url
        })
        streams.sort(function (a, b) {
          return (b.bitrate || 0) - (a.bitrate || 0)
        })
        var pick = quality === 'eco' ? streams[streams.length - 1] : streams[0]
        var candidates = []
        if (pick) {
          candidates.push({
            url: pick.url,
            codec: String(pick.codec || pick.format || 'webm').toLowerCase(),
            abr: Math.round((pick.bitrate || 0) / 1000),
          })
        }
        mirrorCandidates(id, quality).forEach(function (c) {
          candidates.push(c)
        })
        return {
          ok: true,
          url: candidates[0].url,
          codec: candidates[0].codec,
          abr: candidates[0].abr,
          duration: typeof d.duration === 'number' ? d.duration : null,
          title: d.title || null,
          candidates: candidates,
        }
      })
    })
  }

  /* --- 1d. the ladder ------------------------------------------------- */
  var primary = null // resolved once at boot
  var engineListeners = []
  var engineSource = null

  var primaryTriedAt = 0
  var PRIMARY_RETRY_MS = 20000

  function choosePrimary() {
    // Static web build: no same-origin API server exists on GitHub Pages.
    return Promise.resolve(extractor() ? nativeTransport : null)
  }

  function emitEngine(snap) {
    engineListeners.forEach(function (fn) {
      try {
        fn(snap)
      } catch (e) {}
    })
  }

  function startEngineStream() { /* no server event stream in this static build */ }

  var safe = function (p) {
    return p.catch(function (e) {
      return { ok: false, error: (e && e.message) || String(e) }
    })
  }

  function searchWithFallback(q, page) {
    var run = function (t) {
      return t.search(q, page).catch(function (err) {
        if (t === mirrorTransport) throw err
        // one hop down the ladder before giving up
        return mirrorTransport.search(q, page).catch(function () {
          throw err
        })
      })
    }
    return safe(
      choosePrimary().then(function (t) {
        if (!t) return mirrorTransport.search(q, page)
        return run(t)
      }),
    )
  }

  function resolveWithFallback(id, quality) {
    return safe(
      choosePrimary().then(function (t) {
        if (!t) return mirrorResolve(id, quality)
        return t.resolve(id, quality).catch(function (err) {
          return mirrorResolve(id, quality).catch(function () {
            throw err
          })
        })
      }),
    )
  }

  var mirrorTransport = {
    name: 'mirror',
    search: mirrorSearch,
    resolve: mirrorResolve,
  }

  /** The exact surface electron/preload.cjs used to expose. */
  window.onyx = {
    search: function (payload) {
      var p = typeof payload === 'string' ? { q: payload, page: 0 } : payload || {}
      var q = String(p.q || '').trim(), id = null
      if (/^[A-Za-z0-9_-]{11}$/.test(q)) id = q
      else try { var u = new URL(q); if (/^(www\.|m\.)?youtube\.com$/.test(u.hostname)) id = u.searchParams.get('v') || (/^\/(?:shorts|embed)\/([\w-]{11})/.exec(u.pathname)||[])[1]; else if (u.hostname === 'youtu.be') id = u.pathname.split('/')[1] } catch (_) {}
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return Promise.resolve({ok:true,results:[{id:id,title:'YouTube video '+id,artist:'YouTube',duration:null,thumb:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'}],hasMore:false,page:0})
      return searchWithFallback(q, p.page || 0)
    },
    resolve: function (id, quality) {
      return resolveWithFallback(id, quality || 'best')
    },
    meta: function () {
      return safe(
        Promise.resolve({ ok: true, version: isAndroid ? 'android' : 'web', platform: isAndroid ? 'android' : 'web' }),
      )
    },
    engineStatus: function () {
      return safe(
        choosePrimary().then(function (t) {
          if (!t || !t.engineStatus) return { ok: false, error: 'no engine' }
          return t.engineStatus()
        }),
      )
    },
    updateEngine: function () {
      return safe(
        choosePrimary().then(function (t) {
          if (!t || !t.updateEngine) return { ok: false, error: 'no engine' }
          return t.updateEngine()
        }),
      )
    },
    onEngineState: function (fn) {
      engineListeners.push(fn)
      startEngineStream()
      return function () {
        engineListeners = engineListeners.filter(function (f) {
          return f !== fn
        })
      }
    },
    // No OS window to drive inside a browser/WebView; the matching buttons are
    // hidden by onyx-web.css. No-ops so a stray call can never throw.
    win: {
      min: function () {},
      max: function () {},
      close: function () {},
    },
    onMaximized: function () {
      return function () {}
    },
    isWeb: !NATIVE,
    isNative: NATIVE,
  }

  /* ---------------------------------------------------------------- */
  /* 2. media session (+ native playback service)                      */
  /* ---------------------------------------------------------------- */

  function abs(u) {
    try {
      return new URL(u, location.href).href
    } catch (e) {
      return u
    }
  }

  function artworkFor(track) {
    if (!track) return []
    var thumb = track.thumb
    if (!thumb && track.id && /^[\w-]{6,20}$/.test(track.id)) {
      thumb = 'https://i.ytimg.com/vi/' + track.id + '/hqdefault.jpg'
    }
    if (!thumb) return []
    var hi = thumb.replace(/hqdefault|mqdefault|sddefault|maxresdefault/, 'hqdefault')
    var out = []
    var seen = {}
    ;[thumb, hi].forEach(function (u) {
      if (u && !seen[u]) {
        seen[u] = 1
        out.push({ src: u.indexOf('http') === 0 ? u : abs(u), sizes: '512x512', type: 'image/jpeg' })
      }
    })
    return out
  }

  /** Remote commands arrive here from the native service (headset, lock
   *  screen, car stereo, Android Auto). */
  function remoteCommand(cmd) {
    var api = window.__ONYX__
    if (!api || !api.store || !api.player) return
    var st = api.store.getState()
    try {
      if (cmd === 'toggle') {
        st.toggle()
      } else if (cmd === 'next') {
        st.next()
      } else if (cmd === 'prev') {
        st.prev()
      } else if (cmd && cmd.indexOf('seek:') === 0) {
        var t = parseFloat(cmd.slice(5))
        if (isFinite(t) && t >= 0) api.player.seek(t)
      }
    } catch (e) {}
  }

  function wireMediaSession() {
    var hasWeb = 'mediaSession' in navigator
    var ses = session()
    if (!hasWeb && !ses) return

    var api = null
    var tries = 0

    function attach() {
      api = window.__ONYX__
      if (!api || !api.store) {
        if (tries++ < 200) setTimeout(attach, 100)
        return
      }
      var store = api.store
      var player = api.player
      var lastMeta = ''
      var lastSent = ''

      /** push state to the native service (Android background playback) */
      function pushNative(force) {
        if (!ses) return
        var st = store.getState()
        var t = st.current
        var pos = { t: 0, d: 0 }
        try {
          pos = player.getPosition()
        } catch (e) {}
        var payload = {
          title: t ? t.title || '' : '',
          artist: t ? t.artist || '' : '',
          album: t ? 'ONYX • ' + (t.source === 'audius' ? 'Audius' : t.local ? 'Local file' : 'YouTube') : 'ONYX',
          artwork: t ? abs((t.thumb || '').indexOf('http') === 0 ? t.thumb : t.thumb || '') : '',
          playing: st.status === 'playing',
          duration: t && Number.isFinite(t.duration) ? Math.round(t.duration) : 0,
          position: Math.round(pos.t || 0),
        }
        var key = JSON.stringify([payload.title, payload.artist, payload.playing, payload.duration])
        if (!force && key === lastSent) return
        lastSent = key
        try {
          ses.update(payload).catch(function () {})
        } catch (e) {}
      }

      function applyMetadata() {
        if (!hasWeb) return
        var st = store.getState()
        var t = st.current
        if (!t) {
          try {
            navigator.mediaSession.metadata = null
          } catch (e) {}
          return
        }
        var dur = Number.isFinite(t.duration) && t.duration > 0 ? Math.round(t.duration) : undefined
        var key = t.id + '|' + t.title + '|' + t.artist + '|' + dur
        if (key === lastMeta) return
        lastMeta = key
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: t.title || 'ONYX',
            artist: t.artist || 'ONYX Audio Deck',
            album: 'ONYX • ' + (t.source === 'audius' ? 'Audius' : t.local ? 'Local file' : 'YouTube'),
            artwork: artworkFor(t),
          })
        } catch (e) {}
        if (!dur) return
        try {
          var pos = player && player.getPosition ? player.getPosition() : { t: 0 }
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: 1,
            position: Math.min(dur, Math.max(0, pos.t || 0)),
          })
        } catch (e) {}
      }

      function applyState() {
        if (!hasWeb) return
        var st = store.getState()
        var state =
          st.status === 'playing' ? 'playing' : st.status === 'paused' ? 'paused' : st.status === 'loading' ? 'playing' : 'none'
        try {
          navigator.mediaSession.playbackState = state
        } catch (e) {}
      }

      function safeHandler(name, fn) {
        if (!hasWeb) return
        try {
          navigator.mediaSession.setActionHandler(name, fn)
        } catch (e) {}
      }

      safeHandler('play', function () {
        if (store.getState().status !== 'playing') store.getState().toggle()
      })
      safeHandler('pause', function () {
        if (store.getState().status === 'playing') store.getState().toggle()
      })
      safeHandler('stop', function () {
        if (store.getState().status === 'playing') store.getState().toggle()
      })
      safeHandler('nexttrack', function () {
        store.getState().next()
      })
      safeHandler('previoustrack', function () {
        store.getState().prev()
      })
      safeHandler('seekbackward', function (d) {
        try {
          player.seek(Math.max(0, player.getPosition().t - ((d && d.seekOffset) || 10)))
        } catch (e) {}
      })
      safeHandler('seekforward', function (d) {
        try {
          player.seek(player.getPosition().t + ((d && d.seekOffset) || 10))
        } catch (e) {}
      })
      safeHandler('seekto', function (d) {
        try {
          if (d && typeof d.seekTime === 'number') player.seek(d.seekTime)
        } catch (e) {}
      })

      // the native service calls this
      if (typeof api.remote !== 'function') api.remote = remoteCommand

      // attach the native service once, then keep it fed
      if (ses) {
        try {
          ses.attach().catch(function () {})
        } catch (e) {}
      }

      store.subscribe(function () {
        applyMetadata()
        applyState()
        pushNative(false)
      })
      applyMetadata()
      applyState()
      pushNative(true)

      setInterval(function () {
        var st = store.getState()
        if (st.status !== 'playing') return
        pushNative(false)
        if (!hasWeb) return
        try {
          var pos = player.getPosition()
          if (!pos || !pos.d) return
          navigator.mediaSession.setPositionState({
            duration: pos.d,
            playbackRate: 1,
            position: Math.min(pos.d, Math.max(0, pos.t || 0)),
          })
        } catch (e) {}
      }, 5000)
    }

    attach()
  }

  /* ---------------------------------------------------------------- */
  /* 3. DOM passes + PWA glue                                          */
  /* ---------------------------------------------------------------- */

  function patchDom() {
    // 1. mobile-friendly media elements
    document.querySelectorAll('audio').forEach(function (el) {
      el.setAttribute('playsinline', '')
      el.setAttribute('preload', 'auto')
      try {
        el.disableRemotePlayback = false
      } catch (e) {}
    })

    // 2. The desktop title-bar controls are pure OS window chrome; tag them so
    //    onyx-web.css can hide them (window.onyx makes the bundle render them).
    document.querySelectorAll('button:not([data-onyx-tagged])').forEach(function (b) {
      var t = b.getAttribute('title')
      if (t === 'Minimize' || t === 'Maximize' || t === 'Close') {
        b.setAttribute('data-onyx-tagged', '1')
        b.setAttribute('data-onyx-windowctl', t.toLowerCase())
      }
    })

    // 3. The sidebar status strip is a non-wrapping flex row in the desktop
    //    bundle, so its caption overflows its own box and slides under the
    //    FILES button. Tag it and let the stylesheet lay it out properly.
    var spans = document.querySelectorAll('span:not([data-onyx-caption])')
    for (var i = 0; i < spans.length; i++) {
      var txt = (spans[i].textContent || '').trim()
      if (txt.indexOf('NO ACCOUNTS') === 0 && txt.length < 140) {
        spans[i].setAttribute('data-onyx-caption', '')
        if (spans[i].parentElement) spans[i].parentElement.setAttribute('data-onyx-footer', '')
      }
    }
  }

  function watchDom() {
    // Avoid rescanning the entire React tree on every animation/update.
    patchDom(); [400, 1200, 3000].forEach(function(ms){setTimeout(patchDom,ms)})
  }

  // Static assets are hosted as ordinary files; no missing service worker or backend polling.
  function registerSW() {}
  function healthWatch() {}

  function boot() {
    wireMediaSession()
    watchDom()
    registerSW()
    healthWatch()
    choosePrimary().then(function (t) {
      if (t) {
        console.info('[ONYX] streaming via:', t.name)
      } else {
        console.info('[ONYX] no local engine — using the bundle’s public mirrors')
      }
    })

  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
