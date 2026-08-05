import { useEffect, useMemo, useRef, useState } from 'react'

/**
 * Minimal fixed-row-height virtualizer.
 *
 * Only the rows inside (and just outside) the viewport are mounted — a
 * 5,000-track result set costs exactly ~20 DOM nodes. Requires uniform
 * rowHeight, which our track rows already have.
 */
export function VirtualList({
  items,
  rowHeight,
  overscan = 6,
  renderRow,
  onEndReached,
  endThreshold = 4,
  footer = null,
  className = '',
}) {
  const scrollRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewH, setViewH] = useState(600)
  const endFired = useRef(false)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewH(el.clientHeight))
    ro.observe(el)
    setViewH(el.clientHeight)
    return () => ro.disconnect()
  }, [])

  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const end = Math.min(items.length, Math.ceil((scrollTop + viewH) / rowHeight) + overscan)

  // re-arm the end trigger when a fresh page lands
  useEffect(() => { endFired.current = false }, [items.length])
  useEffect(() => {
    if (!onEndReached || endFired.current) return
    if (items.length > 0 && end >= items.length - endThreshold) {
      endFired.current = true
      onEndReached()
    }
  }, [end, items.length, onEndReached, endThreshold])

  const slice = useMemo(() => items.slice(start, end), [items, start, end])

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className={`min-h-0 flex-1 overflow-y-auto pr-1 ${className}`}
    >
      <div style={{ height: items.length * rowHeight, position: 'relative' }}>
        {slice.map((item, i) => (
          <div
            key={item.id ?? start + i}
            style={{
              position: 'absolute',
              top: (start + i) * rowHeight,
              left: 0,
              right: 0,
              height: rowHeight,
            }}
          >
            {renderRow(item, start + i)}
          </div>
        ))}
      </div>
      {footer}
    </div>
  )
}
