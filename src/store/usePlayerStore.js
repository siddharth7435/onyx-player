/**
 * Global player state v2 (zustand).
 *
 *  - Paged infinite search (yt-dlp playlist slicing) + recent searches
 *  - Gapless orchestration: resolve-ahead → deck prime → sample-timed swap
 *  - Local lossless files (FLAC/WAV/…) via the buffer transport
 *  - Network-adaptive stream quality ('best' | 'eco')
 */
import { create } from 'zustand'
import { engine } from '../audio/engineSingleton'
import { dominantColor } from '../utils/color'
import { netQuality } from '../utils/net'
import { storage } from '../utils/storage'
import { bridge } from '../services/bridge.js'
import { searchAudius, audiusStreamUrl } from '../services/audius.js'

let reqToken = 0
let errTimer = null
let lastResolve = null // {id, pending:[{url,codec,abr}]} — stream candidate ladder

export const usePlayer = create((set, get) => ({
  query: '',
  items: [],
  page: -1,
  hasMore: false,
  searching: false,
  loadingMore: false,
  recent: storage.get('recent', []),
  tab: 'results',
  auItems: [], // Audius "always-on" shelf — plays even when YouTube relays are blocked
  srcTab: 'yt', // 'yt' | 'au' — which shelf the results list shows
  setSrcTab: (srcTab) => set({ srcTab }),

  queue: [],
  index: -1,
  current: null,
  status: 'idle', // idle | loading | playing | paused | error
  transport: null, // 'dsp' | 'direct' | 'buffer'
  normDb: 0,

  volume: 0.85,
  accent: [0, 229, 255],
  eqOpen: false,
  lyricsOpen: false,
  videoOpen: false, // muted YouTube visual corner for the current track
  enhanceOn: true,
  // v2 keys: pre-CLEAN-STACK stored mixes (0.55/0.5 into pre-fix shapers) are
  // intentionally dropped — the retuned engine ships gentler safe defaults.
  restoreOn: storage.get('restore.on', true),
  restAir: storage.get('restore2.air', 0.5),
  restSub: storage.get('restore2.sub', 0.35),
  normalizeOn: false, // dynamics preserved by default (spec: normalize = FALSE)
  spatialMode: storage.get('spatial.mode', 'off'),
  spatialAmount: storage.get('spatial.amt', 0.6),
  error: null,

  setQuery: (query) => set({ query }),
  setTab: (tab) => set({ tab }),
  setEqOpen: (eqOpen) => set({ eqOpen }),
  setLyricsOpen: (lyricsOpen) => set({ lyricsOpen }),
  setVideoOpen: (videoOpen) => set({ videoOpen }),

  setError: (error) => {
    clearTimeout(errTimer)
    set({ error })
    errTimer = setTimeout(() => set({ error: null }), 6500)
  },

  /* ---------------- search (infinite) ---------------- */

  _fetchPage: async (query, page) => {
    const res = await bridge().search({ q: query, page })
    if (!res.ok) throw new Error(res.error)
    return res
  },

  search: async (q) => {
    const query = (q ?? get().query).trim()
    if (!query) return
    const recent = [query, ...get().recent.filter((r) => r.toLowerCase() !== query.toLowerCase())].slice(0, 8)
    storage.set('recent', recent)
    set({ query, recent, searching: true, error: null, tab: 'results', items: [], page: -1, hasMore: true, auItems: [], srcTab: 'yt' })
    // Audius shelf loads in parallel — never blocks or breaks YouTube search,
    // and it's still there playing when every free YouTube relay is blocked.
    searchAudius(query).then((au) => {
      if (get().query === query) set({ auItems: au })
    })
    try {
      const res = await get()._fetchPage(query, 0)
      set({ items: res.results, page: 0, hasMore: res.hasMore, searching: false })
      // YouTube came back empty but the always-on shelf didn't → surface it.
      if (!res.results.length && get().auItems.length) set({ srcTab: 'au' })
    } catch (e) {
      set({ searching: false, hasMore: false })
      get().setError(`Search failed: ${e.message}`)
    }
  },

  loadMore: async () => {
    const { query, page, hasMore, searching, loadingMore, items } = get()
    if (!hasMore || searching || loadingMore || page < 0) return
    set({ loadingMore: true })
    try {
      const res = await get()._fetchPage(query, page + 1)
      const seen = new Set(items.map((t) => t.id))
      const fresh = res.results.filter((t) => !seen.has(t.id))
      set({
        items: [...items, ...fresh],
        page: page + 1,
        hasMore: res.hasMore && fresh.length > 0,
        loadingMore: false,
      })
    } catch {
      set({ loadingMore: false, hasMore: false })
    }
  },

  clearRecent: () => {
    storage.set('recent', [])
    set({ recent: [] })
  },

  /* ---------------- playback ---------------- */

  playAt: (i) => {
    const { queue } = get()
    if (i >= 0 && i < queue.length) get().playTrack(queue[i], queue, i)
  },

  playTrack: async (track, queue, index) => {
    if (!track) return
    const q = queue ?? get().queue
    const i = index ?? get().index
    const token = ++reqToken
    set({ status: 'loading', current: { ...track }, queue: q, index: i, error: null })

    try {
      engine.ensure()

      if (track.local) {
        await engine.playFile(track.file)
        if (token !== reqToken) return
        const { d } = engine.getPosition()
        set({ status: 'playing', transport: 'buffer', current: { ...track, duration: d, codec: 'local', abr: 0 } })
        return
      }

      // Audius shelf: direct URL, zero middlemen — no resolve, no ladder.
      if (track.source === 'audius') {
        lastResolve = { id: track.id, pending: [] }
        await engine.playStream(audiusStreamUrl(track.id))
        if (token !== reqToken) return
        set({ status: 'playing', current: { ...track, codec: 'audius', abr: 320 } })
        dominantColor(track.thumb).then((accent) => { if (token === reqToken) set({ accent }) })
        return
      }

      const quality = netQuality()
      const res = await bridge().resolve(track.id, quality)
      if (token !== reqToken) return
      if (!res.ok) throw new Error(res.error)

      lastResolve = {
        id: track.id,
        pending: Array.isArray(res.candidates) ? res.candidates.slice(1) : [],
      }
      await engine.playStream(res.url)
      if (token !== reqToken) return
      set({
        status: 'playing',
        current: { ...track, duration: res.duration ?? track.duration, codec: res.codec, abr: res.abr },
      })
      dominantColor(track.thumb).then((accent) => { if (token === reqToken) set({ accent }) })
    } catch (e) {
      if (token !== reqToken) return
      set({ status: 'error' })
      get().setError(`Cannot play “${track.title}”: ${e.message}`)
    }
  },

  /** Queue a local File (FLAC/WAV/MP3/…) and play it immediately. */
  playFiles: (fileList) => {
    const files = [...(fileList || [])].filter((f) => f && (f.type.startsWith('audio') || /\.(flac|wav|alac|m4a|mp3|ogg|opus|aac)$/i.test(f.name)))
    if (!files.length) return
    const tracks = files.map((f, k) => ({
      id: `local-${Date.now()}-${k}`,
      local: true,
      file: f,
      title: f.name.replace(/\.[a-z0-9]+$/i, ''),
      artist: 'Local file',
      duration: null,
      thumb: null,
    }))
    set({ queue: tracks })
    get().playTrack(tracks[0], tracks, 0)
  },

  toggle: async () => {
    const { status, current } = get()
    if (!current) return
    if (status === 'playing') { engine.pause(); set({ status: 'paused' }) }
    else if (status === 'paused') { await engine.play(); set({ status: 'playing' }) }
  },

  next: (auto = false) => {
    const { queue, index } = get()
    if (!queue.length) return
    get().playAt((index + 1) % queue.length)
  },

  prev: () => {
    const { queue, index } = get()
    if (!queue.length) return
    const { t } = engine.getPosition()
    if (t > 3) { engine.seek(0); return }
    get().playAt((index - 1 + queue.length) % queue.length)
  },

  /** Sample-timed swap into the primed deck (gapless handoff). */
  _advanceToPrimed: async () => {
    const { queue, index } = get()
    if (!queue.length || !get()._primedMeta) return
    const { track, index: i } = get()._primedMeta
    const ok = await engine.startPrimed()
    if (ok) {
      set({ current: { ...track }, index: i, status: 'playing' })
      dominantColor(track.thumb).then((accent) => set({ accent }))
    }
    set({ _primedMeta: null })
  },
  _primedMeta: null,

  setVolume: (volume) => { engine.setVolume(volume); set({ volume }) },

  setEnhance: (on) => { engine.setEnhance(on); set({ enhanceOn: on }) },
  setNormalize: (on) => { engine.setNormalize(on); set({ normalizeOn: on }) },

  setRestore: (on) => { storage.set('restore.on', on); engine.setRestore(on); set({ restoreOn: on }) },
  setSpatialMode: (mode) => { storage.set('spatial.mode', mode); engine.setSpatialMode(mode); set({ spatialMode: mode }) },
  setSpatialAmount: (v) => {
    const x = Math.min(1, Math.max(0, Number(v) || 0))
    storage.set('spatial.amt', x)
    engine.setSpatialAmount(x)
    set({ spatialAmount: x })
  },
  setRestAir: (v) => {
    const x = Math.min(1, Math.max(0, Number(v) || 0))
    storage.set('restore2.air', x)
    engine.setRestoreAir(x)
    set({ restAir: x })
  },
  setRestSub: (v) => {
    const x = Math.min(1, Math.max(0, Number(v) || 0))
    storage.set('restore2.sub', x)
    engine.setRestoreSub(x)
    set({ restSub: x })
  },
}))

/* ---------------- engine wiring ---------------- */

// Prefetch window: resolve + buffer the NEXT stream before this one ends.
engine.onNearEnd = async () => {
  const { queue, index, transport } = usePlayer.getState()
  if (transport === 'buffer' || !queue.length) return
  const next = queue[(index + 1) % queue.length]
  if (!next || next.local) return
  // Audius needs no resolve — prime the direct URL straight away.
  if (next.source === 'audius') {
    try {
      await engine.prime(audiusStreamUrl(next.id))
      usePlayer.setState({ _primedMeta: { track: { ...next, codec: 'audius', abr: 320 }, index: (index + 1) % queue.length } })
    } catch { /* prefetch is best-effort */ }
    return
  }
  try {
    const res = await bridge().resolve(next.id, netQuality())
    if (!res.ok) return
    await engine.prime(res.url)
    usePlayer.setState({ _primedMeta: { track: { ...next, codec: res.codec, abr: res.abr, duration: res.duration ?? next.duration }, index: (index + 1) % queue.length } })
  } catch { /* prefetch is best-effort */ }
}

engine.onAutoAdvance = () => usePlayer.getState()._advanceToPrimed()
engine.onEnded = () => usePlayer.getState().next(false)
engine.onTransport = (transport) => usePlayer.setState({ transport })

// Debug handle for support/diagnostics (read-only usage expected).
if (typeof window !== 'undefined') window.__onyxStore = usePlayer
engine.onMediaError = (code) => {
  const s = usePlayer.getState()
  const cur = s.current
  // Walk the candidate ladder (web): direct → server-proxied mirrors.
  if (cur && lastResolve?.id === cur.id && lastResolve.pending.length) {
    const next = lastResolve.pending.shift()
    s.setError(`Stream route failed (code ${code ?? '?'}) — trying mirror ${Math.max(1, 5 - lastResolve.pending.length)}/4…`)
    engine
      .playStream(next.url, { forceDirect: true })
      .then(() => usePlayer.setState({ status: 'playing' }))
      .catch(() => engine.onMediaError(2))
    return
  }
  usePlayer.setState({ status: 'error' })
  const isDesktop = typeof window !== 'undefined' && !!window.onyx
  if (cur?.source === 'audius') {
    s.setError('Audius stream hiccuped — tap the track again (their gateway retries on its own).')
    return
  }
  const hasShelf = (s.auItems || []).length > 0
  s.setError(
    isDesktop
      ? `Audio failed to load (code ${code ?? '?'}). Run \`npm run yt:update\` and try again.`
      : hasShelf
        ? 'All free YouTube mirrors are busy right now — the green ✦ AUDIUS shelf plays even during these blocks. Local files & the desktop app are unaffected.'
        : 'Free web backends are being rate-limited right now (all mirrors busy). Local files, lyrics & the desktop app still work — retry in a bit. ✦',
  )
}
