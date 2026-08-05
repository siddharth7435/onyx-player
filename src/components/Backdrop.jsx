import { motion, AnimatePresence } from 'framer-motion'
import { usePlayer } from '../store/usePlayerStore'
import { rgbCss } from '../utils/color'

/**
 * Living wallpaper: the current album art, massively blurred and saturated,
 * crossfading between tracks, tinted by the extracted dominant hue.
 */
export function Backdrop() {
  const { current, accent } = usePlayer()
  const thumb = current?.thumb?.replace('hqdefault', 'maxresdefault') || current?.thumb

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden bg-onyx">
      <AnimatePresence>
        {thumb && (
          <motion.img
            key={thumb}
            src={thumb}
            alt=""
            initial={{ opacity: 0, scale: 1.3 }}
            animate={{ opacity: 0.38, scale: 1.18 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.4, ease: 'easeOut' }}
            className="absolute inset-0 h-full w-full object-cover blur-[90px] saturate-[1.7]"
          />
        )}
      </AnimatePresence>

      {/* hue wash + readability gradient */}
      <div
        className="absolute inset-0 transition-all duration-1000"
        style={{
          background: `radial-gradient(120% 90% at 50% 115%, ${rgbCss(accent, 0.16)}, transparent 60%), linear-gradient(180deg, rgba(5,5,7,0.55) 0%, rgba(5,5,7,0.88) 78%)`,
        }}
      />

      {/* subtle grid texture */}
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
          backgroundSize: '46px 46px',
        }}
      />
    </div>
  )
}
