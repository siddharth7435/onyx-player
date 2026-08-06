/**
 * normalize.js — loudness leveling ("ReplayGain-style").
 *
 *  - Local files (FLAC/WAV/ALAC/MP3): the whole file is decoded for gapless
 *    buffer playback anyway, so we compute a proper K-weighted-ish integrated
 *    loudness and a fixed gain toward −14 LUFS.
 *  - Streams: a rolling RMS measurement adapts the gain smoothly over the
 *    first ~20 s, then keeps nudging. No pumping: max 10 dB, slow ramps.
 */

export const TARGET_LUFS = -14

/**
 * Full-file gain analysis on an AudioBuffer decibels relative to TARGET_LUFS.
 * Approximates BS.1770 K-weighting with a 60 Hz HPF + 1.5 kHz high-shelf.
 */
export async function computeReplayGainDb(buffer) {
  try {
    const sr = buffer.sampleRate
    const offline = new OfflineAudioContext(buffer.numberOfChannels, buffer.length, sr)
    const src = offline.createBufferSource()
    src.buffer = buffer
    const hpf = offline.createBiquadFilter()
    hpf.type = 'highpass'; hpf.frequency.value = 60; hpf.Q.value = 0.7
    const shelf = offline.createBiquadFilter()
    shelf.type = 'highshelf'; shelf.frequency.value = 1500; shelf.gain.value = 4
    src.connect(hpf); hpf.connect(shelf); shelf.connect(offline.destination)
    src.start()
    const rendered = await offline.startRendering()

    let ms = 0
    const chans = rendered.numberOfChannels
    const stride = Math.max(1, Math.floor(rendered.length / 200000)) // cap CPU on long files
    for (let ch = 0; ch < chans; ch++) {
      const d = rendered.getChannelData(ch)
      let sum = 0, n = 0
      for (let i = 0; i < d.length; i += stride) { sum += d[i] * d[i]; n++ }
      ms += sum / Math.max(1, n)
    }
    ms /= chans
    const lufs = -0.691 + 10 * Math.log10(ms + 1e-12)
    return clamp(TARGET_LUFS - lufs, -12, 12)
  } catch {
    return 0
  }
}

/** Rolling loudness tracker for streams. */
export class RollingLoudness {
  constructor(targetRms = 0.1) {
    this.targetRms = targetRms // conservative: boosting less = less comp/ceiling interaction
    this.reset()
  }
  reset() {
    this.sum = 0
    this.n = 0
    this.warmed = false
    this.db = 0
  }
  /** Feed an RMS sample (0..1). Returns the current gain suggestion in dB. */
  push(rms) {
    if (rms > 0.002) { this.sum += rms; this.n++ }
    if (!this.warmed && this.n >= 24) this.warmed = true // ~12 s of music
    if (this.warmed) {
      // boost cap +6 dB (never inflate quiet songs into the compressor),
      // slow 0.14 convergence so the level ride is inaudible
      const avg = this.sum / this.n
      const goal = clamp(20 * Math.log10(this.targetRms / Math.max(avg, 1e-4)), -10, 6)
      this.db += (goal - this.db) * 0.14
    }
    return this.db
  }
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)) }
