/**
 * benchmark.js — zero-dependency hardware probe.
 *
 * Samples CPU cores, GPU (via WEBGL_debug_renderer_info), device memory,
 * battery, reduced-motion preference, and MEASURED frame rate over ~1.5 s,
 * then fuses them into a quality tier: 'high' | 'mid' | 'low'.
 */

export const TIERS = {
  high: {
    label: 'Ultra',
    particles: 700,
    orbDetail: 48,
    dpr: [1, 2],
    bloom: true,
    anisotropy: 4,
  },
  mid: {
    label: 'Balanced',
    particles: 260,
    orbDetail: 24,
    dpr: [1, 1.5],
    bloom: true,
    anisotropy: 2,
  },
  low: {
    label: 'Saver',
    particles: 80,
    orbDetail: 10,
    dpr: [0.7, 1],
    bloom: false,
    anisotropy: 1,
  },
  off: {
    label: 'Off',
    particles: 0,
    orbDetail: 0,
    dpr: [0.7, 0.75],
    bloom: false,
    anisotropy: 1,
  },
}

function probeGpu() {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
    if (!gl) return { renderer: 'unavailable', tier: 'low' }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
    const s = String(renderer).toLowerCase()
    let tier = 'mid'
    if (/(rtx|gtx 16|radeon rx (6|7)|apple m[2-9]|apple gpu|adreno 7|adreno 8|mali-g7[2-9]|mali-g710|arc)/.test(s)) tier = 'high'
    else if (/(intel (uhd|hd)|iris|adreno [1-5]|mali-g[1-6]|swiftshader|llvmpipe|software)/.test(s)) tier = 'low'
    if (/(gtx 10|rx 5|apple m1|adreno 6)/.test(s)) tier = 'mid'
    if (/swiftshader|llvmpipe|software/.test(s)) tier = 'low'
    return { renderer, tier }
  } catch {
    return { renderer: 'error', tier: 'low' }
  }
}

async function measureFps(frames = 90) {
  return new Promise((resolve) => {
    let count = 0
    let start = 0
    let jank = 0
    let last = 0
    const step = (ts) => {
      if (!start) { start = ts; last = ts }
      const dt = ts - last
      last = ts
      if (dt > 33) jank++ // dropped below 30 fps momentarily
      count++
      if (count < frames) requestAnimationFrame(step)
      else {
        const avg = 1000 / ((ts - start) / count)
        resolve({ fps: Math.round(avg), jank })
      }
    }
    requestAnimationFrame(step)
  })
}

export async function runBenchmark() {
  const cores = navigator.hardwareConcurrency || 4
  const memGB = navigator.deviceMemory || null
  const gpu = probeGpu()
  const { fps, jank } = await measureFps()

  // weighted vote
  let votes = { high: 0, mid: 0, low: 0 }
  votes[gpu.tier] += 2
  votes[cores >= 8 ? 'high' : cores >= 4 ? 'mid' : 'low'] += 2
  votes[fps >= 55 ? 'high' : fps >= 40 ? 'mid' : 'low'] += 3 // measured reality wins
  if (jank > frames0(0.25)) votes.low += 1
  function frames0(p) { return Math.round(90 * p) }

  let tier = votes.high >= 3 ? 'high' : votes.low >= 3 ? 'low' : 'mid'
  // never exceed what the screen is actually doing
  if (fps < 38 && tier === 'high') tier = 'mid'
  if (fps < 28) tier = 'low'

  let battery = null
  try {
    battery = await navigator.getBattery?.()
    if (battery && !battery.charging && battery.level <= 0.2) tier = tier === 'high' ? 'mid' : 'low'
  } catch {}

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) tier = 'off'

  const result = { cores, memGB, gpuRenderer: gpu.renderer, gpuTier: gpu.tier, fps, jank, tier }
  console.info('[ONYX benchmark]', result)
  return result
}
