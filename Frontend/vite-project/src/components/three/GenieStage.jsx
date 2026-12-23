import { Suspense, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Float, Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import Genie from './Genie.jsx'
import MagicLamp, { Pedestal } from './Lamp.jsx'
import { BiryaniHandi, ChaiCup, DosaPlate, GulabJamun, Samosa } from './Food.jsx'
import StageLights from './StageLights.jsx'

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Rig({ children }) {
  const group = useRef(null)
  const entered = useRef(false)
  const { viewport } = useThree()
  const fit = Math.min(1, Math.max(0.6, viewport.width / 5.2))

  useFrame((state, delta) => {
    const node = group.current
    if (!node) return

    if (REDUCED_MOTION) {
      node.scale.setScalar(fit)
      node.rotation.set(0, 0, 0)
      node.position.y = 0
      return
    }

    if (!entered.current) {
      node.scale.setScalar(fit * 0.86)
      node.rotation.y = -0.5
      entered.current = true
    }

    const targetY = state.pointer.x * 0.2 + Math.sin(state.clock.elapsedTime * 0.4) * 0.05
    const targetX = -state.pointer.y * 0.08

    node.rotation.y = THREE.MathUtils.damp(node.rotation.y, targetY, 3, delta)
    node.rotation.x = THREE.MathUtils.damp(node.rotation.x, targetX, 3, delta)
    node.position.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.04

    const nextScale = THREE.MathUtils.damp(node.scale.x, fit, 4, delta)
    node.scale.setScalar(nextScale)
  })

  return (
    <group ref={group} scale={fit * 0.86}>
      {children}
    </group>
  )
}

function FloatingDish({ children, speed = 1.5, floatIntensity = 0.85 }) {
  return (
    <Float
      speed={REDUCED_MOTION ? 0 : speed}
      rotationIntensity={REDUCED_MOTION ? 0 : 0.22}
      floatIntensity={REDUCED_MOTION ? 0 : floatIntensity}
    >
      {children}
    </Float>
  )
}

export default function GenieStage({ className = '' }) {
  return (
    <div className={className}>
      <Canvas
        dpr={[1, 1.8]}
        camera={{ position: [0, 0.35, 6.3], fov: 38 }}
        gl={{ antialias: true, alpha: true }}
        style={{ touchAction: 'pan-y' }}
      >
        <Suspense fallback={null}>
          <StageLights />

          <Rig>
            <Pedestal position={[0, -1.62, 0]} scale={0.92} />
            <MagicLamp position={[0, -1.15, 0]} scale={0.95} />

            <Float
              speed={REDUCED_MOTION ? 0 : 1.4}
              rotationIntensity={REDUCED_MOTION ? 0 : 0.07}
              floatIntensity={REDUCED_MOTION ? 0 : 0.3}
            >
              <Genie />
            </Float>

            <FloatingDish speed={1.6} floatIntensity={0.9}>
              <DosaPlate
                position={[-1.8, 0.5, 0.35]}
                scale={0.9}
                rotation={[0.05, 0.5, 0]}
              />
            </FloatingDish>

            <FloatingDish speed={1.3} floatIntensity={0.8}>
              <BiryaniHandi
                position={[1.8, 0.3, 0.3]}
                scale={0.9}
                rotation={[0.05, -0.5, 0]}
              />
            </FloatingDish>

            <FloatingDish speed={1.8} floatIntensity={0.75}>
              <GulabJamun
                position={[1.65, 1.4, 0.2]}
                scale={0.8}
                rotation={[0.1, -0.3, 0]}
              />
            </FloatingDish>

            <FloatingDish speed={1.5} floatIntensity={0.85}>
              <ChaiCup
                position={[-1.62, 1.5, 0.25]}
                scale={0.9}
                rotation={[0.05, 0.3, 0]}
              />
            </FloatingDish>

            <FloatingDish speed={2} floatIntensity={1}>
              <Samosa
                position={[-0.95, 2.02, 0.35]}
                scale={0.78}
                rotation={[0.2, 0.6, -0.1]}
              />
            </FloatingDish>
          </Rig>

          <Sparkles
            count={REDUCED_MOTION ? 12 : 44}
            scale={[5.2, 4, 2.6]}
            size={REDUCED_MOTION ? 2 : 3}
            speed={REDUCED_MOTION ? 0 : 0.4}
            opacity={0.75}
            color="#ffcf7a"
            position={[0, 0.35, 0.3]}
          />

          <ContactShadows
            position={[0, -1.76, 0]}
            opacity={0.38}
            scale={6.5}
            blur={2.8}
            far={3.5}
            color="#4a210c"
          />
        </Suspense>
      </Canvas>
    </div>
  )
}
