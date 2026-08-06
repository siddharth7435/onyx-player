/**
 * Unified backend bridge:
 *   Electron  → window.onyx (local yt-dlp on the user's PC)
 *   Android   → nativeBridge (NewPipe Extractor engine on the phone,
 *               with automatic web-ladder fallback)
 *   Browser   → webBridge (public instances + mirror ladder)
 * Every consumer imports this — never window.onyx directly.
 */
import { webBridge } from './webBridge'
import { nativeBridge, isNative } from './nativeBridge'

export function bridge() {
  if (typeof window !== 'undefined' && window.onyx) return window.onyx
  if (isNative()) return nativeBridge
  return webBridge
}

export function isDesktop() {
  return typeof window !== 'undefined' && !!window.onyx
}
