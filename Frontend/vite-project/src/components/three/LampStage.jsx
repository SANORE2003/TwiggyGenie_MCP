import { Suspense, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { ContactShadows, Float, Sparkles } from '@react-three/drei'
import MagicLamp from './Lamp.jsx'
import StageLights from './StageLights.jsx'

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function LampRig({ children }) {
  const group = useRef(null)

  useFrame((state) => {
    const node = group.current
    if (!node || REDUCED_MOTION) return
    node.rotation.y = -0.5 + Math.sin(state.clock.elapsedTime * 0.5) * 0.32
    node.rotation.x = 0.08 + Math.sin(state.clock.elapsedTime * 0.7) * 0.03
  })

  return (
    <group ref={group} rotation={[0.08, -0.5, 0]}>
      {children}
    </group>
  )
}

export default function LampStage({ className = '' }) {
  return (
    <div className={className}>
      <Canvas
        dpr={[1, 1.8]}
        camera={{ position: [0, 0.25, 4.4], fov: 38 }}
        gl={{ antialias: true, alpha: true }}
        style={{ touchAction: 'pan-y' }}
      >
        <Suspense fallback={null}>
          <StageLights intensity={0.9} />

          <LampRig>
            <group position={[0, -0.12, 0]}>
              <MagicLamp scale={1.02} />
            </group>

            {/* magic wisps drifting out of the spout */}
            <Float
              speed={REDUCED_MOTION ? 0 : 2}
              floatIntensity={REDUCED_MOTION ? 0 : 0.7}
              rotationIntensity={0}
            >
              {[
                [0.98, 0.6, 0, 0.055],
                [1.12, 0.82, 0.04, 0.04],
                [1.2, 1.02, -0.03, 0.028],
              ].map(([x, y, z, size]) => (
                <mesh key={y} position={[x, y, z]}>
                  <sphereGeometry args={[size, 16, 16]} />
                  <meshStandardMaterial
                    color="#ffd9a0"
                    emissive="#ffb347"
                    emissiveIntensity={1.6}
                    transparent
                    opacity={0.7}
                    roughness={0.3}
                  />
                </mesh>
              ))}
            </Float>
          </LampRig>

          <Sparkles
            count={REDUCED_MOTION ? 8 : 28}
            scale={[2.8, 2.2, 1.6]}
            size={REDUCED_MOTION ? 2 : 2.6}
            speed={REDUCED_MOTION ? 0 : 0.5}
            opacity={0.8}
            color="#ffcf7a"
            position={[0, 0.35, 0]}
          />

          <ContactShadows
            position={[0, -0.64, 0]}
            opacity={0.3}
            scale={3.6}
            blur={2.4}
            far={2}
            color="#4a210c"
          />
        </Suspense>
      </Canvas>
    </div>
  )
}
