/**
 * Adaptive clarity store — picks the render tier from the hardware benchmark,
 * allows manual override, and can step DOWN live if the scene starts dropping
 * frames (never steps back up automatically, to avoid oscillation).
 */
import { create } from 'zustand'
import { runBenchmark, TIERS } from '../system/benchmark'
import { storage } from '../utils/storage'

const ORDER = ['off', 'low', 'mid', 'high']

export const useQuality = create((set, get) => ({
  mode: storage.get('quality.mode', 'auto'), // 'auto' | 'high' | 'mid' | 'low' | 'off'
  benchTier: null,   // measured tier (when mode = auto)
  bench: null,       // full probe readout
  tier: 'mid',       // EFFECTIVE tier used by the scene
  ready: false,

  init: async () => {
    if (get().ready) return
    set({ ready: true })
    const bench = await runBenchmark()
    const { mode } = get()
    set({
      bench,
      benchTier: bench.tier,
      tier: mode === 'auto' ? bench.tier : mode,
    })
  },

  setMode: (mode) => {
    storage.set('quality.mode', mode)
    const { benchTier } = get()
    set({ mode, tier: mode === 'auto' ? benchTier || 'mid' : mode })
  },

  /** Called by the in-scene FPS watchdog when sustained fps < threshold. */
  stepDown: () => {
    const { tier } = get()
    const idx = ORDER.indexOf(tier)
    if (idx > 0) {
      const next = ORDER[idx - 1]
      console.info(`[ONYX] sustained frame drops → clarity ${tier} → ${next}`)
      set({ tier: next })
    }
  },

  cfg: () => TIERS[get().tier] || TIERS.mid,
}))
