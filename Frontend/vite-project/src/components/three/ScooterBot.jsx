import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float } from '@react-three/drei'
import * as THREE from 'three'
import { gsap } from '../../lib/gsap.js'

const TEAL = '#2ec4b6'
const TEAL_DARK = '#1fa79b'
const CREAM = '#fff4e0'
const CORAL = '#ff6b3d'
const CORAL_DEEP = '#e94f28'
const ORANGE = '#ff8a3d'
const PLUM = '#3a2466'
const INK = '#1b1440'
const GOLD = '#f6b73c'
const STEEL = '#dfe7f0'
const TIRE = '#2b2547'
const UP = new THREE.Vector3(0, 1, 0)

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Limb({ from, to, radius = 0.07, color = TEAL, metalness = 0.08, roughness = 0.42 }) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new THREE.Vector3(...from)
    const end = new THREE.Vector3(...to)
    const direction = end.clone().sub(start)
    const span = direction.length()

    return {
      position: start.clone().add(end).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(
        UP,
        direction.clone().normalize(),
      ),
      length: Math.max(0.02, span - radius * 2),
    }
  }, [from, to, radius])

  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <capsuleGeometry args={[radius, length, 8, 20]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
    </mesh>
  )
}

function Wheel({ radius = 0.34, width = 0.2 }) {
  const bolts = [0, 1, 2, 3, 4].map((index) => {
    const angle = (index / 5) * Math.PI * 2
    return [Math.cos(angle) * radius * 0.36, Math.sin(angle) * radius * 0.36]
  })

  return (
    <>
      {/* tyre */}
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[radius, radius, width, 36]} />
        <meshStandardMaterial color={TIRE} roughness={0.85} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0, width / 2 + 0.004]}>
        <torusGeometry args={[radius * 0.93, 0.022, 8, 40]} />
        <meshStandardMaterial color="#463c70" roughness={0.7} />
      </mesh>

      {/* gold rim on both faces */}
      {[1, -1].map((side) => (
        <mesh
          key={side}
          position={[0, 0, side * (width / 2 + 0.008)]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[radius * 0.62, radius * 0.62, 0.035, 32]} />
          <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.26} />
        </mesh>
      ))}

      {/* coral hub + cream bolts (make the spin readable) */}
      <mesh position={[0, 0, width / 2 + 0.022]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 0.24, radius * 0.24, 0.045, 20]} />
        <meshStandardMaterial color={CORAL} roughness={0.4} metalness={0.2} />
      </mesh>
      {bolts.map(([x, y], index) => (
        <mesh key={index} position={[x, y, width / 2 + 0.03]}>
          <sphereGeometry args={[0.032, 12, 12]} />
          <meshStandardMaterial color={CREAM} roughness={0.4} />
        </mesh>
      ))}
      <mesh position={[0, 0, -width / 2 - 0.022]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 0.24, radius * 0.24, 0.045, 20]} />
        <meshStandardMaterial color={CORAL} roughness={0.4} metalness={0.2} />
      </mesh>
    </>
  )
}

export default function ScooterBot(props) {
  const frontWheel = useRef(null)
  const rearWheel = useRef(null)
  const antenna = useRef(null)
  const scarf = useRef(null)
  const eyes = useRef(null)
  const head = useRef(null)
  const blinkTimer = useRef(0.6)

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime

    if (!REDUCED) {
      const spin = 5.4 * delta
      if (frontWheel.current) frontWheel.current.rotation.z += spin
      if (rearWheel.current) rearWheel.current.rotation.z += spin

      if (antenna.current) antenna.current.rotation.z = Math.sin(t * 5.2) * 0.14
      if (scarf.current) {
        scarf.current.rotation.z = Math.sin(t * 4.6) * 0.15 + Math.sin(t * 9) * 0.05
      }

      blinkTimer.current -= delta
      if (blinkTimer.current <= 0 && eyes.current) {
        blinkTimer.current = 2.6 + Math.random() * 2.6
        gsap.to(eyes.current.scale, {
          y: 0.08,
          duration: 0.07,
          yoyo: true,
          repeat: 1,
          ease: 'power2.inOut',
        })
      }
    }

    if (head.current) {
      head.current.rotation.y = REDUCED ? -0.12 : Math.sin(t * 0.9) * 0.13 - 0.08
      head.current.rotation.z = REDUCED ? 0 : Math.sin(t * 1.3) * 0.035
    }
  })

  return (
    <group {...props}>
      {/* ================= Scooter ================= */}

      {/* wheels */}
      <group ref={rearWheel} position={[0.72, 0.34, 0]}>
        <Wheel />
      </group>
      <group ref={frontWheel} position={[-0.72, 0.34, 0]}>
        <Wheel />
      </group>

      {/* fenders */}
      <mesh position={[-0.72, 0.34, 0]} rotation={[0, 0, 0.22]} scale={[1, 1, 2.1]} castShadow>
        <torusGeometry args={[0.43, 0.055, 10, 24, 2.5]} />
        <meshStandardMaterial color={CORAL} roughness={0.4} metalness={0.14} />
      </mesh>
      <mesh position={[0.72, 0.34, 0]} rotation={[0, 0, 0.18]} scale={[1, 1, 2.1]} castShadow>
        <torusGeometry args={[0.43, 0.055, 10, 22, 2.45]} />
        <meshStandardMaterial color={CORAL} roughness={0.4} metalness={0.14} />
      </mesh>

      {/* floorboard */}
      <mesh position={[-0.08, 0.42, 0]} castShadow>
        <boxGeometry args={[1.02, 0.09, 0.42]} />
        <meshStandardMaterial color={CORAL_DEEP} roughness={0.42} metalness={0.16} />
      </mesh>
      <mesh position={[-0.08, 0.477, 0]}>
        <boxGeometry args={[0.84, 0.025, 0.34]} />
        <meshStandardMaterial color={PLUM} roughness={0.8} />
      </mesh>

      {/* rounded body pod */}
      <mesh position={[0.36, 0.63, 0]} scale={[0.52, 0.26, 0.24]} castShadow receiveShadow>
        <sphereGeometry args={[1, 40, 30]} />
        <meshStandardMaterial color={CORAL} roughness={0.38} metalness={0.16} />
      </mesh>
      <mesh position={[0.34, 0.63, 0.2]} scale={[0.29, 0.11, 0.05]}>
        <sphereGeometry args={[1, 28, 20]} />
        <meshStandardMaterial color={CREAM} roughness={0.5} />
      </mesh>
      <mesh position={[0.34, 0.63, 0.238]} rotation={[0, 0, Math.PI / 4]} scale={[0.07, 0.07, 0.025]}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color={ORANGE} roughness={0.35} />
      </mesh>

      {/* seat */}
      <mesh position={[0.28, 0.93, 0]} rotation={[0, 0, -0.03]} scale={[0.42, 0.105, 0.215]} castShadow>
        <sphereGeometry args={[1, 28, 20]} />
        <meshStandardMaterial color={PLUM} roughness={0.6} />
      </mesh>

      {/* front apron / shield */}
      <group position={[-0.6, 0.76, 0]} rotation={[0, 0, -0.22]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.17, 0.74, 0.46]} />
          <meshStandardMaterial color={CORAL} roughness={0.4} metalness={0.14} />
        </mesh>
        <mesh position={[0, 0.355, 0]} castShadow>
          <boxGeometry args={[0.185, 0.07, 0.48]} />
          <meshStandardMaterial color={CREAM} roughness={0.5} />
        </mesh>
        {/* side emblem */}
        <mesh position={[0, 0.04, 0.232]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.135, 0.135, 0.022, 32]} />
          <meshStandardMaterial color={CREAM} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.04, 0.255]} rotation={[0, 0, Math.PI / 4]} scale={[0.07, 0.07, 0.022]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={ORANGE} roughness={0.35} />
        </mesh>
      </group>

      {/* fork + steering stem + handlebar */}
      {[0.09, -0.09].map((z) => (
        <Limb
          key={z}
          from={[-0.72, 0.34, z]}
          to={[-0.56, 1.0, z]}
          radius={0.036}
          color={STEEL}
          metalness={0.82}
          roughness={0.28}
        />
      ))}
      <Limb from={[-0.55, 0.95, 0]} to={[-0.5, 1.18, 0]} radius={0.046} color={STEEL} metalness={0.82} roughness={0.28} />

      <group position={[-0.5, 1.18, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.04, 0.56, 8, 16]} />
          <meshStandardMaterial color={INK} roughness={0.55} />
        </mesh>
        {[1, -1].map((side) => (
          <group key={side}>
            <mesh position={[0, 0, 0.31 * side]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <capsuleGeometry args={[0.058, 0.14, 8, 16]} />
              <meshStandardMaterial color={CORAL} roughness={0.45} />
            </mesh>
            <mesh position={[0, 0, 0.4 * side]}>
              <sphereGeometry args={[0.062, 16, 16]} />
              <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.26} />
            </mesh>
            {/* mirrors */}
            <Limb from={[0, 0.04, 0.24 * side]} to={[-0.07, 0.26, 0.34 * side]} radius={0.018} color={STEEL} metalness={0.8} roughness={0.3} />
            <mesh position={[-0.08, 0.3, 0.35 * side]} scale={[0.09, 0.068, 0.028]} castShadow>
              <sphereGeometry args={[1, 20, 16]} />
              <meshStandardMaterial color={CORAL_DEEP} roughness={0.4} metalness={0.2} />
            </mesh>
            <mesh position={[-0.08, 0.3, 0.375 * side]} scale={[0.068, 0.048, 0.014]}>
              <sphereGeometry args={[1, 16, 12]} />
              <meshStandardMaterial color="#dff3ff" roughness={0.1} metalness={0.6} />
            </mesh>
          </group>
        ))}
      </group>

      {/* headlight */}
      <group position={[-0.58, 1.07, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.115, 0.13, 0.14, 28]} />
          <meshStandardMaterial color={CREAM} roughness={0.35} metalness={0.2} />
        </mesh>
        <mesh position={[-0.075, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.095, 0.095, 0.03, 28]} />
          <meshStandardMaterial
            color="#fff3c4"
            emissive="#ffd166"
            emissiveIntensity={2.1}
            roughness={0.15}
          />
        </mesh>
        <mesh position={[-0.05, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.1, 0.02, 10, 32]} />
          <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.24} />
        </mesh>
        <pointLight position={[-0.3, 0.02, 0.25]} color="#ffd9a0" intensity={2.6} distance={2.2} />
      </group>

      {/* ================= Delivery box ================= */}
      <group position={[1.0, 1.14, 0]}>
        <mesh position={[-0.02, -0.35, 0]}>
          <boxGeometry args={[0.64, 0.045, 0.4]} />
          <meshStandardMaterial color={STEEL} metalness={0.82} roughness={0.3} />
        </mesh>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.62, 0.6, 0.56]} />
          <meshStandardMaterial color={CREAM} roughness={0.52} metalness={0.04} />
        </mesh>
        <mesh position={[0, 0.31, 0]} castShadow>
          <boxGeometry args={[0.66, 0.14, 0.6]} />
          <meshStandardMaterial color={CORAL} roughness={0.4} metalness={0.12} />
        </mesh>
        <mesh position={[0, 0.385, 0]}>
          <boxGeometry args={[0.5, 0.03, 0.44]} />
          <meshStandardMaterial color={CREAM} roughness={0.55} />
        </mesh>
        <mesh position={[0, -0.27, 0]}>
          <boxGeometry args={[0.635, 0.05, 0.575]} />
          <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.25} />
        </mesh>

        {/* glowing badge */}
        <mesh position={[0, 0.02, 0.286]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.15, 0.15, 0.025, 32]} />
          <meshStandardMaterial color={ORANGE} roughness={0.35} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0.02, 0.306]} rotation={[0, 0, Math.PI / 4]} scale={[0.078, 0.078, 0.022]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color="#ffe08a"
            emissive="#ffb703"
            emissiveIntensity={0.7}
            roughness={0.25}
            metalness={0.4}
          />
        </mesh>

        {/* straps */}
        {[-0.2, 0.2].map((x) => (
          <mesh key={x} position={[x, -0.07, 0.286]}>
            <boxGeometry args={[0.052, 0.4, 0.018]} />
            <meshStandardMaterial color={CORAL_DEEP} roughness={0.5} />
          </mesh>
        ))}
      </group>

      {/* hot-food steam drifting out of the box */}
      <Float speed={REDUCED ? 0 : 1.7} floatIntensity={REDUCED ? 0 : 0.55} rotationIntensity={0}>
        {[
          [-0.12, 1.62, 0.02, 0.07],
          [0.05, 1.74, -0.04, 0.055],
          [0.18, 1.64, 0.06, 0.045],
        ].map(([x, y, z, size]) => (
          <mesh key={y} position={[x, y, z]}>
            <sphereGeometry args={[size, 16, 16]} />
            <meshStandardMaterial color="#fff8ec" transparent opacity={0.5} roughness={0.9} />
          </mesh>
        ))}
      </Float>

      {/* ================= Chip the delivery bot ================= */}

      {/* hips */}
      <mesh position={[0.2, 0.99, 0.02]} scale={[0.2, 0.1, 0.17]} castShadow>
        <sphereGeometry args={[1, 24, 18]} />
        <meshStandardMaterial color={TEAL_DARK} roughness={0.45} />
      </mesh>

      {/* torso */}
      <group position={[0.16, 1.2, 0.02]} rotation={[0, 0, 0.1]}>
        <mesh scale={[0.235, 0.265, 0.195]} castShadow>
          <sphereGeometry args={[1, 36, 28]} />
          <meshStandardMaterial color={TEAL} roughness={0.36} metalness={0.14} />
        </mesh>
        <mesh position={[0, -0.02, 0.16]} scale={[0.14, 0.16, 0.06]}>
          <sphereGeometry args={[1, 28, 20]} />
          <meshStandardMaterial color={CREAM} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.0, 0.222]}>
          <sphereGeometry args={[0.048, 18, 18]} />
          <meshStandardMaterial
            color="#ffcf5c"
            emissive="#ff8a3d"
            emissiveIntensity={1.3}
            roughness={0.25}
          />
        </mesh>
        <mesh position={[0, -0.175, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.82]}>
          <torusGeometry args={[0.17, 0.03, 10, 32]} />
          <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.25} />
        </mesh>
      </group>

      {/* scarf */}
      <mesh position={[0.13, 1.465, 0.015]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.185, 0.052, 12, 36]} />
        <meshStandardMaterial color={CORAL} roughness={0.55} />
      </mesh>
      <group ref={scarf} position={[0.3, 1.465, 0.02]}>
        <Limb from={[0, 0, 0]} to={[0.24, 0.07, 0.03]} radius={0.05} color={CORAL} roughness={0.58} />
        <Limb from={[0.24, 0.07, 0.03]} to={[0.46, 0.2, 0.05]} radius={0.042} color={CORAL_DEEP} roughness={0.58} />
        <mesh position={[0.48, 0.21, 0.05]}>
          <sphereGeometry args={[0.05, 14, 14]} />
          <meshStandardMaterial color={CORAL} roughness={0.58} />
        </mesh>
      </group>

      {/* arms reaching for the handlebar */}
      <Limb from={[0.02, 1.32, 0.1]} to={[-0.2, 1.17, 0.2]} radius={0.062} />
      <Limb from={[-0.2, 1.17, 0.2]} to={[-0.42, 1.18, 0.3]} radius={0.056} />
      <mesh position={[-0.45, 1.19, 0.31]} castShadow>
        <sphereGeometry args={[0.082, 20, 20]} />
        <meshStandardMaterial color={CREAM} roughness={0.42} />
      </mesh>

      <Limb from={[0.2, 1.3, 0.19]} to={[0.0, 1.13, 0.31]} radius={0.062} />
      <Limb from={[0.0, 1.13, 0.31]} to={[-0.4, 1.16, 0.345]} radius={0.056} />
      <mesh position={[-0.435, 1.17, 0.35]} castShadow>
        <sphereGeometry args={[0.082, 20, 20]} />
        <meshStandardMaterial color={CREAM} roughness={0.42} />
      </mesh>

      {/* legs + boots resting on the floorboard */}
      <Limb from={[0.2, 0.99, -0.12]} to={[-0.08, 0.88, -0.16]} radius={0.072} />
      <Limb from={[-0.08, 0.88, -0.16]} to={[-0.06, 0.64, -0.15]} radius={0.064} />
      <mesh position={[-0.13, 0.575, -0.15]} scale={[0.155, 0.085, 0.105]} castShadow>
        <sphereGeometry args={[1, 22, 16]} />
        <meshStandardMaterial color={PLUM} roughness={0.55} />
      </mesh>

      <Limb from={[0.2, 0.99, 0.14]} to={[-0.1, 0.86, 0.19]} radius={0.072} />
      <Limb from={[-0.1, 0.86, 0.19]} to={[-0.08, 0.64, 0.18]} radius={0.064} />
      <mesh position={[-0.15, 0.575, 0.18]} scale={[0.16, 0.088, 0.11]} castShadow>
        <sphereGeometry args={[1, 22, 16]} />
        <meshStandardMaterial color={PLUM} roughness={0.55} />
      </mesh>

      {/* head */}
      <group ref={head} position={[0.1, 1.74, 0.04]}>
        <mesh scale={[0.305, 0.275, 0.28]} castShadow>
          <sphereGeometry args={[1, 40, 32]} />
          <meshStandardMaterial color={TEAL} roughness={0.34} metalness={0.14} />
        </mesh>

        {/* visor */}
        <mesh position={[0, 0.0, 0.215]} scale={[0.225, 0.12, 0.1]}>
          <sphereGeometry args={[1, 32, 24]} />
          <meshStandardMaterial color="#161a3a" roughness={0.12} metalness={0.35} />
        </mesh>
        <mesh position={[-0.09, 0.055, 0.292]} rotation={[0, 0, 0.5]} scale={[0.07, 0.016, 0.02]}>
          <sphereGeometry args={[1, 14, 10]} />
          <meshStandardMaterial color="#7088c4" transparent opacity={0.45} roughness={0.2} />
        </mesh>

        {/* glowing eyes (blink via GSAP) */}
        <group ref={eyes}>
          {[1, -1].map((side) => (
            <group key={side} position={[0.092 * side, 0.005, 0.288]}>
              <mesh scale={[0.045, 0.062, 0.03]}>
                <sphereGeometry args={[1, 18, 18]} />
                <meshStandardMaterial
                  color="#a8fff2"
                  emissive="#5ff5e1"
                  emissiveIntensity={2}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[-0.012, 0.02, 0.022]}>
                <sphereGeometry args={[0.014, 10, 10]} />
                <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.2} />
              </mesh>
            </group>
          ))}
        </group>

        {/* LED smile */}
        <mesh position={[0, -0.12, 0.26]} rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[0.05, 0.013, 8, 22, Math.PI]} />
          <meshStandardMaterial
            color="#fff1c9"
            emissive="#ffd166"
            emissiveIntensity={0.9}
            roughness={0.3}
          />
        </mesh>

        {/* cheeks */}
        {[1, -1].map((side) => (
          <mesh key={side} position={[0.235 * side, -0.065, 0.17]} scale={[1, 0.75, 0.35]}>
            <sphereGeometry args={[0.05, 14, 14]} />
            <meshStandardMaterial color="#ff8fa3" transparent opacity={0.55} roughness={0.6} />
          </mesh>
        ))}

        {/* gold ear pods */}
        {[1, -1].map((side) => (
          <group key={side} position={[0.3 * side, 0.0, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.105, 0.105, 0.085, 28]} />
              <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.26} />
            </mesh>
            <mesh position={[0.052 * side, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.06, 0.06, 0.03, 24]} />
              <meshStandardMaterial color={CORAL} roughness={0.4} />
            </mesh>
          </group>
        ))}

        {/* coral cap */}
        <group position={[0, 0.09, 0]}>
          <mesh scale={[1.03, 0.68, 0.98]} castShadow>
            <sphereGeometry args={[0.31, 36, 22, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={CORAL} roughness={0.44} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.07, 0.3]} scale={[0.21, 0.026, 0.15]} castShadow>
            <sphereGeometry args={[1, 24, 14]} />
            <meshStandardMaterial color={CORAL_DEEP} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.175, 0.268]} rotation={[1.15, 0, 0]}>
            <cylinderGeometry args={[0.058, 0.058, 0.02, 24]} />
            <meshStandardMaterial color={CREAM} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.181, 0.281]} rotation={[1.15, 0, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.02, 18]} />
            <meshStandardMaterial color={ORANGE} roughness={0.4} />
          </mesh>
        </group>

        {/* antenna */}
        <group ref={antenna} position={[0.15, 0.255, -0.06]}>
          <mesh position={[0, 0.17, 0]}>
            <cylinderGeometry args={[0.015, 0.02, 0.34, 10]} />
            <meshStandardMaterial color={STEEL} metalness={0.75} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <sphereGeometry args={[0.052, 18, 18]} />
            <meshStandardMaterial
              color="#ffc94d"
              emissive="#ff8a3d"
              emissiveIntensity={1.6}
              roughness={0.25}
            />
          </mesh>
        </group>
      </group>
    </group>
  )
}
