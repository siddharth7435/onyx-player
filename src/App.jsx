import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { usePlayer } from './store/usePlayerStore'
import { engine } from './audio/engineSingleton'
import { useIsMobile } from './hooks/useMediaQuery'
import { rgbHex } from './utils/color'
import { TitleBar } from './components/TitleBar'
import { Backdrop } from './components/Backdrop'
import { SearchBar } from './components/SearchBar'
import { ResultsPanel } from './components/ResultsPanel'
import { VisualizerScene } from './visualizer/VisualizerScene'
import { EQPanel } from './components/EQPanel'
import { LyricsPanel } from './components/LyricsPanel'
import { PlayerBar } from './components/PlayerBar'
import { BottomSheet } from './components/BottomSheet'
import { Hero } from './components/Hero'
import { Toasts } from './components/Toasts'
import { I } from './components/icons'

export default function App() {
  const { accent, eqOpen, lyricsOpen, setEqOpen, setLyricsOpen, playFiles } = usePlayer()
  const isMobile = useIsMobile()
  const fileRef = useRef(null)

  /* AudioContext may only start from a user gesture. */
  useEffect(() => {
    const resume = () => engine.ensure()
    window.addEventListener('pointerdown', resume, { once: true })
    return () => window.removeEventListener('pointerdown', resume)
  }, [])

  /* UI chrome follows the album's dominant hue. */
  useEffect(() => {
    document.documentElement.style.setProperty('--acc', rgbHex(accent))
  }, [accent])

  /* Global shortcuts. */
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const s = usePlayer.getState()
      if (e.code === 'Space') { e.preventDefault(); s.toggle() }
      else if (e.code === 'ArrowRight') engine.seek(engine.getPosition().t + 5)
      else if (e.code === 'ArrowLeft') engine.seek(engine.getPosition().t - 5)
      else if (e.code === 'ArrowUp') { e.preventDefault(); s.setVolume(Math.min(1, s.volume + 0.05)) }
      else if (e.code === 'ArrowDown') { e.preventDefault(); s.setVolume(Math.max(0, s.volume - 0.05)) }
      else if (e.code === 'KeyN') s.next()
      else if (e.code === 'KeyP') s.prev()
      else if (e.code === 'KeyE') s.setEqOpen(!s.eqOpen)
      else if (e.code === 'KeyL') s.setLyricsOpen(!s.lyricsOpen)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openFiles = () => fileRef.current?.click()

  const main = (
    <main className="relative min-w-0 flex-1">
      <VisualizerScene accent={accent} />
      <Hero />
      {!isMobile && (
        <>
          <EQPanel />
          <LyricsPanel />
          <div className="absolute right-4 top-4 z-10 flex gap-2">
            {!lyricsOpen && <TopBtn label="LYRICS" onClick={() => setLyricsOpen(true)} />}
            {!eqOpen && <TopBtn label="SIGNAL CHAIN" onClick={() => setEqOpen(true)} />}
          </div>
        </>
      )}
    </main>
  )

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-onyx">
      <TitleBar />
      <Backdrop />
      <Toasts />

      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.flac,.wav,.alac,.m4a,.mp3,.ogg,.opus,.aac"
        multiple
        hidden
        onChange={(e) => { playFiles(e.target.files); e.target.value = '' }}
      />

      {isMobile ? (
        /* -------- mobile: visualizer stage + bottom sheet -------- */
        <div className="relative z-10 flex min-h-0 flex-1 flex-col">
          {main}
          <PlayerBar onOpenSheet={() => {}} />
          <BottomSheet />
        </div>
      ) : (
        /* -------- desktop: sidebar command deck + stage + player bar -------- */
        <>
          <div className="relative z-10 flex min-h-0 flex-1">
            <aside className="flex w-[380px] shrink-0 flex-col gap-3 border-r border-white/5 p-4">
              <SearchBar />
              <ResultsPanel />
              <div className="flex items-center justify-between rounded-xl border border-white/5 bg-black/20 px-3 py-2">
                <span className="text-[8.5px] leading-relaxed tracking-wide text-white/25">
                  NO ACCOUNTS · NO TELEMETRY · GAPLESS DSP · <span className="text-white/40">E</span> chain ·{' '}
                  <span className="text-white/40">L</span> lyrics
                </span>
                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={openFiles}
                  title="Play local FLAC / WAV / MP3"
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1 text-[9px] font-semibold tracking-wider text-white/50 transition-colors hover:border-acc hover:text-acc"
                >
                  <I.Folder className="h-3.5 w-3.5" />
                  FILES
                </motion.button>
              </div>
            </aside>
            {main}
          </div>
          <PlayerBar />
        </>
      )}

      {/* mobile floating file button */}
      {isMobile && (
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={openFiles}
          className="glass absolute right-4 top-14 z-20 grid h-11 w-11 place-items-center rounded-xl border border-white/10 text-white/55 md:hidden"
          title="Play local files"
        >
          <I.Folder className="h-5 w-5" />
        </motion.button>
      )}
    </div>
  )
}

function TopBtn({ label, onClick }) {
  return (
    <motion.button
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      className="glass flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-[10px] font-semibold tracking-[0.2em] text-white/60 transition-colors hover:border-acc hover:text-acc"
    >
      {label}
    </motion.button>
  )
}
