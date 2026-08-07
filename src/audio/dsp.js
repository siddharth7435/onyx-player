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
 * Every parallel tap is level-matched so the chain stays near unity: any
 * boost that only "sounds better because louder" is banned (that trick is
 * exactly why phone volume-booster apps sound harsh).
 */
export const ENHANCE = { exciter: 0.045, reverb: 0.022, width: 1.03, drive: 0.045 }
export const ENHANCE_OFF = { exciter: 0, reverb: 0, width: 1.0, drive: 0 }

/**
 * RESTORE engine levels — honest psychoacoustic regeneration, NOT "AI" and
 * NOT true lossless. Two independent stages:
 *  AIR — rectifies the surviving 7.5–10.5 kHz octave so its energy doubles
 *        into 15–21 kHz, the band lossy codecs low-pass away (SBR-class idea,
 *        same family as HE-AAC, in reverse). 4× oversampled (no aliasing fold)
 *        and blended LOW — loud regenerated air = hiss, gentle air = sparkle.
 *  SUB — generates 2nd–4th harmonics of the 30–90 Hz band into 110–420 Hz,
 *        where phone drivers can actually reproduce them (perceived sub).
 */
export const RESTORE_MAX = { air: 0.2, sub: 0.26 }
export const RESTORE_DEFAULT = { air: 0.5, sub: 0.35 }

const N = 2048

export function makeIdentityCurve() {
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) c[i] = (i / (N - 1)) * 2 - 1
  return c
}

/**
 * Tube warmth — UNITY-GAIN-AT-ORIGIN saturator: y = tanh(k·x)/k.
 * Slope at silence is exactly 1, so normal programme levels pass untouched
 * and only genuine peaks get rounded. (The old tanh(k·x)/tanh(k) form had
 * slope ≈1.5 at normal levels — a hidden +4 dB booster feeding the ceiling,
 * which is precisely the "volume-booster harshness" this fixed.)
 */
export function makeDistortionCurve(amount = 0.4) {
  const k = 0.35 + amount * 12
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    c[i] = Math.tanh(k * x) / k
  }
  return c
}

/**
 * Exciter — soft asymmetric saturation, NO hard clamp (the old curve hit a
 * brick wall at ±1, splattering intermod junk all over the mids). The mild
 * asymmetry adds musical 2nd-harmonic content; DC offset removed.
 * Feeds a post 11.5 kHz high-pass in the engine, so only true HF harmonics
 * survive into the mix — difference-tone intermod never reaches the listener.
 */
export function makeExciterCurve() {
  const dcCorr = 0.18 * Math.tanh(0.5)
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    const y = 0.82 * Math.tanh(1.6 * x) + 0.18 * Math.tanh(2.4 * x + 0.5) - dcCorr
    c[i] = Math.max(-1, Math.min(1, y * 0.72))
  }
  return c
}

/**
 * Safety ceiling — IDENTITY below −0.9 dBFS, tanh knee to a 0.97 asymptote.
 * The previous tanh(1.35x)/norm curve bent EVERY sample (a permanent
 * soft-clipper on the whole programme — the #2 harshness source). Now it is
 * bit-transparent unless the limiter upstream ever lets a peak through.
 */
export function makeSoftCeilingCurve() {
  const KNEE = 0.9
  const HEAD = 0.07
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    const a = Math.abs(x)
    const y = a <= KNEE ? a : KNEE + HEAD * Math.tanh((a - KNEE) / HEAD)
    c[i] = Math.sign(x) * y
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
 * Compact binaural ROOM impulse — what makes SPATIAL actually audible.
 * HRTF panning alone moves the *image*; a tiny room is what pulls the sound
 * OUT of the head / past the speakers (the precedence + early-reflection cue
 * every binaural demo relies on). Structure:
 *   12 ms pre-delay (direct path stays intact — Haas window)
 *   a handful of discrete early reflections (12–65 ms, alternating signs,
 *   decorrelated L/R)
 *   short dense tail (~0.26 s, one-pole LP damped → darker with time, like air)
 * Zero external assets, computed once at startup, native ConvolverNode ≈ 0 lag.
 */
export function genBinauralRoomIR(ctx, seconds = 0.26) {
  const rate = ctx.sampleRate
  const len = Math.floor(rate * seconds)
  const buf = ctx.createBuffer(2, len, rate)
  const pre = Math.floor(rate * 0.012)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    // early reflections
    for (let k = 0; k < 9; k++) {
      const pos = pre + Math.floor(Math.random() * rate * 0.05)
      if (pos < len) d[pos] += (k % 2 ? -0.62 : 0.62) * Math.pow(0.82, k)
    }
    // dense damped tail
    let lp = 0
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / (len - pre)
      lp = lp * 0.86 + (Math.random() * 2 - 1) * 0.14
      d[i] += lp * 0.55 * Math.pow(1 - t, 3.1)
    }
  }
  return buf
}

/** CLARITY — the "clean streaming-service" house curve as 7-band dB values. */
export const EQ_PRESETS = {
  flat:    [0, 0, 0, 0, 0, 0, 0],
  clarity: [-0.5, -2, -1, 0, 1, 1.5, 2],
  bass:    [4, 2, 0, 0, 0, 0, 0],
  vocal:   [-0.5, 0, 1, 2, 2.5, 1.5, 0.5],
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
  // normalize by the TRUE peak (asymmetry pushes tanh past tanh(1.9) at x=1)
  const norm = Math.tanh(1.9 + 0.45)
  const c = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1
    c[i] = Math.tanh(1.9 * x + 0.45 * Math.sign(x) * x * x) / norm
  }
  return c
}
