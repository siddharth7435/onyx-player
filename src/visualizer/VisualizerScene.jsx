import { useEffect, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import { AudioOrb } from './AudioOrb'
import { VinylRing } from './VinylRing'
import { Particles } from './Particles'
import { rgbHex, hueShift } from '../utils/color'
import { useQuality } from '../store/useQualityStore'

/**
 * Full-screen 3D stage with ADAPTIVE CLARITY:
 * particle counts, orb tessellation, pixel ratio and bloom all follow the
 * hardware benchmark tier — and a live FPS watchdog steps the tier DOWN if
 * the device starts dropping frames in the real world.
 */
export function VisualizerScene({ accent = [0, 229, 255] }) {
  const { tier } = useQuality()
  const cfg = useQuality((s) => s.cfg())
  useEffect(() => { useQuality.getState().init() }, [])

  if (tier === 'off') {
    return (
      <div className="absolute inset-0">
        <div
          className="absolute inset-0 opacity-70"
          style={{ background: `radial-gradient(70% 60% at 50% 45%, ${rgbHex(accent)}22, transparent 70%)` }}
        />
      </div>
    )
  }

  const colorA = rgbHex(accent)
  const colorB = rgbHex(hueShift(accent, 140))

  return (
    <Canvas
      key={tier} // remount scene on tier switch so counts/detail re-alloc cleanly
      camera={{ position: [0, 0, 4.9], fov: 46 }}
      dpr={cfg.dpr}
      gl={{ antialias: tier !== 'low', alpha: false, powerPreference: 'high-performance' }}
      className="!absolute inset-0"
    >
      <color attach="background" args={['#05050a']} />
      <fog attach="fog" args={['#05050a', 6.5, 14]} />
      <ambientLight intensity={0.3} />
      <pointLight position={[4, 3, 4]} intensity={26} color={colorA} />
      <pointLight position={[-4, -2, 3]} intensity={18} color={colorB} />
      <AudioOrb colorA={colorA} colorB={colorB} detail={cfg.orbDetail} />
      {cfg.particles > 40 && <VinylRing color={colorB} />}
      {cfg.particles > 0 && <Particles color={colorA} count={cfg.particles} />}
      {cfg.bloom && (
        <EffectComposer>
          <Bloom intensity={1.1} luminanceThreshold={0.12} luminanceSmoothing={0.75} mipmapBlur />
          <Vignette eskil={false} offset={0.24} darkness={0.82} />
        </EffectComposer>
      )}
      <FpsWatchdog />
    </Canvas>
  )
}

/** Sustained <42 fps for ~4 s → drop one clarity tier. */
function FpsWatchdog() {
  const bad = useRef(0)
  const frames = useRef(0)
  const elapsed = useRef(0)
  useFrame((_, delta) => {
    frames.current++
    elapsed.current += delta
    if (elapsed.current >= 1) {
      const fps = frames.current / elapsed.current
      frames.current = 0
      elapsed.current = 0
      if (fps < 42) { bad.current++; if (bad.current >= 4) { bad.current = 0; useQuality.getState().stepDown() } }
      else bad.current = 0
    }
  })
  return null
}
