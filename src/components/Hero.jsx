import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'

/** Idle-state centre overlay shown until the first track plays. */
export function Hero() {
  const { current } = usePlayer()
  return (
    <AnimatePresence>
      {!current && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.6 }}
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-5"
        >
          <div className="eqbars"><span /><span /><span /><span /><span /></div>
          <motion.h1
            animate={{ textShadow: ['0 0 30px rgba(0,229,255,0.25)', '0 0 60px rgba(255,46,215,0.35)', '0 0 30px rgba(0,229,255,0.25)'] }}
            transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
            className="bg-gradient-to-br from-white via-white to-white/40 bg-clip-text text-7xl font-black tracking-[0.4em] text-transparent"
          >
            ONYX
          </motion.h1>
          <p className="text-[11px] uppercase tracking-[0.5em] text-white/40">
            Zero accounts · Zero tracking · Pure sound
          </p>
          <p className="mt-4 max-w-sm text-center text-xs leading-relaxed text-white/30">
            Search anything, or drop in your own FLAC files. The engine remasters it in real time,
            levels the loudness, and the room breathes with the low end.
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
