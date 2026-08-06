/**
 * webBridge — browser transport for search + stream resolution.
 *
 * Electron uses window.onyx (local yt-dlp). In a plain browser we talk to
 * public Piped / Invidious instances (free, keyless). Three resilience
 * layers, all learned from live network probing:
 *
 *   1. HEALTH RANKING — instances are pinged from THIS browser in parallel;
 *      the alive-and-CORS-clean ones are tried first (ranking cached 6 h).
 *   2. PREFLIGHT DODGE — /search/nextpage goes out as text/plain so it stays
 *      a "simple request" and never triggers a CORS preflight.
 *   3. MIRROR FALLBACK — resolve() also returns an Invidious server-proxied
 *      playback URL (latest_version + local=true). Media elements don't need
 *      CORS, so even IP-locked direct streams get a second chance.
 *
 * Zero requests carry any user identity — still zero tracking.
 */
import { storage } from '../utils/storage.js'

const PIPED = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.darkness.services',
  'https://pipedapi.reallyaweso.me',
  'https://pipedapi.leptons.xyz',
  'https://pipedapi.einfachzocken.eu',
  'https://pipedapi.drgns.space',
  'https://pipedapi.bbn.one',
]

/** Server-side playback mirrors — used by <audio> directly (no CORS needed). */
const MIRRORS = [
  'https://inv.nadeko.net',
  'https://yewtu.be',
  'https://invidious.f5.si',
  'https://iv.melmac.space',
]

const PAGE_SIZE = 14
const POOL_KEY = 'web.pool'
const POOL_TTL = 6 * 60 * 60 * 1000

let rankedPool = null
const sessions = new Map()

/* ---------------- instance health ranking ---------------- */

async function ensurePool() {
  // Power-user escape hatch: self-hosted Piped backend takes top priority.
  // Set via DevTools console:  localStorage.setItem('onyx.custom.backend',
  //   JSON.stringify('https://pipedapi.your-domain.example'))
  const custom = String(storage.get('custom.backend') || '').trim().replace(/\/+$/, '')
  if (custom.startsWith('https://')) {
    if (rankedPool?.[0] === custom) return rankedPool
    const base = rankedPool || storage.get(POOL_KEY)?.ranked || PIPED
    return (rankedPool = [custom, ...base.filter((h) => h !== custom)])
  }
  if (rankedPool) return rankedPool
  const cached = storage.get(POOL_KEY)
  if (cached?.at && Date.now() - cached.at < POOL_TTL && Array.isArray(cached.ranked) && cached.ranked.length) {
    return (rankedPool = cached.ranked)
  }
  const checks = PIPED.map(async (host) => {
    const t0 = performance.now()
    try {
      const r = await fetch(`${host}/trending?region=US`, { signal: AbortSignal.timeout(4500) })
      if (!r.ok) throw new Error(String(r.status))
      return { host, ms: performance.now() - t0 }
    } catch { return null }
  })
  const alive = (await Promise.all(checks)).filter(Boolean).sort((a, b) => a.ms - b.ms).map((x) => x.host)
  rankedPool = alive.length ? [...alive, ...PIPED.filter((h) => !alive.includes(h))] : PIPED
  if (alive.length) storage.set(POOL_KEY, { at: Date.now(), ranked: rankedPool })
  console.info('[ONYX web] healthy instances:', alive.length ? alive.join(', ') : 'none — will try the full list anyway')
  return rankedPool
}

async function api(path, { method = 'GET', body, maxHosts = 0, timeoutMs = 9000 } = {}) {
  const pool = await ensurePool()
  const hosts = maxHosts > 0 ? pool.slice(0, maxHosts) : pool
  let lastErr = null
  for (const base of hosts) {
    try {
      const res = await fetch(base + path, {
        method,
        // text/plain keeps POST a CORS "simple request" — no preflight
        body: body ? JSON.stringify(body) : undefined,
        headers: body ? { 'content-type': 'text/plain;charset=UTF-8' } : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr || new Error('Streaming backends unreachable right now — the desktop app is unaffected.')
}

/* ---------------- mapping ---------------- */

function videoIdOf(url) {
  const m = /[?&]v=([\w-]{6,20})/.exec(url || '')
  return m ? m[1] : null
}

function mapItem(it) {
  const id = videoIdOf(it.url)
  if (!id || !it.title) return null
  return {
    id,
    title: it.title,
    artist: it.uploaderName || 'Unknown artist',
    duration: typeof it.duration === 'number' && it.duration > 0 ? it.duration : null,
    thumb: it.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  }
}

function mirrorUrl(id, itag, hostIdx = 0) {
  const host = MIRRORS[hostIdx % MIRRORS.length]
  return `${host}/latest_version?id=${id}&itag=${itag}&local=true`
}

/* ---------------- public API (mirrors the Electron bridge shape) ---------------- */

export const webBridge = {
  async search({ q, page = 0 }) {
    const query = String(q || '').slice(0, 120).trim()
    if (!query) return { ok: false, error: 'Empty search query' }

    if (page === 0) sessions.delete(query)
    const session = sessions.get(query) || { nextpage: null, fetched: 0 }

    let items = []
    let guard = 0
    while (items.length <= page * PAGE_SIZE && guard < 4) {
      guard++
      let batch, nextpage = null
      if (session.nextpage === null && session.fetched === 0) {
        const data = await api(`/search?q=${encodeURIComponent(query)}&filter=music_songs`)
        batch = data.items || []
        nextpage = data.nextpage || null
      } else if (session.nextpage) {
        try {
          const data = await api('/search/nextpage', {
            method: 'POST',
            body: { q: query, nextpage: session.nextpage, filter: 'music_songs' },
          })
          batch = data.items || []
          nextpage = data.nextpage || null
        } catch {
          break // pagination endpoint flaky on some instances — keep what we have
        }
      } else break

      items = items.concat(batch.map(mapItem).filter(Boolean))
      session.nextpage = nextpage
      session.fetched++
      if (!nextpage) break
    }

    const start = page * PAGE_SIZE
    const results = items.slice(start, start + PAGE_SIZE)
    const hasMore = !!session.nextpage && results.length > 0 && page < 12
    sessions.set(query, session)
    return { ok: true, results, hasMore, page }
  },

  async resolve(id, quality = 'best') {
    if (!/^[\w-]{6,20}$/.test(String(id))) return { ok: false, error: 'Invalid video id' }

    const itags = quality === 'eco' ? ['140', '139'] : ['251', '140']
    // Mirror ladder: [host0/hi, host1/hi, host0/std, host1/std]
    const ladder = [...itags.map((t) => mirrorUrl(id, t, 0)), ...itags.map((t) => mirrorUrl(id, t, 1))]

    let data = null
    // Fast-fail: 3 hosts × 4 s budget, then we move to the mirror ladder.
    try { data = await api(`/streams/${id}`, { maxHosts: 3, timeoutMs: 4000 }) } catch { /* extraction fleet bot-checked today */ }

    const streams = (data?.audioStreams || []).filter((s) => s.url)
    if (streams.length) {
      const sorted = [...streams].sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))
      const pick = quality === 'eco' ? sorted[sorted.length - 1] : sorted[0]
      const direct = { url: pick.url, codec: (pick.codec || pick.format || 'webm').toString().toLowerCase(), abr: Math.round((pick.bitrate || 0) / 1000) }
      return {
        ok: true,
        url: direct.url,
        codec: direct.codec,
        abr: direct.abr,
        duration: typeof data.duration === 'number' ? data.duration : null,
        title: data.title || null,
        candidates: [direct, ...ladder.map((url) => ({ url, codec: 'm4a/opus', abr: 0 }))],
      }
    }

    // No extractor alive right now → lead with the server-proxied mirror ladder.
    return {
      ok: true,
      url: ladder[0].url,
      codec: 'm4a/opus',
      abr: quality === 'eco' ? 128 : 160,
      duration: null,
      title: null,
      candidates: ladder.map((url) => ({ url, codec: 'm4a/opus', abr: 0 })),
    }
  },

  async meta() { return { ok: true, version: 'web', platform: 'web' } },
}

export const isWebOnly = () => typeof window !== 'undefined' && !window.onyx
