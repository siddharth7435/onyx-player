import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { I } from './icons'

/**
 * Muted YouTube visual for the current track — a PiP-style corner player.
 * Sound always comes from the ONYX engine (gapless, DSP); this iframe is a
 * legal embedded, muted moving picture for atmosphere. Honest limits: it's
 * unsynced, and some labels forbid embedding (YouTube shows its own card
 * then — nothing ONYX can do about that).
 */
export function VideoCorner() {
  const { current, videoOpen, setVideoOpen } = usePlayer()
  const isYt = current && !current.local && current.source !== 'audius'

  return (
    <AnimatePresence>
      {videoOpen && current && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 8 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="glass-panel fixed right-3 top-[118px] z-20 w-[172px] overflow-hidden rounded-2xl border border-white/10 md:right-4 md:top-16 md:w-[340px]"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="text-[8px] font-semibold tracking-[0.2em] text-white/40">VIDEO · MUTED VISUAL</span>
            <button
              onClick={() => setVideoOpen(false)}
              className="rounded-md p-1 text-white/40 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Close video"
            >
              <I.Close className="h-3.5 w-3.5" />
            </button>
          </div>
          {isYt ? (
            <div className="aspect-video w-full bg-black">
              <iframe
                key={current.id}
                src={`https://www.youtube-nocookie.com/embed/${current.id}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&playsinline=1`}
                title="Track video"
                className="h-full w-full"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="grid aspect-video w-full place-items-center bg-black/40 px-3 text-center text-[10px] leading-relaxed text-white/35">
              No official video for this source — visuals exist for YouTube tracks only.
            </div>
          )}
          <div className="px-2.5 py-1 text-[8px] leading-snug text-white/25">unsynced · labels may block embedding</div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
