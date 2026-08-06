import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { engine } from '../audio/engineSingleton'
import { fmtTime, fmtAbr, truncate } from '../utils/format'
import { I } from './icons'

const TRANSPORT_LABEL = { dsp: 'DSP', direct: 'DIRECT', buffer: 'LOSSLESS' }

export function PlayerBar() {
  const { current, status, toggle, next, prev, lyricsOpen, setLyricsOpen, setEqOpen, eqOpen, transport, videoOpen, setVideoOpen } = usePlayer()
  const idle = !current

  /* swipe-to-skip (mobile): horizontal pan past 70 px */
  const onPanEnd = (_e, info) => {
    if (idle) return
    if (info.offset.x < -70) next()
    else if (info.offset.x > 70) prev()
  }

  return (
    <motion.footer
      onPanEnd={onPanEnd}
      className="glass relative z-30 flex h-[92px] shrink-0 touch-pan-y items-center gap-3 border-t border-white/10 px-3 md:h-[96px] md:gap-4 md:px-4"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {/* ---- track meta ---- */}
      <div className="flex min-w-0 flex-1 items-center gap-3 md:w-[300px] md:flex-none">
        <AnimatePresence mode="wait">
          <motion.div
            key={current?.id || 'empty'}
            initial={{ opacity: 0, scale: 0.85, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className={`relative h-13 w-13 h-14 w-14 shrink-0 overflow-hidden rounded-xl border ${current ? 'border-acc shadow-acc' : 'border-white/10'} bg-midnight`}
          >
            {current?.thumb ? (
              <img src={current.thumb} alt="" className="h-full w-full object-cover" draggable={false} />
            ) : (
              <div className="grid h-full w-full place-items-center text-white/20">
                <I.Note className="h-6 w-6" />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-white/90">
            {current ? truncate(current.title, 34) : 'Nothing playing'}
          </div>
          <div className="truncate text-[11px] text-white/40">{current?.artist || 'Search to begin'}</div>
          <div className="mt-1 flex items-center gap-1.5">
            {current?.codec && (
              <span className="inline-flex items-center rounded-md border border-acc/40 bg-black/40 px-1.5 py-px text-[9px] tracking-wider text-acc">
                {String(current.codec).toUpperCase()} · {fmtAbr(current.abr)}
              </span>
            )}
            {transport && (
              <span className={`inline-flex items-center rounded-md px-1.5 py-px text-[8px] font-semibold tracking-wider ${
                transport === 'buffer' ? 'bg-emerald-400/15 text-emerald-300' : transport === 'dsp' ? 'bg-white/10 text-white/50' : 'bg-amber-400/15 text-amber-300'
              }`}>
                {TRANSPORT_LABEL[transport]}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ---- transport + seek (desktop) ---- */}
      <div className="hidden min-w-0 flex-1 flex-col items-center gap-1.5 md:flex">
        <TransportButtons idle={idle} status={status} toggle={toggle} next={next} prev={prev} />
        <SeekBar />
      </div>

      {/* ---- mobile controls ---- */}
      <div className="flex items-center gap-1 md:hidden">
        <motion.button whileTap={{ scale: 0.85 }} onClick={() => setLyricsOpen(!lyricsOpen)} disabled={idle}
          title="Lyrics"
          className={`grid h-11 w-11 place-items-center rounded-xl border transition-colors ${lyricsOpen ? 'border-acc text-acc' : 'border-white/10 text-white/50'} disabled:opacity-25`}>
          <I.Note className="h-4.5 w-4.5 h-5 w-5" />
        </motion.button>
        <motion.button whileTap={{ scale: 0.85 }} onClick={() => setEqOpen(!eqOpen)}
          title="Signal chain / RESTORE engine"
          className={`grid h-11 w-11 place-items-center rounded-xl border transition-colors ${eqOpen ? 'border-acc text-acc' : 'border-white/10 text-white/50'}`}>
          <I.Sliders className="h-5 w-5" />
        </motion.button>
        <motion.button whileTap={{ scale: 0.85 }} onClick={toggle} disabled={idle}
          className="grid h-13 w-13 h-14 w-14 place-items-center rounded-full border border-acc bg-black/50 text-acc shadow-acc disabled:opacity-25">
          {status === 'loading' ? <I.Spinner className="h-5 w-5 animate-spin" /> : status === 'playing' ? <I.Pause className="h-6 w-6" /> : <I.Play className="ml-0.5 h-6 w-6" />}
        </motion.button>
        <motion.button whileTap={{ scale: 0.85 }} onClick={next} disabled={idle}
          className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 text-white/60 disabled:opacity-25">
          <I.Next className="h-5 w-5" />
        </motion.button>
      </div>

      {/* ---- right cluster (desktop) ---- */}
      <div className="hidden w-[300px] items-center justify-end gap-2.5 md:flex">
        <IconBtn active={videoOpen} onClick={() => setVideoOpen(!videoOpen)} disabled={idle} title="Video corner (muted YouTube visual)">
          <I.Video className="h-5 w-5" />
        </IconBtn>
        <IconBtn active={lyricsOpen} onClick={() => setLyricsOpen(!lyricsOpen)} title="Lyrics">
          <I.Note className="h-5 w-5" />
        </IconBtn>
        <VolumeSlider />
        <IconBtn active={eqOpen} onClick={() => setEqOpen(!eqOpen)} title="Signal chain">
          <I.Sliders className="h-5 w-5" />
        </IconBtn>
      </div>
    </motion.footer>
  )
}

function TransportButtons({ idle, status, toggle, next, prev }) {
  return (
    <div className="flex items-center gap-3">
      <motion.button whileTap={{ scale: 0.82 }} whileHover={{ scale: 1.08 }} onClick={prev} disabled={idle}
        className="rounded-full p-2 text-white/60 transition-colors hover:text-white disabled:opacity-25">
        <I.Prev className="h-5 w-5" />
      </motion.button>
      <motion.button
        whileTap={{ scale: 0.85 }}
        whileHover={{ scale: 1.06 }}
        transition={{ type: 'spring', stiffness: 500, damping: 20 }}
        onClick={toggle}
        disabled={idle}
        className="grid h-12 w-12 place-items-center rounded-full border border-acc bg-black/50 text-acc shadow-acc transition-shadow hover:shadow-acc-lg disabled:opacity-25"
      >
        {status === 'loading' ? <I.Spinner className="h-5 w-5 animate-spin" /> : status === 'playing' ? <I.Pause className="h-6 w-6" /> : <I.Play className="ml-0.5 h-6 w-6" />}
      </motion.button>
      <motion.button whileTap={{ scale: 0.82 }} whileHover={{ scale: 1.08 }} onClick={next} disabled={idle}
        className="rounded-full p-2 text-white/60 transition-colors hover:text-white disabled:opacity-25">
        <I.Next className="h-5 w-5" />
      </motion.button>
    </div>
  )
}

function IconBtn({ active, onClick, title, children, disabled }) {
  return (
    <motion.button
      whileTap={{ scale: 0.85 }}
      whileHover={{ y: -2 }}
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`rounded-xl border p-2.5 transition-all duration-300 disabled:opacity-25 ${
        active ? 'border-acc text-acc shadow-acc' : 'border-white/10 text-white/50 hover:border-white/30 hover:text-white'
      }`}
    >
      {children}
    </motion.button>
  )
}

export function SeekBar({ compact = false }) {
  const { current } = usePlayer()
  const [t, setT] = useState(0)
  const [d, setD] = useState(0)
  const bar = useRef(null)
  const dragging = useRef(false)

  useEffect(() => {
    let raf
    const loop = () => {
      const pos = engine.getPosition()
      if (!dragging.current) setT(pos.t)
      setD(pos.d || current?.duration || 0)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [current?.id, current?.duration])

  const seekFrom = (e) => {
    if (!bar.current || d <= 0) return
    const r = bar.current.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    engine.seek(ratio * d)
    setT(ratio * d)
  }
  const pct = d ? (t / d) * 100 : 0

  return (
    <div className="flex w-full items-center gap-2.5">
      <span className="w-9 text-right text-[10px] tabular-nums text-white/35">{fmtTime(t)}</span>
      <div
        ref={bar}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); seekFrom(e) }}
        onPointerMove={(e) => dragging.current && seekFrom(e)}
        onPointerUp={() => { dragging.current = false }}
        className="group relative h-4 flex-1 cursor-pointer"
      >
        <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-acc" style={{ width: `${pct}%`, boxShadow: '0 0 10px var(--acc)' }} />
        </div>
        <div
          className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white opacity-0 shadow-acc transition-opacity group-hover:opacity-100"
          style={{ left: `calc(${pct}% - 6px)` }}
        />
      </div>
      <span className="w-9 text-[10px] tabular-nums text-white/35">{fmtTime(d)}</span>
    </div>
  )
}

function VolumeSlider() {
  const { volume, setVolume } = usePlayer()
  return (
    <div className="flex items-center gap-2">
      <I.Volume className="h-4 w-4 shrink-0 text-white/45" />
      <input
        type="range"
        className="hslider w-20"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={(e) => setVolume(parseFloat(e.target.value))}
      />
    </div>
  )
}
