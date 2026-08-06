import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { engine } from '../audio/engineSingleton'
import { getLyrics, romanize, translateToEnglish } from '../services/lyrics'
import { I } from './icons'

/**
 * Lyrics, three ways — all cache-first:
 *   ORIGINAL (synced karaoke when LRCLIB has timestamps)
 *   HINGLISH (local transliteration, instant)
 *   ENGLISH  (open MT, translated once then cached forever)
 */
export function LyricsPanelContent() {
  const { current } = usePlayer()
  const [record, setRecord] = useState(null)
  const [tab, setTab] = useState('original')
  const [english, setEnglish] = useState(null)
  const [translating, setTranslating] = useState(false)
  const syncedRef = useRef(null)

  // fetch on track change (memoized + persisted inside the service)
  useEffect(() => {
    let live = true
    setRecord(null)
    setEnglish(null)
    setTranslating(false)
    if (!current || current.local) { setRecord(current?.local ? { status: 'none' } : null); return }
    getLyrics(current).then((r) => live && setRecord(r))
    return () => { live = false }
  }, [current?.id])

  const hinglish = useMemo(
    () => (record?.status === 'ok' && record.script === 'devanagari' ? romanize(record.plain) : null),
    [record],
  )

  // pick the best default tab once the record lands
  useEffect(() => {
    if (record?.status !== 'ok') return
    setTab(record.script === 'devanagari' ? 'original' : 'original')
  }, [record?.status, record?.script])

  // karaoke auto-scroll (250 ms tick vs the live playback position)
  useEffect(() => {
    if (tab !== 'original' || !record?.synced) return
    const id = setInterval(() => {
      const { t } = engine.getPosition()
      const lines = record.synced
      let active = 0
      for (let i = 0; i < lines.length; i++) { if (lines[i].t <= t) active = i; else break }
      const el = syncedRef.current?.querySelector(`[data-line="${active}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 300)
    return () => clearInterval(id)
  }, [tab, record])

  const translate = async () => {
    if (english || translating || !record?.plain) return
    setTranslating(true)
    try {
      const src = hinglish || record.plain
      const out = await translateToEnglish(src, (partial) => setEnglish(partial))
      setEnglish(out)
    } finally {
      setTranslating(false)
    }
  }

  /* ------- render ------- */
  if (!current) return <Shell message="Play a track to see lyrics." />
  if (!record) return <Shell loading message={`Finding lyrics for “${current.title.slice(0, 40)}”…`} />
  if (record.status === 'instrumental') return <Shell message="This one is instrumental — just vibe. 🎧" />
  if (record.status === 'none') {
    return <Shell message="Not in any free lyrics catalog — checked LRCLIB + lyrics.ovh with cleaned artist/title variants. ONYX never invents lyrics." />
  }
  if (record.status === 'error') return <Shell message="Lyrics service unreachable. Retry on the next track." />

  const tabs = [
    ['original', record.script === 'devanagari' ? 'हिन्दी' : 'ORIGINAL'],
    hinglish && ['hinglish', 'HINGLISH'],
    ['english', 'ENGLISH'],
  ].filter(Boolean)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 gap-1 rounded-lg border border-white/5 bg-black/30 p-1">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            onClick={() => { setTab(id); if (id === 'english') translate() }}
            className={`relative flex-1 rounded-md px-1 py-1.5 text-[10px] font-semibold tracking-wider transition-colors ${
              tab === id ? 'text-acc' : 'text-white/40 hover:text-white/70'
            }`}
          >
            {tab === id && (
              <motion.span
                layoutId="lyrics-pill"
                className="absolute inset-0 rounded-md bg-white/[0.07] ring-acc"
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      <div ref={syncedRef} className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/5 bg-black/20 p-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            {tab === 'original' && (
              record.synced ? <SyncedLines record={record} /> : <PlainText text={record.plain} />
            )}
            {tab === 'hinglish' && <PlainText text={hinglish} />}
            {tab === 'english' && (
              translating && !english ? (
                <div className="flex items-center gap-2 text-white/40">
                  <I.Spinner className="h-4 w-4 animate-spin text-acc" />
                  <span className="text-xs">Translating…</span>
                </div>
              ) : (
                <PlainText text={english || 'Tap again if translation did not start.'} />
              )
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="shrink-0 text-[8.5px] uppercase tracking-[0.25em] text-white/20">
        {record.synced ? 'SYNCED · ' : ''}LRCLIB{tab === 'english' ? ' + MYMEMORY' : ''} · CACHED OFFLINE
      </div>
    </div>
  )
}

function SyncedLines({ record }) {
  const [active, setActive] = useState(0)
  useEffect(() => {
    const id = setInterval(() => {
      const { t } = engine.getPosition()
      let a = 0
      const lines = record.synced
      for (let i = 0; i < lines.length; i++) { if (lines[i].t <= t) a = i; else break }
      setActive(a)
    }, 250)
    return () => clearInterval(id)
  }, [record])
  return (
    <div className="flex flex-col gap-2.5 py-6">
      {record.synced.map((l, i) => (
        <button
          key={i}
          data-line={i}
          onClick={() => engine.seek(l.t + 0.01)}
          className={`text-left text-[15px] leading-relaxed transition-all duration-300 ${
            i === active ? 'scale-[1.02] font-semibold text-acc' : i < active ? 'text-white/30' : 'text-white/55'
          }`}
        >
          {l.text}
        </button>
      ))}
    </div>
  )
}

function PlainText({ text }) {
  return (
    <pre className="whitespace-pre-wrap font-[inherit] text-[13.5px] leading-relaxed text-white/75">
      {text}
    </pre>
  )
}

function Shell({ message, loading }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
      {loading ? <I.Spinner className="h-5 w-5 animate-spin text-acc" /> : <I.Note className="h-6 w-6 text-white/20" />}
      <div className="max-w-[240px] text-xs leading-relaxed text-white/40">{message}</div>
    </div>
  )
}

/** Desktop slide-in drawer wrapper. */
export function LyricsPanel() {
  const { lyricsOpen, setLyricsOpen, current } = usePlayer()
  return (
    <AnimatePresence>
      {lyricsOpen && (
        <motion.aside
          initial={{ x: 340, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 340, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 30 }}
          className="glass absolute bottom-0 right-0 top-0 z-20 flex w-[340px] flex-col gap-4 border-l border-white/10 p-5"
        >
          <div className="flex shrink-0 items-center justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold tracking-[0.25em] text-white/85">LYRICS</div>
              <div className="truncate text-[9px] tracking-[0.15em] text-white/30">{current?.title || ''}</div>
            </div>
            <motion.button
              whileTap={{ scale: 0.85 }}
              onClick={() => setLyricsOpen(false)}
              className="rounded-lg p-1.5 text-white/40 transition-colors hover:bg-white/10 hover:text-white"
            >
              <I.Close className="h-4 w-4" />
            </motion.button>
          </div>
          <LyricsPanelContent />
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
