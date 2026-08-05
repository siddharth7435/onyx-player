import { AudioEngine } from './AudioEngine'

/** Single shared engine instance for the whole app. */
export const engine = new AudioEngine()

// Handy for debugging from the devtools console.
if (typeof window !== 'undefined') window.__onyxEngine = engine
