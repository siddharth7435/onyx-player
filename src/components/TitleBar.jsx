import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { I } from './icons'
import pkg from '../../package.json'

export function TitleBar() {
  const [maxed, setMaxed] = useState(false)
  const bridge = typeof window !== 'undefined' && window.onyx

  useEffect(() => {
    if (!bridge) return
    return window.onyx.onMaximized(setMaxed)
  }, [])

  const btn = 'no-drag h-8 w-11 grid place-items-center text-white/60 hover:text-white hover:bg-white/10 transition-colors'

  return (
    <header className="drag-region relative z-30 flex h-10 shrink-0 items-center justify-between border-b border-white/5 bg-black/30 pl-4 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <div className="h-2.5 w-2.5 rounded-full bg-acc shadow-acc" />
        <span className="text-[13px] font-semibold tracking-[0.35em] text-white/85">ONYX</span>
        <span className="text-[10px] tracking-[0.2em] text-white/30">AUDIO DECK · v{pkg.version}</span>
      </div>
      {bridge && (
        <div className="flex h-full">
          <motion.button whileTap={{ scale: 0.9 }} className={btn} onClick={() => window.onyx.win.min()} title="Minimize">
            <I.Minus className="h-3.5 w-3.5" />
          </motion.button>
          <motion.button whileTap={{ scale: 0.9 }} className={btn} onClick={() => window.onyx.win.max()} title="Maximize">
            {maxed ? <I.Copy className="h-3.5 w-3.5" /> : <I.Square className="h-3.5 w-3.5" />}
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.9 }}
            className="no-drag h-8 w-11 grid place-items-center text-white/60 hover:bg-red-500/80 hover:text-white transition-colors"
            onClick={() => window.onyx.win.close()}
            title="Close"
          >
            <I.Close className="h-4 w-4" />
          </motion.button>
        </div>
      )}
    </header>
  )
}
