import { Suspense, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Float, Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import ScooterBot from './ScooterBot.jsx'
import { Burger, ChaiCup, PizzaSlice, Samosa } from './Food.jsx'
import StageLights from './StageLights.jsx'

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Rig({ children }) {
  const group = useRef(null)
  const entered = useRef(false)
  const { viewport } = useThree()
  const fit = Math.min(1, Math.max(0.55, viewport.width / 6.2))

  useFrame((state, delta) => {
    const node = group.current
    if (!node) return

    if (REDUCED_MOTION) {
      node.scale.setScalar(fit)
      node.rotation.set(0.04, -0.16, 0)
      node.position.y = 0
      return
    }

    if (!entered.current) {
      node.scale.setScalar(fit * 0.84)
      entered.current = true
    }

    const t = state.clock.elapsedTime
    const targetY = state.pointer.x * 0.38 + Math.sin(t * 0.45) * 0.06
    const targetX = -state.pointer.y * 0.06 + 0.04

    node.rotation.y = THREE.MathUtils.damp(node.rotation.y, targetY, 3, delta)
    node.rotation.x = THREE.MathUtils.damp(node.rotation.x, targetX, 3, delta)
    node.position.y = Math.sin(t * 1.6) * 0.045

    const nextScale = THREE.MathUtils.damp(node.scale.x, fit, 4, delta)
    node.scale.setScalar(nextScale)
  })

  return (
    <group ref={group} scale={fit * 0.84}>
      {children}
    </group>
  )
}

function FloatingDish({ children, speed = 1.5, floatIntensity = 0.8 }) {
  return (
    <Float
      speed={REDUCED_MOTION ? 0 : speed}
      rotationIntensity={REDUCED_MOTION ? 0 : 0.16}
      floatIntensity={REDUCED_MOTION ? 0 : floatIntensity}
    >
      {children}
    </Float>
  )
}

export default function ScooterStage({ className = '' }) {
  return (
    <div className={className}>
      <Canvas
        dpr={[1, 1.8]}
        camera={{ position: [0, 0.34, 6.1], fov: 38 }}
        gl={{ antialias: true, alpha: true }}
        style={{ touchAction: 'pan-y' }}
      >
        <Suspense fallback={null}>
          <StageLights />

          <Rig>
            {/* glowing hover pad */}
            <group position={[0, -0.92, 0]}>
              <mesh receiveShadow>
                <cylinderGeometry args={[1.4, 1.56, 0.09, 64]} />
                <meshStandardMaterial color="#3b1d66" roughness={0.45} metalness={0.35} />
              </mesh>
              <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.38, 0.04, 12, 72]} />
                <meshStandardMaterial color="#f6b73c" metalness={0.95} roughness={0.24} />
              </mesh>
              <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.98, 1.28, 64]} />
                <meshBasicMaterial
                  color="#ffb347"
                  transparent
                  opacity={0.22}
                  side={THREE.DoubleSide}
                />
              </mesh>
              {[0, 1, 2, 3, 4, 5].map((index) => {
                const angle = (index / 6) * Math.PI * 2 + Math.PI / 6
                return (
                  <mesh
                    key={index}
                    position={[Math.cos(angle) * 1.13, 0.05, Math.sin(angle) * 1.13]}
                    rotation={[-Math.PI / 2, 0, 0]}
                  >
                    <circleGeometry args={[0.045, 16]} />
                    <meshBasicMaterial color="#ffe7b0" transparent opacity={0.75} />
                  </mesh>
                )
              })}
            </group>

            {/* hovering scooter + Chip the bot */}
            <Float
              speed={REDUCED_MOTION ? 0 : 1.5}
              rotationIntensity={REDUCED_MOTION ? 0 : 0.05}
              floatIntensity={REDUCED_MOTION ? 0 : 0.28}
            >
              <group position={[0, -0.74, 0]} scale={1.04}>
                <ScooterBot />
              </group>
            </Float>

            {/* floating menu around the rider */}
            <FloatingDish speed={1.6} floatIntensity={0.85}>
              <Burger position={[-1.66, 0.72, 0.35]} scale={0.78} rotation={[0.12, 0.45, -0.08]} />
            </FloatingDish>

            <FloatingDish speed={1.35} floatIntensity={0.75}>
              <PizzaSlice
                position={[1.68, 0.66, 0.35]}
                scale={0.82}
                rotation={[0.95, -0.45, 0.2]}
              />
            </FloatingDish>

            <FloatingDish speed={1.8} floatIntensity={0.7}>
              <ChaiCup
                position={[-1.5, -0.42, 0.4]}
                scale={0.72}
                rotation={[0.04, 0.35, 0]}
              />
            </FloatingDish>

            <FloatingDish speed={1.5} floatIntensity={0.8}>
              <Samosa
                position={[0.72, 1.6, 0.08]}
                scale={0.58}
                rotation={[0.18, 0.5, -0.08]}
              />
            </FloatingDish>
          </Rig>

          <Sparkles
            count={REDUCED_MOTION ? 10 : 34}
            scale={[5.4, 3.4, 2.4]}
            size={REDUCED_MOTION ? 2 : 2.8}
            speed={REDUCED_MOTION ? 0 : 0.4}
            opacity={0.7}
            color="#ffe0a3"
            position={[0, 0.25, 0.4]}
          />

          <ContactShadows
            position={[0, -0.868, 0]}
            opacity={0.4}
            scale={4.6}
            blur={2.6}
            far={2.6}
            color="#3a1430"
          />
        </Suspense>
      </Canvas>
    </div>
  )
}
