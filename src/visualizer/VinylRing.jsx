import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { engine } from '../audio/engineSingleton'

/**
 * Tilted triple-ring platter around the orb — a futuristic nod to vinyl.
 * Spins faster and breathes wider with the bass. Perfect for Phonk drops.
 */
export function VinylRing({ color = '#ff2ed7' }) {
  const group = useRef()
  const matOuter = useRef()
  const matMid = useRef()
  const matInner = useRef()
  const emissive = useRef(new THREE.Color(color))
  const target = useRef(new THREE.Color(color))
  target.current.set(color)

  useFrame((_, delta) => {
    const l = engine.getLevels()
    const g = group.current
    if (!g) return
    emissive.current.lerp(target.current, 0.06)
    g.rotation.z += delta * (0.2 + l.bass * 1.1)
    const targetScale = 1 + l.bass * 0.28
    const cur = g.scale.x
    const next = cur + (targetScale - cur) * 0.15
    g.scale.setScalar(next)
    const ei = 0.55 + l.bass * 2.4
    for (const m of [matOuter, matMid, matInner]) {
      if (m.current) {
        m.current.emissive = emissive.current
        m.current.emissiveIntensity = ei
      }
    }
  })

  return (
    <group ref={group} rotation={[-Math.PI / 2.35, 0.25, 0]}>
      <mesh>
        <torusGeometry args={[2.3, 0.012, 12, 128]} />
        <meshStandardMaterial ref={matOuter} color="#0b0b12" emissive={color} emissiveIntensity={0.6} roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh>
        <torusGeometry args={[2.05, 0.007, 12, 128]} />
        <meshStandardMaterial ref={matMid} color="#0b0b12" emissive={color} emissiveIntensity={0.5} roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh>
        <torusGeometry args={[1.78, 0.007, 12, 128]} />
        <meshStandardMaterial ref={matInner} color="#0b0b12" emissive={color} emissiveIntensity={0.5} roughness={0.4} metalness={0.7} />
      </mesh>
    </group>
  )
}
