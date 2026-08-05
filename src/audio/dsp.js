/**
 * dsp.js — curve + impulse primitives for the hi-fi chain.
 * (v2: listening-mode macros removed; the engine is a single reference chain.)
 */

export const EQ_BANDS = [
  { type: 'lowshelf',  freq: 60,    q: 0.9, label: '60'   },
  { type: 'peaking',   freq: 160,   q: 1.0, label: '160'  },
  { type: 'peaking',   freq: 400,   q: 1.0, label: '400'  },
  { type: 'peaking',   freq: 1000,  q: 0.9, label: '1K'   },
  { type: 'peaking',   freq: 2500,  q: 0.9, label: '2.5K' },
  { type: 'peaking',   freq: 6000,  q: 0.9, label: '6K'   },
  { type: 'highshelf', freq: 12000, q: 0.7, label: 'AIR'  },
]

/** Neutral "Enhance ON" tuning for the parallel stages. */
export const ENHANCE = { exciter: 0.12, reverb: 0.06, width: 1.06, drive: 0.08 }
export const ENHANCE_OFF = { exciter: 0, reverb: 0, width: 1.0, drive: 0 }

const N = 2048

export function makeIdentityCurve() {
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) c[i] = (i / (N - 1)) * 2 - 1
  return c
}

export function makeDistortionCurve(amount = 0.4) {
  const k = amount * 6 + 1e-4
  const norm = Math.tanh(1 + k)
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    c[i] = Math.tanh(x * (1 + k)) / norm
  }
  return c
}

export function makeExciterCurve() {
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    const y = x + 0.28 * x * x * x + 0.12 * Math.sign(x) * x * x
    c[i] = Math.max(-1, Math.min(1, y))
  }
  return c
}

export function makeSoftCeilingCurve() {
  const c = new Float32Array(N)
  const norm = Math.tanh(1.35)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    c[i] = (Math.tanh(1.35 * x) / norm) * 0.98
  }
  return c
}

/** Stereo exponentially-decaying noise IR — the soundstage "pad". */
export function genImpulseResponse(ctx, seconds = 1.6, decay = 2.4) {
  const rate = ctx.sampleRate
  const len = Math.floor(rate * seconds)
  const buf = ctx.createBuffer(2, len, rate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const t = i / len
      lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28
      d[i] = lp * Math.pow(1 - t, decay)
    }
  }
  return buf
}
