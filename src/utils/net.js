/** Network-aware quality hint: 'best' on healthy links, 'eco' on tight ones. */
export function netQuality() {
  try {
    const c = navigator.connection
    if (!c) return 'best'
    if (c.saveData) return 'eco'
    if (['slow-2g', '2g', '3g'].includes(c.effectiveType)) return 'eco'
    if (typeof c.downlink === 'number' && c.downlink < 1.5) return 'eco'
    return 'best'
  } catch {
    return 'best'
  }
}
