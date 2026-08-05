import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { engine } from '../audio/engineSingleton'

/** Ambient dust shell drifting around the scene; thickens with the beat. */
export function Particles({ color = '#00e5ff', count = 700 }) {
  const points = useRef()
  const mat = useRef()
  const target = useRef(new THREE.Color(color))
  target.current = new THREE.Color(color)

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const r = 2.6 + Math.random() * 2.4
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      arr[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      arr[i * 3 + 2] = r * Math.cos(phi)
    }
    return arr
  }, [count])

  useFrame((_, delta) => {
    const l = engine.getLevels()
    if (points.current) {
      points.current.rotation.y += delta * (0.02 + l.bass * 0.06)
      points.current.rotation.x = Math.sin(Date.now() * 0.00004) * 0.15
    }
    if (mat.current) {
      mat.current.color.lerp(target.current, 0.05)
      mat.current.opacity = 0.45 + l.rms * 0.5
      mat.current.size = 0.02 + l.bass * 0.012
    }
  })

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        ref={mat}
        size={0.02}
        color={color}
        transparent
        opacity={0.55}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}
