/**
 * AudioEngine v2 — ONYX hi-fi core.
 *
 *  ┌─ Deck A (media element) ─┐
 *  ├─ Deck B (media element) ─┼─ deck gains (equal-power crossfader)
 *  └─ BufferDeck (local files)┘          │  ← gapless + prefetch live here
 *                                        ▼
 *   mixIn → DC blocker → 7-band EQ → M/S widener → tube drive (unity-gain) → busPre
 *     ├─ exciter (8.8kHP → 4×-oversampled harmonics → 11.5kHP) ┐
 *     ├─ convolver (generated IR)                              ├→ busPost
 *     ├─ RESTORE air + sub (4× oversampled, level-matched)     │   → glue 1.7:1
 *     └─ mainDry (ducked while SPATIAL re-renders objects)     ┘   → limiter −1.5 dBFS
 *        SPATIAL objects (mid/rear/top M/S + binaural room) → busPost
 *          → identity safety ceiling → master → LOUDNESS (norm) → analyser → speakers
 * Every nonlinear stage is oversampled & unity-gain staged — no hidden boost:
 * that's what separates "hi-fi DSP" from the volume-booster sound.
 *
 * Three playback transports, picked automatically per source:
 *   1. DSP   — stream URL passes a CORS probe (Electron: always) → full chain
 *   2. DIRECT— CORS-blocked stream (plain browser): element plays natively,
 *               crossfade + gapless still work, visualizer goes ambient
 *   3. BUFFER— local file: fully decoded = mathematically gapless playback,
 *               seek anywhere, true full-file ReplayGain analysis
 */
import {
  EQ_BANDS, ENHANCE, ENHANCE_OFF, RESTORE_MAX, RESTORE_DEFAULT,
  makeIdentityCurve, makeDistortionCurve, makeExciterCurve,
  makeSoftCeilingCurve, genImpulseResponse, genBinauralRoomIR,
  makeRectifierCurve, makeSubCurve,
} from './dsp'
import { computeReplayGainDb, RollingLoudness } from './normalize'

const RAMP = 0.35
const FADE = 2.2        // crossfade seconds (gapless overlap)
const NEAR_END = 9      // prefetch trigger: seconds before track end
const STEPS = 64

const fadeOutCurve = new Float32Array(STEPS).map((_, i) => Math.cos((i / (STEPS - 1)) * Math.PI * 0.5))
const fadeInCurve = new Float32Array(STEPS).map((_, i) => Math.sin((i / (STEPS - 1)) * Math.PI * 0.5))

export class AudioEngine {
  constructor() {
    this.ctx = null
    this.active = 0
    this.decks = [null, null]
    this.buf = null // { buffer, source, gain, offsetAtStart, ctxAtStart, state:'playing'|'paused', fileName }
    this.playing = false
    this.transport = null // 'dsp' | 'direct' | 'buffer'
    this.enhanceOn = true
    this.normalizeOn = false // spec: dynamics preserved by default (peak-glue only)
    this.restoreOn = true
    this.restAir = RESTORE_DEFAULT.air
    this.restSub = RESTORE_DEFAULT.sub
    this.spatialMode = 'off' // 'off' | 'binaural' | 'crossfeed' | 'wide' | 'discrete'
    this.spatialAmount = 0.6
    this.volume = 0.85
    this.onEnded = null
    this.onNearEnd = null      // → store primes the next track
    this.onAutoAdvance = null  // → store swaps to the primed track (sample-timed)
    this.onProgress = null
    this.onTransport = null
    this.onMediaError = null
    this._bandValues = new Array(EQ_BANDS.length).fill(0)
    this._level = { bass: 0, mid: 0, treble: 0, rms: 0 }
    this._corsCache = new Map()
    this._nearFired = false
    this._autoFired = false
    this._primed = null // { url, deck }
    this._norm = new RollingLoudness()
    this._normDb = 0
    this._raf = 0
    this._lastNormPush = 0
  }

  get ready() { return !!this.ctx }
  get el() { const d = this.decks[this.active]; return this.transport === 'buffer' ? null : d?.el || null }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return this
    }
    const AC = window.AudioContext || window.webkitAudioContext
    this.ctx = new AC({ latencyHint: 'interactive' })
    this._buildChain()
    this._buildDeck(0)
    this._buildDeck(1)
    this._loop()
    return this
  }

  /* =============================== graph =============================== */

  _buildChain() {
    const ctx = this.ctx

    this.mixIn = ctx.createGain()

    this.dcBlock = ctx.createBiquadFilter()
    this.dcBlock.type = 'highpass'; this.dcBlock.frequency.value = 16; this.dcBlock.Q.value = 0.5

    this.bands = EQ_BANDS.map(({ type, freq, q }) => {
      const f = ctx.createBiquadFilter()
      f.type = type; f.frequency.value = freq
      if (f.Q && q) f.Q.value = q
      return f
    })

    this.mixIn.connect(this.dcBlock)
    let prev = this.dcBlock
    for (const b of this.bands) { prev.connect(b); prev = b }
    this.toneTap = ctx.createGain()
    prev.connect(this.toneTap)

    /* M/S widener */
    this.split = ctx.createChannelSplitter(2)
    this.merge = ctx.createChannelMerger(2)
    this._midSum = ctx.createGain()
    this._sidePos = ctx.createGain()
    this._sideNeg = ctx.createGain(); this._sideNeg.gain.value = -1
    this._sideSum = ctx.createGain()
    this._midTap = ctx.createGain(); this._midTap.gain.value = 0.5
    this._sideTap = ctx.createGain(); this._sideTap.gain.value = ENHANCE.width * 0.5
    this._sideInv = ctx.createGain(); this._sideInv.gain.value = -1
    this.toneTap.connect(this.split)
    this.split.connect(this._midSum, 0); this.split.connect(this._midSum, 1)
    this.split.connect(this._sidePos, 0); this.split.connect(this._sideNeg, 1)
    this._sidePos.connect(this._sideSum); this._sideNeg.connect(this._sideSum)
    this._midSum.connect(this._midTap)
    this._sideSum.connect(this._sideTap)
    this._midTap.connect(this.merge, 0, 0); this._midTap.connect(this.merge, 0, 1)
    this._sideTap.connect(this.merge, 0, 0)
    this._sideTap.connect(this._sideInv); this._sideInv.connect(this.merge, 0, 1)

    /* tube drive (unity-gain saturator — warmth without the fake loudness) */
    this.drive = ctx.createWaveShaper()
    this.drive.curve = makeDistortionCurve(ENHANCE.drive)
    this.drive.oversample = '4x'
    this.merge.connect(this.drive)
    this.busPre = ctx.createGain()
    this.drive.connect(this.busPre)

    /* exciter — 4× oversampled (no aliasing fold) + post 11.5 kHz high-pass
     * so only genuine HF harmonics blend in; difference-tone intermod from
     * the saturator is filtered out before it can "hiss" over the mids. */
    this.excHP = ctx.createBiquadFilter()
    this.excHP.type = 'highpass'; this.excHP.frequency.value = 8800
    this.excShaper = ctx.createWaveShaper()
    this.excShaper.curve = makeExciterCurve(); this.excShaper.oversample = '4x'
    this.excPostHP = ctx.createBiquadFilter()
    this.excPostHP.type = 'highpass'; this.excPostHP.frequency.value = 11500; this.excPostHP.Q.value = 0.7
    this.excGain = ctx.createGain(); this.excGain.gain.value = ENHANCE.exciter
    this.busPre.connect(this.excHP)
    this.excHP.connect(this.excShaper)
    this.excShaper.connect(this.excPostHP)
    this.excPostHP.connect(this.excGain)

    /* soundstage pad */
    this.convolver = ctx.createConvolver()
    this.convolver.buffer = genImpulseResponse(ctx, 1.6, 2.4)
    this.revGain = ctx.createGain(); this.revGain.gain.value = ENHANCE.reverb
    this.busPre.connect(this.convolver); this.convolver.connect(this.revGain)

    /* RESTORE — stage 1: harmonic hi-band regen (SBR-class, honest DSP).
     * Lossy codecs low-pass the top octave (≈15.5 kHz @128 kbps). We rectify
     * the surviving 7.5–10.5 kHz band so its energy doubles into 15–21 kHz,
     * band-limit the result, compress it smooth and blend it low. */
    this.rgInHP = ctx.createBiquadFilter()
    this.rgInHP.type = 'highpass'; this.rgInHP.frequency.value = 7500; this.rgInHP.Q.value = 0.5
    this.rgInLP = ctx.createBiquadFilter()
    this.rgInLP.type = 'lowpass'; this.rgInLP.frequency.value = 10500; this.rgInLP.Q.value = 0.5
    this.rgRect = ctx.createWaveShaper()
    this.rgRect.curve = makeRectifierCurve(); this.rgRect.oversample = '4x'
    this.rgOutHP = ctx.createBiquadFilter()
    this.rgOutHP.type = 'highpass'; this.rgOutHP.frequency.value = 14500; this.rgOutHP.Q.value = 0.7
    this.rgOutLP = ctx.createBiquadFilter()
    this.rgOutLP.type = 'lowpass'; this.rgOutLP.frequency.value = 19500; this.rgOutLP.Q.value = 0.7
    this.rgComp = ctx.createDynamicsCompressor()
    this.rgComp.threshold.value = -34; this.rgComp.knee.value = 18
    this.rgComp.ratio.value = 6; this.rgComp.attack.value = 0.002; this.rgComp.release.value = 0.14
    this.rgGain = ctx.createGain()
    this.rgGain.gain.value = this.restoreOn ? this.restAir * RESTORE_MAX.air : 0
    this.busPre.connect(this.rgInHP)
    this.rgInHP.connect(this.rgInLP)
    this.rgInLP.connect(this.rgRect)
    this.rgRect.connect(this.rgOutHP)
    this.rgOutHP.connect(this.rgOutLP)
    this.rgOutLP.connect(this.rgComp)
    this.rgComp.connect(this.rgGain)

    /* RESTORE — stage 2: virtual sub-bass (psychoacoustic, for small drivers).
     * Phones can't reproduce 30–90 Hz; we synthesize its 2nd–4th harmonics
     * into 110–420 Hz where the driver CAN play, so the sub is perceived. */
    this.sbInLP = ctx.createBiquadFilter()
    this.sbInLP.type = 'lowpass'; this.sbInLP.frequency.value = 90; this.sbInLP.Q.value = 0.7
    this.sbShaper = ctx.createWaveShaper()
    this.sbShaper.curve = makeSubCurve(); this.sbShaper.oversample = '4x'
    this.sbOutHP = ctx.createBiquadFilter()
    this.sbOutHP.type = 'highpass'; this.sbOutHP.frequency.value = 110; this.sbOutHP.Q.value = 0.7
    this.sbOutLP = ctx.createBiquadFilter()
    this.sbOutLP.type = 'lowpass'; this.sbOutLP.frequency.value = 420; this.sbOutLP.Q.value = 0.5
    this.sbComp = ctx.createDynamicsCompressor()
    this.sbComp.threshold.value = -30; this.sbComp.knee.value = 16
    this.sbComp.ratio.value = 5; this.sbComp.attack.value = 0.003; this.sbComp.release.value = 0.18
    this.sbGain = ctx.createGain()
    this.sbGain.gain.value = this.restoreOn ? this.restSub * RESTORE_MAX.sub : 0
    this.busPre.connect(this.sbInLP)
    this.sbInLP.connect(this.sbShaper)
    this.sbShaper.connect(this.sbOutHP)
    this.sbOutHP.connect(this.sbOutLP)
    this.sbOutLP.connect(this.sbComp)
    this.sbComp.connect(this.sbGain)

    /* Main dry path — DUCKED while a spatial mode re-renders the field from
     * objects. (An "upmixer" that only adds tails on top of untouched stereo
     * is barely audible: the original 2-channel image still dominates. Real
     * upmixers reconstruct the mix from objects — so SPATIAL does too.) */
    this.busPost = ctx.createGain()
    this.mainDry = ctx.createGain()
    this.busPre.connect(this.mainDry)
    this.mainDry.connect(this.busPost)
    this.excGain.connect(this.busPost)
    this.revGain.connect(this.busPost)
    this.rgGain.connect(this.busPost)
    this.sbGain.connect(this.busPost)

    /* ================= SPATIAL — honest object-based upmix =================
     * M/S ambience extraction (PLII/Neural:X class — NOT licensed Dolby
     * Atmos): the stereo field decomposes into psychoacoustic "objects" —
     *   MID  (L+R — vocals/lead, anchored front)
     *   REAR (L−R ambience, 12 ms delay + HF damp — precedence pulls it back)
     *   TOP  (L−R above 6.6 kHz — air/height cue)
     * …rendered four honest ways:
     *   binaural  — true HRTF convolution + compact room (headphones)
     *   crossfeed — room-like channel bleed + object beds (nearfield speakers)
     *   wide      — extra stereo-difference energy past the cabinets + room
     *   discrete  — mapped onto real channels when the OS exposes > 2
     * Mono-fold safe: rear/top derive from the side channel, cancelling on
     * mono exactly like commercial upmixers. Native nodes only ≈ 0 lag. */
    this.objMid = ctx.createGain(); this.objMid.gain.value = 0.5
    this._midSum.connect(this.objMid)

    this.objRearDelay = ctx.createDelay(0.05); this.objRearDelay.delayTime.value = 0.012
    this.objRearLP = ctx.createBiquadFilter()
    this.objRearLP.type = 'lowpass'; this.objRearLP.frequency.value = 5800; this.objRearLP.Q.value = 0.6
    this._sideSum.connect(this.objRearDelay); this.objRearDelay.connect(this.objRearLP)

    this.objTopHP = ctx.createBiquadFilter()
    this.objTopHP.type = 'highpass'; this.objTopHP.frequency.value = 6600; this.objTopHP.Q.value = 0.7
    this._sideSum.connect(this.objTopHP)

    this.spatialSink = ctx.createGain()
    this.spatialSink.connect(this.busPost)

    const mkChain = (src, ...nodes) => { let prev = src; for (const n of nodes) { prev.connect(n); prev = n } return prev }
    const mkHrtf = (x, y, z) => {
      const p = ctx.createPanner()
      p.panningModel = 'HRTF'
      p.distanceModel = 'inverse'; p.refDistance = 1
      p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z
      return p
    }
    const mkPan = (v) => { const n = ctx.createStereoPanner(); n.pan.value = v; return n }

    // tail 1 — binaural (headphones): genuine HRTF convolution per object +
    // a compact ROOM on the ambience bed (early reflections externalize the
    // sound — this is the difference between "image shifts" and true 3D)
    this.binMidIn = ctx.createGain(); this.binMidPan = mkHrtf(0, 0, -1.8)
    mkChain(this.objMid, this.binMidIn, this.binMidPan, this.spatialSink)
    this.binRearIn = ctx.createGain(); this.binRearPan = mkHrtf(0, 0.35, 2.4)
    mkChain(this.objRearLP, this.binRearIn, this.binRearPan, this.spatialSink)
    this.binTopIn = ctx.createGain(); this.binTopPan = mkHrtf(0, 2.4, -0.4)
    mkChain(this.objTopHP, this.binTopIn, this.binTopPan, this.spatialSink)

    this.spRoom = ctx.createConvolver()
    this.spRoom.buffer = genBinauralRoomIR(ctx, 0.26)
    this.spRoomMode = ctx.createGain() // mode mix into the room
    this.spRoomOut = ctx.createGain()  // room level into the field
    mkChain(this.objRearLP, this.spRoomMode, this.spRoom, this.spRoomOut, this.spatialSink)

    // tail 2 — crossfeed (two physical speakers)
    this.cfMidIn = ctx.createGain(); mkChain(this.objMid, this.cfMidIn, mkPan(0), this.spatialSink)
    this.cfRearIn = ctx.createGain(); mkChain(this.objRearLP, this.cfRearIn, mkPan(0), this.spatialSink)
    this.cfTopIn = ctx.createGain(); mkChain(this.objTopHP, this.cfTopIn, mkPan(0), this.spatialSink)

    // tail 3 — WIDE (speakers/laptop): extra stereo-difference energy pushed
    // out past the cabinets (+side → 85% L, −side → 85% R = pure M/S width,
    // cancels perfectly on mono) + the ambience room
    this.wdPos = ctx.createGain(); mkChain(this._sideSum, this.wdPos, mkPan(0.85), this.spatialSink)
    this.wdNegG = ctx.createGain(); this.wdNegG.gain.value = -1
    this.wdNeg = ctx.createGain(); mkChain(this._sideSum, this.wdNegG, this.wdNeg, mkPan(-0.85), this.spatialSink)
    this.wdTopIn = ctx.createGain(); mkChain(this.objTopHP, this.wdTopIn, mkPan(0), this.spatialSink)
    // main-channel room bleed: 0.35 ms delay, 780 Hz lowpass, into the opposite side
    this.cfSplit = ctx.createChannelSplitter(2)
    this.busPre.connect(this.cfSplit)
    this.cfXL = this._mkCrossfeed(ctx)
    this.cfXR = this._mkCrossfeed(ctx)
    this.cfSplit.connect(this.cfXL.first, 0)
    this.cfSplit.connect(this.cfXR.first, 1)
    mkChain(this.cfXL.last, mkPan(1), this.spatialSink)
    mkChain(this.cfXR.last, mkPan(-1), this.spatialSink)

    /* output conditioning — CLEAN-STACK (rebuilt after the "volume-booster
     * harshness" report). Three stages, each with ONE job:
     *   1. glue   — 1.7:1 @ −10 dB: only rounds genuine transient peaks,
     *               programme passes untouched (no constant squashing)
     *   2. limiter— 20:1 @ −1.5 dBFS, 1 ms attack: NOTHING exceeds the
     *               ceiling, no matter how many FX taps are summed
     *   3. ceiling— identity-curve safety shaper (bit-transparent < −0.9 dB),
     *               catches intersample overs the limiter misses
     * No stage adds gain: "better because louder" is banned in this chain. */
    this.comp = ctx.createDynamicsCompressor()
    this.comp.threshold.value = -10; this.comp.knee.value = 10
    this.comp.ratio.value = 1.7; this.comp.attack.value = 0.008; this.comp.release.value = 0.22
    this.limiter = ctx.createDynamicsCompressor()
    this.limiter.threshold.value = -1.5; this.limiter.knee.value = 0
    this.limiter.ratio.value = 20; this.limiter.attack.value = 0.001; this.limiter.release.value = 0.08
    this.ceiling = ctx.createWaveShaper()
    this.ceiling.curve = makeSoftCeilingCurve(); this.ceiling.oversample = '2x'
    this.master = ctx.createGain(); this.master.gain.value = this.volume
    this.normGain = ctx.createGain() // loudness leveling lives here
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.72
    this._byteFreq = new Uint8Array(this.analyser.frequencyBinCount)
    this._byteTime = new Uint8Array(this.analyser.fftSize)

    this.busPost.connect(this.comp)
    this.comp.connect(this.limiter)
    this.limiter.connect(this.ceiling)
    this.ceiling.connect(this.master)
    this.master.connect(this.normGain)
    this.normGain.connect(this.analyser)
    this.analyser.connect(ctx.destination)

    /* ——— discrete multichannel tail (built only when the device reports
     * more than 2 channels — e.g. a 5.1/7.1 AVR over HDMI). Maps the honest
     * M/S objects onto physical channels (VBAP-style fixed weighting):
     *   0/1 front L·R (main) · 2 centre (mid) · 3 LFE (mid ≤110 Hz)
     *   4/5 rear (ambience) · 6/7 side/top (height band, when ≥ 8 ch)    ——— */
    this._mcConnected = false
    this._mcReady = false
    this.mcChannelCount = ctx.destination.maxChannelCount || 2
    if (this.mcChannelCount > 2) {
      const n = Math.min(8, this.mcChannelCount)
      this._mcMerger = ctx.createChannelMerger(n)
      this._mcIn = ctx.createChannelSplitter(2)
      const mcG = (v) => { const g = ctx.createGain(); g.gain.value = 0; return g }
      this.mcGains = {}
      const mergeInto = (node, chans, key) => {
        const g = mcG(0)
        node.connect(g)
        for (const c of chans) if (c < n) g.connect(this._mcMerger, 0, c)
        this.mcGains[key] = g
      }
      mergeInto(this.objMid, [2], 'mid')
      this.mcLfeLP = ctx.createBiquadFilter()
      this.mcLfeLP.type = 'lowpass'; this.mcLfeLP.frequency.value = 110; this.mcLfeLP.Q.value = 0.7
      this.objMid.connect(this.mcLfeLP)
      mergeInto(this.mcLfeLP, [3], 'lfe')
      mergeInto(this.objRearLP, [4, 5], 'rear')
      if (n >= 8) mergeInto(this.objTopHP, [6, 7], 'top')
      this._mcReady = true
    }

    this._applySpatial()
  }

  /** One crossfeed branch: input gain-start → 0.35 ms delay → 780 Hz LP → level. */
  _mkCrossfeed(ctx) {
    const first = ctx.createDelay(0.005)
    first.delayTime.value = 0.00035
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'; lp.frequency.value = 780; lp.Q.value = 0.6
    const last = ctx.createGain()
    last.gain.value = 0
    first.connect(lp); lp.connect(last)
    return { first, last }
  }

  /* ===================== spatial runtime control ===================== */

  /* Spatial runtime — the field is RE-RENDERED from objects:
   * mainDry ducks while object beds rise, so the mode is unmistakably
   * audible (the old additive-only design buried it under untouched stereo).
   * Totals stay roughly level-matched; the CLEAN-STACK limiter catches the
   * remainder. All constants below are per full DEPTH (a=1). */
  _applySpatial() {
    if (!this.ctx) return
    const m = this.spatialMode
    const a = this.spatialAmount
    const set = (p, v) => this._rampGain(p, v, 0.3)
    const binaural = m === 'binaural'
    const crossfeed = m === 'crossfeed'
    const wide = m === 'wide'

    set(this.mainDry.gain, binaural ? 1 - 0.62 * a : crossfeed ? 1 - 0.35 * a : wide ? 1 - 0.18 * a : 1)

    set(this.binMidIn.gain, binaural ? 1.0 * a : 0)
    set(this.binRearIn.gain, binaural ? 1.15 * a : 0)
    set(this.binTopIn.gain, binaural ? 0.75 * a : 0)
    set(this.spRoomMode.gain, binaural ? 1 : wide ? 0.8 : crossfeed ? 0.7 : 0)
    set(this.spRoomOut.gain, binaural ? 0.5 * a : wide ? 0.35 * a : crossfeed ? 0.28 * a : 0)

    set(this.cfMidIn.gain, crossfeed ? 0.65 * a : 0)
    set(this.cfRearIn.gain, crossfeed ? 0.9 * a : 0)
    set(this.cfTopIn.gain, crossfeed ? 0.5 * a : 0)
    set(this.cfXL.last.gain, crossfeed ? 0.36 : 0)
    set(this.cfXR.last.gain, crossfeed ? 0.36 : 0)

    set(this.wdPos.gain, wide ? 0.42 * a : 0)
    set(this.wdNeg.gain, wide ? 0.42 * a : 0)
    set(this.wdTopIn.gain, wide ? 0.4 * a : 0)

    const discrete = m === 'discrete' && this._mcReady
    if (this._mcReady && this.mcGains) {
      set(this.mcGains.mid.gain, discrete ? 0.4 * a : 0)
      set(this.mcGains.lfe.gain, discrete ? 0.35 * a : 0)
      set(this.mcGains.rear.gain, discrete ? 0.5 * a : 0)
      if (this.mcGains.top) set(this.mcGains.top.gain, discrete ? 0.35 * a : 0)
    }
    if (discrete && !this._mcConnected) {
      try { this.analyser.disconnect(this.ctx.destination) } catch { /* not yet linked */ }
      this.analyser.connect(this._mcIn)
      this._mcIn.connect(this._mcMerger, 0, 0)
      this._mcIn.connect(this._mcMerger, 1, 1)
      this._mcMerger.connect(this.ctx.destination)
      this._mcConnected = true
    } else if (!discrete && this._mcConnected) {
      try { this.analyser.disconnect(this._mcIn) } catch { }
      try { this._mcMerger.disconnect(this.ctx.destination) } catch { }
      this._mcConnected = false
      try { this.analyser.connect(this.ctx.destination) } catch { /* already linked */ }
    }
  }

  setSpatialMode(mode) {
    if (!['off', 'binaural', 'crossfeed', 'wide', 'discrete'].includes(mode)) return
    if (mode === 'discrete' && this.ctx && !this._mcReady) mode = 'off' // device is 2.0 — honest refusal
    this.spatialMode = mode
    this._applySpatial()
  }

  setSpatialAmount(v) {
    this.spatialAmount = Math.min(1, Math.max(0, Number(v) || 0))
    this._applySpatial()
  }

  getSpatialInfo() {
    return {
      mode: this.spatialMode,
      amount: this.spatialAmount,
      maxChannels: this.ctx ? this.ctx.destination.maxChannelCount || 2 : 2,
      discreteAvailable: this.ctx ? !!this._mcReady : false,
    }
  }

  _buildDeck(i) {
    const el = new Audio()
    el.crossOrigin = 'anonymous'
    el.preload = 'auto'
    el.volume = 1 // deck GAIN controls DSP level; element volume only used by DIRECT ramps
    const gain = this.ctx.createGain()
    gain.gain.value = 0
    const deck = { el, gain, srcNode: null, direct: false }
    el.addEventListener('error', () => {
      if (el.src && i === this.active && this.transport !== 'buffer') {
        this.playing = false
        this.onMediaError && this.onMediaError(el.error?.code)
      }
    })
    el.addEventListener('ended', () => {
      if (i === this.active && this.transport !== 'buffer' && !this._autoFired) {
        this.onEnded && this.onEnded()
      }
    })
    this.decks[i] = deck
  }

  _attachDeck(deck) {
    if (deck.srcNode) return
    deck.srcNode = this.ctx.createMediaElementSource(deck.el)
    deck.srcNode.connect(deck.gain)
    deck.gain.connect(this.mixIn)
  }

  /* ============================ transports ============================ */

  async _canUseDsp(url) {
    if (!url) return false
    if (this._corsCache.has(url)) return this._corsCache.get(url)
    let okValue = false
    try {
      const ctrl = new AbortController()
      const t = setTimeout(() => ctrl.abort(), 4000)
      const res = await fetch(url, { method: 'HEAD', mode: 'cors', signal: ctrl.signal })
      clearTimeout(t)
      okValue = !!res && (res.ok || res.type === 'cors' || res.type === 'basic')
    } catch { okValue = false }
    this._corsCache.set(url, okValue)
    return okValue
  }

  _setTransport(t) {
    if (this.transport !== t) {
      this.transport = t
      this.onTransport && this.onTransport(t)
    }
  }

  _resetTrackFlags() {
    this._nearFired = false
    this._autoFired = false
    this._primed = null
    this._norm.reset()
    if (this.normalizeOn) this._rampGain(this.normGain.gain, 1, 0.2)
  }

  _fadeDeck(deck, to, dur = FADE) {
    const now = this.ctx.currentTime
    if (deck.direct) {
      // direct transport: ramp element volume (deck fader × user volume)
      deck._fadeFrom = deck._fader ?? 0
      deck._fadeTo = to
      deck._fadeStart = now
      deck._fadeDur = dur
    } else {
      const curve = to > 0.5 ? fadeInCurve : fadeOutCurve
      deck.gain.gain.cancelScheduledValues(now)
      deck.gain.gain.setValueCurveAtTime(curve, now, dur)
    }
    deck._fader = to
  }

  _directVolumeTick() {
    // apply smooth element-volume ramps for direct decks
    const now = this.ctx.currentTime
    for (const deck of this.decks) {
      if (!deck?.direct || deck._fadeStart == null) continue
      const k = Math.min(1, (now - deck._fadeStart) / deck._fadeDur)
      const eased = deck._fadeFrom + (deck._fadeTo - deck._fadeFrom) * k
      deck.el.volume = Math.min(1, Math.max(0, eased * this.volume))
      if (k >= 1) deck._fadeStart = null
    }
  }

  /** Main stream entry. Starts on the inactive deck when something is playing (= gapless crossfade). */
  async playStream(url, { fade = FADE, forceDirect = false } = {}) {
    this.ensure()
    this._stopBuffer()
    const useDsp = forceDirect ? false : await this._canUseDsp(url)
    this._setTransport(useDsp ? 'dsp' : 'direct')

    const wasPlaying = this.playing
    const idx = wasPlaying ? 1 - this.active : this.active
    const nextDeck = this.decks[idx]
    const prevDeck = this.decks[this.active]

    nextDeck.direct = !useDsp
    if (useDsp) {
      this._attachDeck(nextDeck)
      nextDeck.el.crossOrigin = 'anonymous'
    } else {
      // no-cors playback: the CORS attribute must be ABSENT or the media
      // element itself refuses to load the resource (this was "click → silence")
      nextDeck.el.removeAttribute('crossorigin')
    }
    nextDeck.el.preload = 'auto'
    nextDeck.el.src = url
    nextDeck.el.currentTime = 0
    this._resetTrackFlags()
    this.active = idx
    await nextDeck.el.play()
    this.playing = true

    this._fadeDeck(nextDeck, 1, wasPlaying ? fade : 0.6)
    if (wasPlaying) {
      const old = prevDeck
      this._fadeDeck(old, 0, fade)
      setTimeout(() => { try { old.el.pause(); old.el.removeAttribute('src'); old.el.load() } catch {} }, fade * 1000 + 250)
    }
  }

  /** Prime the next stream URL into the inactive deck (adaptive prefetch). */
  async prime(url) {
    if (!url || this._primed?.url === url) return
    const deck = this.decks[1 - this.active]
    const useDsp = this.transport !== 'direct' && (await this._canUseDsp(url))
    deck.direct = !useDsp
    if (useDsp) {
      this._attachDeck(deck)
      deck.el.crossOrigin = 'anonymous'
    } else {
      deck.el.removeAttribute('crossorigin')
    }
    deck.el.preload = 'auto'
    deck.el.src = url
    this._primed = { url, deck: 1 - this.active }
  }

  /** Swap to the primed deck with a sample-accurate crossfade. */
  async startPrimed() {
    if (!this._primed) return false
    const nextIdx = this._primed.deck
    const nextDeck = this.decks[nextIdx]
    const prevDeck = this.decks[this.active]
    try { nextDeck.el.currentTime = 0 } catch {}
    await nextDeck.el.play()
    this.active = nextIdx
    this.playing = true
    this._fadeDeck(nextDeck, 1, FADE)
    const old = prevDeck
    this._fadeDeck(old, 0, FADE)
    setTimeout(() => { try { old.el.pause() } catch {} }, FADE * 1000 + 250)
    this._nearFired = false
    this._autoFired = false
    this._primed = null
    this._norm.reset()
    return true
  }

  /* ---------------- local files: true lossless buffer playback ---------------- */

  async playFile(file) {
    this.ensure()
    this._stopDeckEls()
    this._setTransport('buffer')
    this._resetTrackFlags()
    const arrayBuf = await file.arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(arrayBuf)

    if (!this.bufGain) {
      this.bufGain = this.ctx.createGain()
      this.bufGain.gain.value = 1
      this.bufGain.connect(this.mixIn)
    }
    this.buf = {
      buffer,
      source: null,
      offsetAtStart: 0,
      ctxAtStart: 0,
      state: 'stopped',
      name: file.name,
    }
    this._startBufferAt(0)
    this.playing = true

    // Real full-file ReplayGain, async — never blocks playback.
    if (this.normalizeOn) {
      computeReplayGainDb(buffer).then((db) => {
        if (this.buf?.buffer === buffer) {
          this._normDb = db
          this._rampGain(this.normGain.gain, Math.pow(10, db / 20), 1.2)
        }
      })
    }
  }

  _startBufferAt(offset) {
    const ctx = this.ctx
    const b = this.buf
    if (!b?.buffer) return
    try { b.source?.stop() } catch {}
    const src = ctx.createBufferSource()
    src.buffer = b.buffer
    src.connect(this.bufGain)
    src.onended = () => {
      if (this.buf === b && b.state === 'playing' && this.getPosition().t >= (b.buffer.duration - 0.08)) {
        this.playing = false
        this.onEnded && this.onEnded()
      }
    }
    src.start(0, Math.max(0, offset))
    b.source = src
    b.offsetAtStart = offset
    b.ctxAtStart = ctx.currentTime
    b.state = 'playing'
  }

  _stopBuffer() {
    if (this.buf?.source) {
      try { this.buf.source.stop() } catch {}
    }
    this.buf = null
  }

  _stopDeckEls() {
    for (const d of this.decks) {
      if (!d) continue
      try { d.el.pause(); d.el.removeAttribute('src'); d.el.load() } catch {}
      this._fadeDeck(d, 0, 0.2)
    }
  }

  /* ============================ transport API ============================ */

  async play() {
    this.ensure()
    if (this.transport === 'buffer' && this.buf?.buffer) {
      this._startBufferAt(this.buf.offsetAtStart)
      this.playing = true
      return
    }
    const d = this.decks[this.active]
    if (d?.el.src) { await d.el.play(); this.playing = true }
  }

  pause() {
    if (this.transport === 'buffer' && this.buf?.state === 'playing') {
      const t = this.getPosition().t
      this.buf.offsetAtStart = t
      this.buf.state = 'paused'
      try { this.buf.source?.stop() } catch {}
      this.playing = false
      return
    }
    const d = this.decks[this.active]
    if (d) { d.el.pause(); this.playing = false }
  }

  getPosition() {
    if (this.transport === 'buffer' && this.buf?.buffer) {
      const b = this.buf
      const t = b.state === 'playing'
        ? Math.min(b.buffer.duration, b.offsetAtStart + (this.ctx.currentTime - b.ctxAtStart))
        : b.offsetAtStart
      return { t, d: b.buffer.duration }
    }
    const el = this.el
    if (!el) return { t: 0, d: 0 }
    return { t: el.currentTime || 0, d: Number.isFinite(el.duration) ? el.duration : 0 }
  }

  seek(t) {
    if (!Number.isFinite(t)) return
    if (this.transport === 'buffer' && this.buf?.buffer) {
      const clamped = Math.min(Math.max(0, t), this.buf.buffer.duration - 0.05)
      if (this.buf.state === 'playing') this._startBufferAt(clamped)
      else this.buf.offsetAtStart = clamped
      return
    }
    const el = this.el
    if (el) { try { el.currentTime = t } catch {} }
  }

  setVolume(v) {
    this.volume = Math.min(1, Math.max(0, v))
    if (this.ctx) this._rampGain(this.master.gain, this.volume, 0.1)
    // direct transports get their element volumes scaled on next tick
    if (this.transport === 'direct') {
      for (const d of this.decks) {
        if (d?.direct) d.el.volume = Math.min(1, Math.max(0, (d._fader ?? 0) * this.volume))
      }
    }
  }

  /* ========================== tone & loudness ========================== */

  setBand(i, db) {
    if (!this.bands?.[i]) return
    this._bandValues[i] = db
    this._rampGain(this.bands[i].gain, db, 0.08)
  }
  getBandValues() { return [...this._bandValues] }

  setEnhance(on) {
    this.ensure()
    this.enhanceOn = on
    const p = on ? ENHANCE : ENHANCE_OFF
    this._rampGain(this.excGain.gain, p.exciter)
    this._rampGain(this.revGain.gain, p.reverb)
    this._rampGain(this._sideTap.gain, p.width * 0.5)
    this.drive.curve = p.drive > 0.001 ? makeDistortionCurve(p.drive) : makeIdentityCurve()
  }

  setNormalize(on) {
    this.normalizeOn = on
    if (!this.ctx) return
    if (!on) this._rampGain(this.normGain.gain, 1, 0.6)
    else this._norm.reset()
  }

  /* RESTORE engine controls — safe to call before the context exists
   * (they just record intent; _buildChain reads these fields at build time). */
  setRestore(on) {
    this.restoreOn = !!on
    if (!this.ctx) return
    this._rampGain(this.rgGain.gain, this.restoreOn ? this.restAir * RESTORE_MAX.air : 0)
    this._rampGain(this.sbGain.gain, this.restoreOn ? this.restSub * RESTORE_MAX.sub : 0)
  }
  setRestoreAir(v) {
    this.restAir = Math.min(1, Math.max(0, Number(v) || 0))
    if (this.ctx && this.restoreOn) this._rampGain(this.rgGain.gain, this.restAir * RESTORE_MAX.air, 0.15)
  }
  setRestoreSub(v) {
    this.restSub = Math.min(1, Math.max(0, Number(v) || 0))
    if (this.ctx && this.restoreOn) this._rampGain(this.sbGain.gain, this.restSub * RESTORE_MAX.sub, 0.15)
  }
  setRestoreMix(air, sub) {
    this.setRestoreAir(air)
    this.setRestoreSub(sub)
  }

  getNormDb() { return this._normDb }

  _rampGain(param, v, t = RAMP) {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(v, now + t)
  }

  /* ============================ frame loop ============================ */

  _loop() {
    const tick = () => {
      this._raf = requestAnimationFrame(tick)
      if (!this.ctx) return

      // direct-transport volume easing
      if (this.transport === 'direct') this._directVolumeTick()

      const { t, d } = this.getPosition()
      this.onProgress && this.onProgress(t, d)

      // prefetch trigger
      if (!this._nearFired && d > 20 && t > 0 && d - t <= NEAR_END) {
        this._nearFired = true
        this.onNearEnd && this.onNearEnd()
      }
      // sample-timed auto advance into the primed deck (true gapless handoff)
      if (!this._autoFired && this._primed && d > 0 && d - t <= FADE) {
        this._autoFired = true
        this.onAutoAdvance && this.onAutoAdvance()
      }

      // rolling loudness for streams
      if (this.normalizeOn && this.transport !== 'buffer' && this.playing && this.analyser) {
        const now = performance.now()
        if (now - this._lastNormPush > 500 && t > 2) {
          this._lastNormPush = now
          this.analyser.getByteTimeDomainData(this._byteTime)
          let sq = 0, n = 0
          for (let i = 0; i < this._byteTime.length; i += 4) {
            const v = (this._byteTime[i] - 128) / 128
            sq += v * v; n++
          }
          const db = this._norm.push(Math.sqrt(sq / Math.max(1, n)))
          if (this._norm.warmed) this._rampGain(this.normGain.gain, Math.pow(10, db / 20), 0.8)
        }
      }
    }
    tick()
  }

  /** Visualizer feed. In DIRECT mode (CORS-blocked) produces a gentle ambient drift. */
  getLevels() {
    if (!this.analyser || this.transport === 'direct') {
      const t = performance.now() * 0.001
      const L = this._level
      L.bass = 0.12 + 0.06 * Math.sin(t * 0.9) + (this.playing ? 0.05 * Math.sin(t * 3.1) : 0)
      L.mid = 0.10 + 0.04 * Math.sin(t * 0.6 + 1)
      L.treble = 0.08 + 0.03 * Math.sin(t * 1.7 + 2)
      L.rms = 0.1 + 0.04 * Math.sin(t * 1.1)
      return L
    }
    const a = this.analyser
    a.getByteFrequencyData(this._byteFreq)
    a.getByteTimeDomainData(this._byteTime)
    const hz = this.ctx.sampleRate / 2 / a.frequencyBinCount
    const band = (lo, hi) => {
      const s = Math.max(1, Math.floor(lo / hz))
      const e = Math.min(a.frequencyBinCount - 1, Math.ceil(hi / hz))
      let sum = 0, cnt = 0
      for (let i = s; i <= e; i++) { sum += this._byteFreq[i]; cnt++ }
      return cnt ? sum / cnt / 255 : 0
    }
    let sq = 0, n = 0
    for (let i = 0; i < this._byteTime.length; i += 4) {
      const v = (this._byteTime[i] - 128) / 128
      sq += v * v; n++
    }
    const L = this._level, k = 0.3
    L.bass += (band(24, 160) - L.bass) * k
    L.mid += (band(160, 2200) - L.mid) * k
    L.treble += (band(4200, 13000) - L.treble) * k
    L.rms += (Math.sqrt(sq / Math.max(1, n)) - L.rms) * k
    return L
  }

  dispose() { cancelAnimationFrame(this._raf) }
}
