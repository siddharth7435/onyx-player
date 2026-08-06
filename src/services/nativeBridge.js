/**
 * nativeBridge — Android build transport.
 *
 * The APK ships the NewPipe Extractor engine as a local Capacitor plugin:
 * the phone itself resolves streams directly, exactly like the desktop app's
 * yt-dlp. No public relay instances, no rate-limit waves, no mirrors.
 *
 * Search metadata still uses the web bridge (those endpoints are far less
 * contested). If the native extractor errors in any way, resolve() silently
 * falls back to the full web ladder — worst case equals today, best case is
 * direct on-device playback.
 */
import { Capacitor } from '@capacitor/core'
import { webBridge } from './webBridge.js'
import { OnyxYtExtractor } from 'capacitor-onyx-ytextractor'

let probe = null // null = unknown, true/false = decided

async function nativePlugin() {
  if (probe === false) return null
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('OnyxYtExtractor')) {
    probe = false
    return null
  }
  if (probe === null) {
    try {
      await OnyxYtExtractor.ping()
      probe = true
      console.info('[ONYX native] on-device extractor active — no relay servers needed')
    } catch {
      probe = false
    }
  }
  return probe ? OnyxYtExtractor : null
}

export const nativeBridge = {
  async search(args) {
    return webBridge.search(args)
  },

  async resolve(id, quality = 'best') {
    const plugin = await nativePlugin()
    if (plugin) {
      try {
        const res = await plugin.resolve({ id })
        const streams = (res?.streams || []).filter((s) => s?.url)
        if (streams.length) {
          const pick = quality === 'eco' ? streams[streams.length - 1] : streams[0]
          return {
            ok: true,
            url: pick.url,
            codec: pick.codec || 'audio/webm',
            abr: pick.abr || 0,
            duration: typeof res.duration === 'number' ? res.duration : null,
            title: res.title || null,
            candidates: streams.map((s) => ({ url: s.url, codec: s.codec || 'audio/webm', abr: s.abr || 0 })),
          }
        }
      } catch (e) {
        console.warn('[ONYX native] extractor hiccup, using web ladder:', e?.message || e)
      }
    }
    // Graceful degradation: never worse than the web build.
    return webBridge.resolve(id, quality)
  },

  async meta() {
    return { ok: true, version: 'android-on-device', platform: Capacitor.getPlatform?.() || 'android' }
  },
}

export const isNative = () => typeof window !== 'undefined' && Capacitor.isNativePlatform()
