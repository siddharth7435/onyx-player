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

/**
 * Neutral "Enhance ON" tuning for the parallel stages — deliberately gentle.
 * These are parallel *additions* to already-mastered tracks: too much reverb
 * washes out spacious mixes, too much exciter hisses on noisy uploads, too
 * much M/S smears the centre image, too much drive distorts loud masters.
 */
export const ENHANCE = { exciter: 0.06, reverb: 0.025, width: 1.03, drive: 0.045 }
export const ENHANCE_OFF = { exciter: 0, reverb: 0, width: 1.0, drive: 0 }

/**
 * RESTORE engine levels — honest psychoacoustic regeneration, NOT "AI" and
 * NOT true lossless. Two independent stages:
 *  AIR — rectifies the surviving 7.5–10.5 kHz octave so its energy doubles
 *        into 15–21 kHz, the band lossy codecs low-pass away (SBR-class idea,
 *        same family as HE-AAC, in reverse). Blended low under the program.
 *  SUB — generates 2nd–4th harmonics of the 30–90 Hz band into 110–420 Hz,
 *        where phone drivers can actually reproduce them (perceived sub).
 */
export const RESTORE_MAX = { air: 0.26, sub: 0.30 }
export const RESTORE_DEFAULT = { air: 0.55, sub: 0.4 }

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

/**
 * Full-wave rectification curve |x|: feeding a narrow octave band through it
 * doubles its frequency (a 8–10 kHz band becomes 16–20 kHz). The classic
 * harmonic-regeneration trick for rebuilding the band lossy codecs delete.
 */
export function makeRectifierCurve() {
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) c[i] = Math.abs((i / (N - 1)) * 2 - 1)
  return c
}

/**
 * Asymmetric soft-saturator for the virtual-sub stage: the slight asymmetry
 * emphasizes even harmonics of deep bass so small speakers "render" sub-bass
 * psychoacoustically (MaxxBass-style), normalized to ±~1.
 */
export function makeSubCurve() {
  const norm = Math.tanh(1.9)
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    c[i] = Math.tanh(1.9 * x + 0.45 * Math.sign(x) * x * x) / norm
  }
  return c
}
