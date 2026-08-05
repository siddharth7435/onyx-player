import { useMemo, useRef, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { engine } from '../audio/engineSingleton'
import { orbVertex, orbFragment } from './shaders'

/**
 * The beating heart of the visualizer: a simplex-displaced icosphere whose
 * deformation + color are driven by the engine's low-end energy every frame.
 */
export function AudioOrb({ colorA = '#00e5ff', colorB = '#ff2ed7', detail = 48 }) {
  const mesh = useRef()
  const mat = useRef()

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uTreble: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    }),
    [],
  )

  const targetA = useRef(new THREE.Color(colorA))
  const targetB = useRef(new THREE.Color(colorB))
  useEffect(() => {
    targetA.current.set(colorA)
    targetB.current.set(colorB)
  }, [colorA, colorB])

  useFrame((state, delta) => {
    const u = uniforms
    const l = engine.getLevels()
    u.uTime.value += delta
    u.uBass.value += (l.bass - u.uBass.value) * 0.25
    u.uMid.value += (l.mid - u.uMid.value) * 0.25
    u.uTreble.value += (l.treble - u.uTreble.value) * 0.25
    u.uColorA.value.lerp(targetA.current, 0.05)
    u.uColorB.value.lerp(targetB.current, 0.05)
    if (mesh.current) {
      mesh.current.rotation.y += delta * (0.12 + u.uBass.value * 0.5)
      mesh.current.rotation.x = Math.sin(u.uTime.value * 0.25) * 0.18
      const s = 1 + u.uBass.value * 0.18
      mesh.current.scale.setScalar(s)
    }
  })

  return (
    <mesh ref={mesh}>
      <icosahedronGeometry args={[1.35, detail]} />
      <shaderMaterial
        ref={mat}
        vertexShader={orbVertex}
        fragmentShader={orbFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  )
}
