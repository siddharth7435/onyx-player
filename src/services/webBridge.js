/**
 * webBridge — the browser-capable transport for search + stream resolution.
 *
 * In Electron, window.onyx (local yt-dlp) handles everything. In a plain
 * browser we can't run yt-dlp, so ONYX talks to public Piped API instances
 * (free, keyless, CORS-open) with automatic instance failover. The return
 * shape exactly matches the Electron bridge, so the store never knows the
 * difference. No requests carry any user identity — still zero tracking.
 */

const INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.private.coffee',
  'https://pipedapi.reallyaweso.me',
  'https://pipedapi.leptons.xyz',
]

const PAGE_SIZE = 14
let healthyInstance = null
const sessions = new Map() // query -> { nextpage }

async function api(path, { method = 'GET', body } = {}) {
  const order = healthyInstance
    ? [healthyInstance, ...INSTANCES.filter((i) => i !== healthyInstance)]
    : INSTANCES
  let lastErr = null
  for (const base of order) {
    try {
      const res = await fetch(base + path, {
        method,
        body: body ? JSON.stringify(body) : undefined,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        signal: AbortSignal.timeout(9000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      healthyInstance = base
      return await res.json()
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr || new Error('All public music instances are unreachable right now — try again in a minute.')
}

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

export const webBridge = {
  /** ({q, page}) → { ok, results, hasMore, page } — page-sized slices like the Electron bridge */
  async search({ q, page = 0 }) {
    const query = String(q || '').slice(0, 120).trim()
    if (!query) return { ok: false, error: 'Empty search query' }

    if (page === 0) sessions.delete(query)
    const session = sessions.get(query) || { nextpage: null, fetched: 0 }

    let items = []
    let guard = 0
    // accumulate until we have a full slice for this page (or run out of stream)
    while (items.length <= page * PAGE_SIZE && guard < 4) {
      guard++
      let batch, nextpage = null
      if (session.nextpage === null && session.fetched === 0) {
        const data = await api(`/search?q=${encodeURIComponent(query)}&filter=music_songs`)
        batch = data.items || []
        nextpage = data.nextpage || null
      } else if (session.nextpage) {
        const data = await api('/search/nextpage', {
          method: 'POST',
          body: { q: query, nextpage: session.nextpage, filter: 'music_songs' },
        })
        batch = data.items || []
        nextpage = data.nextpage || null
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

  /** (id, quality:'best'|'eco') → { ok, url, codec, abr, duration } */
  async resolve(id, quality = 'best') {
    if (!/^[\w-]{6,20}$/.test(String(id))) return { ok: false, error: 'Invalid video id' }
    const data = await api(`/streams/${id}`)
    const streams = (data.audioStreams || []).filter((s) => s.url)
    if (!streams.length) return { ok: false, error: 'No audio stream found for this track.' }
    const sorted = [...streams].sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))
    const pick = quality === 'eco' ? sorted[sorted.length - 1] : sorted[0]
    return {
      ok: true,
      url: pick.url,
      codec: (pick.codec || pick.format || 'unknown').toString().toLowerCase(),
      abr: Math.round((pick.bitrate || 0) / 1000),
      duration: typeof data.duration === 'number' ? data.duration : null,
      title: data.title || null,
    }
  },

  async meta() { return { ok: true, version: 'web', platform: 'web' } },
}

export const isWebOnly = () => typeof window !== 'undefined' && !window.onyx
