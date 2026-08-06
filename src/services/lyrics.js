/**
 * lyrics.js — three-script lyrics pipeline, cache-first (zero-lag repeats).
 *
 *   1. ORIGINAL  — LRCLIB community DB (free, no key, synced LRC + plain)
 *   2. HINGLISH  — local deterministic Devanagari → Latin transliteration,
 *                  computed in milliseconds, offline, no API
 *   3. ENGLISH   — MyMemory open MT endpoint (free, no key), chunked + cached
 *
 * Everything is memoized in RAM and persisted to localStorage (LRU 150).
 */
import { storage } from '../utils/storage.js'

const LS_KEY = 'lyrics.cache.v1'
const LS_MAX = 150
const mem = new Map()
let lsCache = null

function readLs() {
  if (lsCache) return lsCache
  lsCache = storage.get(LS_KEY, {})
  return lsCache
}
function writeLs(id, value) {
  const c = readLs()
  c[id] = value
  const keys = Object.keys(c)
  if (keys.length > LS_MAX) delete c[keys[0]]
  try { storage.set(LS_KEY, c) } catch {}
}

const clean = (s) =>
  (s || '')
    .replace(/\(.*?(official|video|audio|lyrical|lyrics|hd|4k|visualizer).*?\)/gi, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\|/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()

function parseLrc(lrc) {
  const out = []
  for (const line of String(lrc || '').split('\n')) {
    const m = line.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/)
    if (m) out.push({ t: parseInt(m[1], 10) * 60 + parseFloat(m[2]), text: m[3].trim() })
  }
  return out.filter((l) => l.text)
}

export function detectScript(text) {
  if (!text) return 'other'
  const sample = text.slice(0, 800)
  const dev = (sample.match(/[ऀ-ॿ]/g) || []).length
  const lat = (sample.match(/[a-zA-Z]/g) || []).length
  if (dev > 8) return 'devanagari'
  if (lat > 40) return 'latin'
  return 'other'
}

/* ------------ LRCLIB fetch ------------ */

async function fetchLrclib(artist, title, duration) {
  const q = new URLSearchParams({ artist_name: artist, track_name: title })
  if (duration && Number.isFinite(duration)) q.set('duration', String(Math.round(duration)))
  let res = await fetch(`https://lrclib.net/api/get?${q}`, { signal: AbortSignal.timeout(9000) })
  if (res.status === 404) {
    const s = new URLSearchParams({ track_name: title, artist_name: artist })
    res = await fetch(`https://lrclib.net/api/search?${s}`, { signal: AbortSignal.timeout(9000) })
    if (!res.ok) return null
    const arr = await res.json()
    if (!Array.isArray(arr) || !arr.length) return null
    // prefer entries that actually carry synced lyrics
    arr.sort((a, b) => (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0))
    return arr[0]
  }
  if (!res.ok) return null
  return res.json()
}

/* ------------ second source: lyrics.ovh (free, no key, CORS *) ------------ */

async function fetchOvh(artist, title) {
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) })
  if (!res.ok) return null
  const j = await res.json()
  const lyrics = String(j?.lyrics || '').replace(/\r/g, '').trim()
  return lyrics.length > 30 ? lyrics : null
}

/**
 * Search-shaped guesses, best first. YouTube titles arrive as
 * "Artist - Song (Official Video) | Channel 4K" — one naive (channel, title)
 * pair is why lyrics used to come back empty so often.
 */
function candidatePairs(track) {
  const artistRaw = clean(track.artist).replace(/\s*[-–—]?\s*(vevo|official|topic)$/i, '').trim()
  const title = clean(track.title)
  const split = /^(.+?)\s[-–—]\s(.+)$/.exec(title) // "Artist - Song (Official…)"

  // Title family: exact → split-part → feature-stripped → parens-stripped
  const titles = []
  const addT = (t) => { t = (t || '').replace(/\s{2,}/g, ' ').trim(); if (t && !titles.includes(t)) titles.push(t) }
  addT(title)
  if (split) addT(split[2])
  addT(title.replace(/\s*(?:\(|\[)?(?:feat\.?|ft\.?)\s+.*$/i, ''))
  addT(title.replace(/\s*\(.*?\)\s*/g, ' '))
  // …then progressive tail-trims: "Tum Hi Ho Aashiqui 2" → "Tum Hi Ho"
  for (const b of [...titles]) {
    const w = b.split(/\s+/)
    for (let d = 1; d <= 3 && w.length - d >= 2; d++) addT(w.slice(0, -d).join(' '))
  }

  const artists = []
  const addA = (a) => { a = (a || '').trim(); if (a && !artists.includes(a)) artists.push(a) }
  if (split) addA(split[1]) // "Artist - Song": the real artist hides in the title
  addA(artistRaw)

  const out = []
  for (const a of artists) for (const t of titles) out.push({ a, t })
  return out.slice(0, 8)
}

/**
 * getLyrics(track) →
 * { status:'ok'|'none'|'error', plain, synced:[{t,text}], instrumental,
 *   script, hinglish?(), english?() } — lazily materialized variants.
 *
 * Multi-source ladder, no invented words: LRCLIB (synced) per candidate →
 * lyrics.ovh (plain) per candidate. If every free catalog misses, the answer
 * is honestly 'none' — ONYX will never hallucinate lyrics.
 */
export async function getLyrics(track) {
  if (!track?.id) return { status: 'none' }
  const key = String(track.id)
  if (mem.has(key)) return mem.get(key)
  const ls = readLs()
  if (ls[key]) { mem.set(key, ls[key]); return ls[key] }

  let record = { status: 'none' }
  try {
    const candidates = candidatePairs(track)
    let instrumental = false
    for (const { a, t } of candidates) {
      try {
        const data = await fetchLrclib(a, t, track.duration || 0)
        if (data?.instrumental) { instrumental = true; continue }
        if (data && (data.plainLyrics || data.syncedLyrics)) {
          const plain = data.plainLyrics || ''
          const synced = parseLrc(data.syncedLyrics)
          record = {
            status: 'ok',
            plain: plain || synced.map((l) => l.text).join('\n'),
            synced: synced.length ? synced : null,
            script: detectScript(plain),
            source: 'lrclib',
          }
          break
        }
      } catch { /* try next candidate */ }
    }
    if (record.status !== 'ok' && !instrumental) {
      for (const { a, t } of candidates) {
        try {
          const plain = await fetchOvh(a, t)
          if (plain) {
            record = { status: 'ok', plain, synced: null, script: detectScript(plain), source: 'lyrics.ovh' }
            break
          }
        } catch { /* try next candidate */ }
      }
    }
    if (record.status !== 'ok' && instrumental) record = { status: 'instrumental' }
  } catch (e) {
    record = { status: 'error', error: e.message }
  }

  mem.set(key, record)
  if (record.status === 'ok') writeLs(key, record)
  return record
}

// Debug handle for the e2e harness / devtools.
if (typeof window !== 'undefined') window.__onyxLyrics = { getLyrics }

/* ------------ Devanagari → Hinglish (deterministic, local) ------------ */

const VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' }
const MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au' }
const CONS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क्ष': 'ksh', 'त्र': 'tr', 'ज्ञ': 'gy',
}
const NUKTA = { 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f' }
const SIGNS = { 'ं': 'n', 'ँ': 'n', 'ः': 'h' }

export function romanize(text) {
  if (!text) return ''
  let out = ''
  const chars = [...String(text)]
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i]
    // nukta ligature
    if (chars[i + 1] === '़') { ch = ch + '़'; i++ }
    if (NUKTA[ch]) { out += NUKTA[ch]; continue }
    const pair = ch + (chars[i + 1] || '')
    if (CONS[pair]) { out += CONS[pair] + 'a'; i++; continue }
    if (VOWELS[ch]) { out += VOWELS[ch]; continue }
    if (CONS[ch]) {
      const nxt = chars[i + 1]
      if (nxt && MATRAS[nxt]) { out += CONS[ch] + MATRAS[nxt]; i++ }
      else if (nxt === '्') { out += CONS[ch]; i++ } // virama: drop inherent 'a'
      else out += CONS[ch] + 'a'
      continue
    }
    if (MATRAS[ch]) { out += MATRAS[ch]; continue }
    if (SIGNS[ch]) { out += SIGNS[ch]; continue }
    if ('ॐ' === ch) { out += 'om'; continue }
    out += ch
  }
  return out
    .replace(/aa\b/g, 'a')
    .replace(/[ ]{2,}/g, ' ')
}

/* ------------ English via MyMemory (free, keyed by cache) ------------ */

export async function translateToEnglish(hindiOrHinglish, onChunk) {
  const src = String(hindiOrHinglish || '').trim()
  if (!src) return ''
  const cacheKey = 'en.' + hash(src)
  const hit = storage.get(cacheKey)
  if (hit) return hit

  const lines = src.split('\n')
  const chunks = []
  let cur = ''
  for (const line of lines) {
    if ((cur + '\n' + line).length > 450) { chunks.push(cur); cur = line } else cur = cur ? cur + '\n' + line : line
  }
  if (cur) chunks.push(cur)

  const out = []
  for (const chunk of chunks.slice(0, 10)) {
    try {
      const u = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=hi|en`
      const res = await fetch(u, { signal: AbortSignal.timeout(9000) })
      const j = await res.json()
      out.push(j?.responseData?.translatedText || chunk)
      onChunk && onChunk(out.join('\n'))
    } catch {
      out.push(chunk) // graceful degradation: show source chunk untranslated
    }
  }
  const full = out.join('\n')
  storage.set(cacheKey, full)
  return full
}

function hash(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0 }
  return (h >>> 0).toString(36)
}
