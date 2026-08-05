/**
 * Unified backend bridge: Electron's preload (window.onyx) when available,
 * otherwise the browser Piped fallback. Every consumer imports this — never
 * window.onyx directly.
 */
import { webBridge } from './webBridge'

export function bridge() {
  return typeof window !== 'undefined' && window.onyx ? window.onyx : webBridge
}

export function isDesktop() {
  return typeof window !== 'undefined' && !!window.onyx
}
