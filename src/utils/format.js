export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function truncate(str, n = 52) {
  if (!str) return ''
  return str.length > n ? str.slice(0, n - 1) + '…' : str
}

export function fmtAbr(abr) {
  if (!abr) return 'HQ'
  return `${Math.round(abr)}K`
}
