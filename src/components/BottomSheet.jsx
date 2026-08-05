import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { SearchBar } from './SearchBar'
import { ResultsPanel } from './ResultsPanel'
import { LyricsPanelContent } from './LyricsPanel'
import { EQPanelContent } from './EQPanel'

const TABS = [
  ['browse', 'BROWSE'],
  ['lyrics', 'LYRICS'],
  ['tune', 'TUNE'],
]

/**
 * Mobile command center: collapsible bottom sheet with three snap points.
 * Peek (handle) → Half (55 vh) → Full (90 vh). Drag or tap to move.
 */
export function BottomSheet() {
  const { lyricsOpen, setLyricsOpen } = usePlayer()
  const [snap, setSnap] = useState('peek') // peek | half | full
  const [tab, setTab] = useState('browse')

  // external lyric button opens the sheet on the lyrics tab
  useEffect(() => {
    if (lyricsOpen) { setTab('lyrics'); setSnap('full') }
  }, [lyricsOpen])

  const heights = { peek: 84, half: '55vh', full: '92vh' }
  const H = heights[snap]

  const onDragEnd = (_e, info) => {
    const v = info.velocity.y
    const o = info.offset.y
    if (o < -60 || v < -400) setSnap(snap === 'peek' ? 'half' : 'full')
    else if (o > 60 || v > 400) setSnap(snap === 'full' ? 'half' : 'peek')
  }

  const select = (t) => {
    setTab(t)
    if (snap === 'peek') setSnap('half')
    setLyricsOpen(false)
  }

  return (
    <motion.section
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.08}
      onDragEnd={onDragEnd}
      initial={false}
      animate={{ height: H }}
      transition={{ type: 'spring', stiffness: 320, damping: 34 }}
      className="glass absolute inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-3xl border-t border-white/10 md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {/* grab handle */}
      <button
        onClick={() => setSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek')}
        className="grid shrink-0 place-items-center pb-1 pt-2.5"
        aria-label="Toggle panel"
      >
        <span className="h-1 w-11 rounded-full bg-white/25" />
      </button>

      <div className="flex shrink-0 gap-1 px-4 pb-2">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            onClick={() => select(id)}
            className={`relative flex-1 rounded-lg py-2 text-[10px] font-bold tracking-[0.2em] transition-colors ${
              tab === id ? 'text-acc' : 'text-white/40'
            }`}
          >
            {tab === id && (
              <motion.span
                layoutId="sheet-pill"
                className="absolute inset-0 rounded-lg bg-white/[0.07] ring-acc"
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
        {tab === 'browse' && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 pt-1">
            <SearchBar />
            <ResultsPanel />
          </div>
        )}
        {tab === 'lyrics' && <LyricsPanelContent />}
        {tab === 'tune' && <EQPanelContent />}
      </div>
    </motion.section>
  )
}
