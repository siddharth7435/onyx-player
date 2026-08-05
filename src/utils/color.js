/** Dominant-color extraction + hue helpers for the reactive backdrop/scene. */

const FALLBACK = [0, 229, 255]

export function dominantColor(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(FALLBACK)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = c.height = 8
        const x = c.getContext('2d', { willReadFrequently: true })
        x.drawImage(img, 0, 0, 8, 8)
        const d = x.getImageData(0, 0, 8, 8).data
        let r = 0, g = 0, b = 0
        const n = d.length / 4
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2] }
        resolve(boostSaturation([r / n, g / n, b / n]))
      } catch {
        resolve(FALLBACK)
      }
    }
    img.onerror = () => resolve(FALLBACK)
    img.src = src
  })
}

function boostSaturation([r, g, b], k = 1.6) {
  const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2
  return [r, g, b].map((v) => Math.round(Math.min(255, Math.max(10, l + (v - l) * k))))
}

export function rgbCss([r, g, b], a = 1) {
  return `rgba(${r},${g},${b},${a})`
}

export function rgbHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
}

/** Rotate an [r,g,b] triple's hue by `deg` — used to derive the orb's second color. */
export function hueShift([r, g, b], deg = 140) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0
  const d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6)
    else if (max === g) h = 60 * ((b - r) / d + 2)
    else h = 60 * ((r - g) / d + 4)
  }
  h = (((h + deg) % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let rr = 0, gg = 0, bb = 0
  if (h < 60) [rr, gg, bb] = [c, x, 0]
  else if (h < 120) [rr, gg, bb] = [x, c, 0]
  else if (h < 180) [rr, gg, bb] = [0, c, x]
  else if (h < 240) [rr, gg, bb] = [0, x, c]
  else if (h < 300) [rr, gg, bb] = [x, 0, c]
  else [rr, gg, bb] = [c, 0, x]
  return [Math.round((rr + m) * 255), Math.round((gg + m) * 255), Math.round((bb + m) * 255)]
}
