import { useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from './store/usePlayerStore'
import { engine } from './audio/engineSingleton'
import { useIsMobile } from './hooks/useMediaQuery'
import { rgbHex } from './utils/color'
import { TitleBar } from './components/TitleBar'
import { Backdrop } from './components/Backdrop'
import { SearchBar } from './components/SearchBar'
import { ResultsPanel } from './components/ResultsPanel'
import { VisualizerScene } from './visualizer/VisualizerScene'
import { EQPanel, EQPanelContent } from './components/EQPanel'
import { LyricsPanel, LyricsPanelContent } from './components/LyricsPanel'
import { PlayerBar, SeekBar } from './components/PlayerBar'
import { Hero } from './components/Hero'
import { Toasts } from './components/Toasts'
import { VideoCorner } from './components/VideoCorner'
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

  /* Push persisted RESTORE preferences into the engine (fields-only until
   * the context exists — _buildChain reads them at build time). */
  useEffect(() => {
    const s = usePlayer.getState()
    engine.setRestore(s.restoreOn)
    engine.setRestoreAir(s.restAir)
    engine.setRestoreSub(s.restSub)
    engine.setSpatialMode(s.spatialMode)
    engine.setSpatialAmount(s.spatialAmount)
    engine.setNormalize(s.normalizeOn)
  }, [])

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

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-onyx">
      {/* ---- layer 0: living album-art wallpaper ---- */}
      <Backdrop />
      {/* ---- layer 1: the particle field / audio orb — permanent background ---- */}
      <div className="pointer-events-none fixed inset-0 z-[1]">
        <VisualizerScene accent={accent} />
      </div>
      <Hero />

      {/* ---- layer 2: all interface, floating on liquid glass ---- */}
      <TitleBar />
      <Toasts />
      <VideoCorner />

      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.flac,.wav,.alac,.m4a,.mp3,.ogg,.opus,.aac"
        multiple
        hidden
        onChange={(e) => { playFiles(e.target.files); e.target.value = '' }}
      />

      {isMobile ? (
        /* -------- smartphone: everything visible on first open, nothing
                         minimized — glass panels float over the orb -------- */
        <>
          <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-2 px-2.5 pb-1.5 pt-1">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <SearchBar />
              </div>
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={openFiles}
                className="glass grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/15 text-white/60"
                title="Play local files"
              >
                <I.Folder className="h-5 w-5" />
              </motion.button>
            </div>
            <div className="glass-panel flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 p-2">
              <ResultsPanel />
            </div>
            <div className="glass-panel shrink-0 rounded-2xl border border-white/10 px-3 py-1.5">
              <SeekBar />
            </div>
          </div>
          <PlayerBar />

          {/* full-screen liquid-glass sheets — EQ & Lyrics never squashed */}
          <AnimatePresence>
            {eqOpen && (
              <MobileSheet key="eq" title="SIGNAL CHAIN" sub="REAL-TIME DSP · 32-BIT FLOAT" onClose={() => setEqOpen(false)}>
                <EQPanelContent />
              </MobileSheet>
            )}
            {lyricsOpen && (
              <MobileSheet key="lyr" title="LYRICS" sub="ORIGINAL · HINGLISH · ENGLISH" onClose={() => setLyricsOpen(false)}>
                <LyricsPanelContent />
              </MobileSheet>
            )}
          </AnimatePresence>
        </>
      ) : (
        /* -------- desktop: sidebar command deck + open stage + player bar -------- */
        <>
          <div className="relative z-10 flex min-h-0 flex-1">
            <aside className="glass-panel m-3 mr-0 flex w-[380px] shrink-0 flex-col gap-3 rounded-2xl border border-white/10 p-4">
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
            <main className="relative min-w-0 flex-1">
              <EQPanel />
              <LyricsPanel />
              <div className="absolute right-4 top-4 z-10 flex gap-2">
                {!lyricsOpen && <TopBtn label="LYRICS" onClick={() => setLyricsOpen(true)} />}
                {!eqOpen && <TopBtn label="SIGNAL CHAIN" onClick={() => setEqOpen(true)} />}
              </div>
            </main>
          </div>
          <PlayerBar />
        </>
      )}
    </div>
  )
}

function MobileSheet({ title, sub, onClose, children }) {
  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 300, damping: 34 }}
      className="glass fixed inset-0 z-40 flex flex-col md:hidden"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3.5">
        <div>
          <div className="text-[11px] font-semibold tracking-[0.25em] text-white/85">{title}</div>
          <div className="text-[9px] tracking-[0.2em] text-white/30">{sub}</div>
        </div>
        <motion.button
          whileTap={{ scale: 0.85 }}
          onClick={onClose}
          className="rounded-xl border border-white/15 p-2.5 text-white/60 transition-colors active:bg-white/10"
        >
          <I.Close className="h-4 w-4" />
        </motion.button>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
      >
        {children}
      </div>
    </motion.div>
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
