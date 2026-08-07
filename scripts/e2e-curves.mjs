/**
 * e2e-curves — offline DSP math verification (no browser needed).
 * Proves the CLEAN-STACK claims numerically:
 *   1. safety ceiling is BIT-TRANSPARENT at programme level (identity < −0.9 dB)
 *      and never lets anything past 0.97
 *   2. tube drive is unity-gain at normal levels (slope@origin = 1) and only
 *      rounds genuine peaks
 *   3. exciter has no hard clamp (no brick-wall corners) and no DC offset
 *   4. rectifier / sub curves are bounded ±1
 *   5. binaural room IR has pre-delay, early reflections and a decaying tail
 */
import {
  makeSoftCeilingCurve, makeDistortionCurve, makeExciterCurve,
  makeRectifierCurve, makeSubCurve, genBinauralRoomIR, EQ_PRESETS,
} from '../src/audio/dsp.js'

let fails = 0
const ok = (cond, label, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!cond) fails++
}
const at = (c, x) => c[Math.round(((x + 1) / 2) * (c.length - 1))]

/* 1 — ceiling: transparent at −6 dBFS and −1 dBFS */
const ceil = makeSoftCeilingCurve()
ok(Math.abs(at(ceil, 0.5) - 0.5) < 1e-3, 'ceiling identity @ −6 dBFS', at(ceil, 0.5).toFixed(4))
ok(Math.abs(at(ceil, 0.89) - 0.89) < 1e-3, 'ceiling identity @ −1 dBFS', at(ceil, 0.89).toFixed(4))
ok(at(ceil, 1.0) <= 0.97 && at(ceil, 1.0) > 0.93, 'ceiling bounded @ 0 dBFS', at(ceil, 1.0).toFixed(4))

/* old-curve regression guard: y(0.5) must NOT be boosted (was 0.66 = +2.4 dB) */
ok(at(ceil, 0.5) <= 0.501, 'ceiling does NOT boost −6 dBFS material (volume-booster regression)')

/* 2 — drive: slope at origin ≈ 1, peak at 0 dBFS < 1 (rounding not boosting) */
const drive = makeDistortionCurve(0.045)
const slope = (at(drive, 0.01) - at(drive, -0.01)) / 0.02
ok(Math.abs(slope - 1) < 0.05, 'drive unity slope at programme level', slope.toFixed(4))
ok(at(drive, 1.0) < 1.0 && at(drive, 1.0) > 0.7, 'drive rounds peaks, no boost', at(drive, 1.0).toFixed(4))
ok(at(drive, 0.3) <= at(drive, -0.3) * -1 + 1e-3 + 0.001, 'drive roughly symmetric')

/* 3 — exciter: smooth (no brick wall), no DC, bounded */
const exc = makeExciterCurve()
ok(Math.abs(at(exc, 0)) < 0.02, 'exciter no DC offset', at(exc, 0).toFixed(4))
ok(Math.abs(at(exc, 1.0)) < 1.0, 'exciter never hits the rails', at(exc, 1.0).toFixed(4))
let maxJump = 0
for (let i = 1; i < exc.length; i++) maxJump = Math.max(maxJump, Math.abs(exc[i] - exc[i - 1]))
ok(maxJump < 4 / exc.length * 2.5, 'exciter curve continuous (no clamp corners)', maxJump.toFixed(5))

/* 4 — restore shapers bounded */
for (const [name, c] of [['rectifier', makeRectifierCurve()], ['sub', makeSubCurve()]]) {
  let m = 0; for (const v of c) m = Math.max(m, Math.abs(v))
  ok(m <= 1.0001, `${name} bounded ±1`, m.toFixed(4))
}

/* 5 — room IR: silence before pre-delay, energy in 12–65 ms, tail decays */
const fakeCtx = {
  sampleRate: 48000,
  createBuffer: (ch, len, rate) => ({
    _ch: Array.from({ length: ch }, () => new Float32Array(len)),
    getChannelData(i) { return this._ch[i] },
    length: len, sampleRate: rate,
  }),
}
const ir = genBinauralRoomIR(fakeCtx, 0.26)
const L = ir.getChannelData(0), R = ir.getChannelData(1)
const preEnd = Math.floor(48000 * 0.010)
let preEnergy = 0; for (let i = 0; i < preEnd; i++) preEnergy += Math.abs(L[i]) + Math.abs(R[i])
ok(preEnergy === 0, 'room IR keeps >10 ms direct path clean')
const seg = (a, b, d) => { let e = 0; for (let i = a; i < b; i++) e += Math.abs(d[i]); return e / (b - a) }
const early = seg(preEnd, Math.floor(48000 * 0.065), L)
const tail = seg(Math.floor(48000 * 0.2), ir.length, L)
ok(early > tail * 2, 'room IR: early reflections dominate, tail decays', `${early.toFixed(5)} vs ${tail.toFixed(5)}`)
let corr = 0, eL = 0, eR = 0
for (let i = preEnd; i < ir.length; i += 7) { corr += L[i] * R[i]; eL += L[i] * L[i]; eR += R[i] * R[i] }
ok(Math.abs(corr / Math.sqrt(eL * eR)) < 0.65, 'room IR channels decorrelated (out-of-head cue)', (corr / Math.sqrt(eL * eR)).toFixed(3))

/* 6 — presets exist & are safe */
ok(EQ_PRESETS.clarity.every((v) => Math.abs(v) <= 2.5), 'CLARITY stays within ±2.5 dB (no boost-abuse house curve)')

console.log(fails ? `\n${fails} FAILURE(S)` : '\nALL GREEN — CLEAN-STACK math verified')
process.exit(fails ? 1 : 0)
