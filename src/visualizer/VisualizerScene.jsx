import { Canvas } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import { AudioOrb } from './AudioOrb'
import { VinylRing } from './VinylRing'
import { Particles } from './Particles'
import { rgbHex, hueShift } from '../utils/color'

/**
 * Full-screen 3D stage — ONE fixed configuration chosen once at load from a
 * light hardware heuristic (cores + device memory). No tier store, no FPS
 * watchdog, no remount key: the scene never changes under your feet, which is
 * what makes it glitch-free. (The old quality-switcher remounted the whole
 * WebGL graph mid-playback — that was the visual "bug" factory.)
 */
const CFG = (() => {
  let cores = 4, mem = 4
  try {
    cores = navigator.hardwareConcurrency || 4
    mem = navigator.deviceMemory || 4
  } catch { /* sandboxed envs */ }
  const strong = cores >= 8 && mem >= 6
  const weak = cores <= 4 || mem <= 3.5
  return {
    particles: strong ? 520 : weak ? 140 : 320,
    orbDetail: strong ? 40 : weak ? 14 : 24,
    dpr: strong ? [1, 2] : [1, 1.5],
    bloom: !weak,
    ring: !weak,
    antialias: !weak,
  }
})()

export function VisualizerScene({ accent = [0, 229, 255] }) {
  const colorA = rgbHex(accent)
  const colorB = rgbHex(hueShift(accent, 140))

  return (
    <Canvas
      camera={{ position: [0, 0, 4.9], fov: 46 }}
      dpr={CFG.dpr}
      gl={{ antialias: CFG.antialias, alpha: false, powerPreference: 'high-performance' }}
      className="!absolute inset-0"
    >
      <color attach="background" args={['#05050a']} />
      <fog attach="fog" args={['#05050a', 6.5, 14]} />
      <ambientLight intensity={0.3} />
      <pointLight position={[4, 3, 4]} intensity={26} color={colorA} />
      <pointLight position={[-4, -2, 3]} intensity={18} color={colorB} />
      <AudioOrb colorA={colorA} colorB={colorB} detail={CFG.orbDetail} />
      {CFG.ring && <VinylRing color={colorB} />}
      {CFG.particles > 0 && <Particles color={colorA} count={CFG.particles} />}
      {CFG.bloom && (
        <EffectComposer>
          <Bloom intensity={1.1} luminanceThreshold={0.12} luminanceSmoothing={0.75} mipmapBlur />
          <Vignette eskil={false} offset={0.24} darkness={0.82} />
        </EffectComposer>
      )}
    </Canvas>
  )
}
