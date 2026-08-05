import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { I } from './icons'

export function Toasts() {
  const { error, setError } = usePlayer()
  return (
    <div className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2">
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -18, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="pointer-events-auto flex max-w-lg items-start gap-3 rounded-2xl border border-red-400/30 bg-[#160a0e]/90 px-4 py-3 shadow-[0_0_30px_rgba(255,60,90,0.25)] backdrop-blur-xl"
          >
            <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-red-400 shadow-[0_0_10px_rgba(255,80,100,0.8)]" />
            <div className="min-w-0 flex-1">
              <div className="text-xs leading-relaxed text-white/85">{error}</div>
              <div className="mt-1 text-[10px] text-white/40">
                Stream pipelines change often — <code className="text-white/60">npm run yt:update</code> usually fixes it.
              </div>
            </div>
            <button onClick={() => setError(null)} className="text-white/40 transition-colors hover:text-white">
              <I.Close className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
