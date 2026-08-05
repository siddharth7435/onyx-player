/**
 * Audius — the ALWAYS-ON source.
 *
 * Why this exists: the website cannot run yt-dlp (that's a native binary —
 * only the desktop app ships it), so YouTube playback on the web depends on
 * free public relay servers which get rate-limited in waves. Audius is a
 * separate, legal, free, keyless, CORS-open music network — it is never
 * affected by those blocks, so the app stays usable 24/7.
 *
 * Verified live (2026-08): api.audius.co serves the API directly with
 * Access-Control-Allow-Origin: *; /stream 302→content node also sends CORS *
 * + HTTP range support — so even our Web Audio DSP transport works on it.
 */
const API = 'https://api.audius.co'
const APP = 'ONYX-Audio-Deck'

function mapTrack(t) {
  if (!t?.id || !t?.title || t.is_streamable === false || t.is_delete) return null
  const art = t.artwork || {}
  return {
    id: `au:${t.id}`,
    source: 'audius',
    title: t.title,
    artist: t.user?.name || 'Audius artist',
    duration: typeof t.duration === 'number' && t.duration > 0 ? t.duration : null,
    thumb: art['480x480'] || art['150x150'] || null,
    genre: t.genre || null,
  }
}

/**
 * Search the open Audius catalog. Never throws — returns [] on any failure,
 * because this shelf is a bonus layer, not a reason to break search.
 */
export async function searchAudius(query, limit = 12, timeoutMs = 7000) {
  const q = String(query || '').slice(0, 80).trim()
  if (!q) return []
  try {
    const url = `${API}/v1/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&app_name=${APP}`
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) return []
    const data = await res.json()
    return (data?.data || []).map(mapTrack).filter(Boolean)
  } catch {
    return []
  }
}

/** Direct stream URL for a mapped track id ('au:XXXX' or raw 'XXXX'). */
export function audiusStreamUrl(id) {
  const raw = String(id).startsWith('au:') ? String(id).slice(3) : String(id)
  return `${API}/v1/tracks/${encodeURIComponent(raw)}/stream?app_name=${APP}`
}
