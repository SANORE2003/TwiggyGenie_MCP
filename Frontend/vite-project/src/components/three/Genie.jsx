import { useMemo } from 'react'
import * as THREE from 'three'

const SKIN = '#6a5ae0'
const SKIN_DEEP = '#5746c6'
const GOLD = '#f6b73c'
const CORAL = '#ff7a4d'
const CREAM = '#fff4e0'
const INK = '#241a52'
const UP = new THREE.Vector3(0, 1, 0)

/* Wispy smoke tail: a lathe profile that tapers down into the lamp. */
const TAIL_POINTS = [
  [0.5, 0.02],
  [0.52, -0.06],
  [0.46, -0.2],
  [0.37, -0.35],
  [0.26, -0.5],
  [0.16, -0.64],
  [0.09, -0.76],
  [0.045, -0.88],
].map(([radius, height]) => new THREE.Vector2(radius, height))

function Limb({ from, to, radius = 0.1, color = SKIN, metalness = 0.06, roughness = 0.44 }) {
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

function Gold({ children, ...props }) {
  return (
    <meshStandardMaterial color={GOLD} metalness={0.92} roughness={0.24} {...props}>
      {children}
    </meshStandardMaterial>
  )
}

function MagicOrb() {
  return (
    <group position={[-1.06, 0.88, 0.24]}>
      <mesh castShadow>
        <sphereGeometry args={[0.15, 28, 28]} />
        <meshStandardMaterial
          color="#ffd166"
          emissive="#ff9f1c"
          emissiveIntensity={1.8}
          roughness={0.15}
          metalness={0.1}
        />
      </mesh>
      <mesh rotation={[0.5, 0.2, 0.3]}>
        <torusGeometry args={[0.24, 0.008, 6, 48]} />
        <meshStandardMaterial
          color="#ffe8b0"
          emissive="#ffb703"
          emissiveIntensity={1.4}
          transparent
          opacity={0.75}
        />
      </mesh>
      <pointLight color="#ffbf69" intensity={3.2} distance={2} />
    </group>
  )
}

export default function Genie(props) {
  return (
    <group {...props}>
      {/* ===== Smoke tail ===== */}
      <mesh castShadow>
        <latheGeometry args={[TAIL_POINTS, 48]} />
        <meshStandardMaterial color={SKIN} roughness={0.42} metalness={0.08} />
      </mesh>
      <pointLight position={[0, -0.62, 0.15]} color="#ffb86b" intensity={4} distance={1.9} />

      {/* ===== Torso ===== */}
      <mesh position={[0, 0.3, 0]} scale={[1, 1.1, 0.92]} castShadow>
        <sphereGeometry args={[0.52, 40, 32]} />
        <meshStandardMaterial color={SKIN} roughness={0.42} metalness={0.08} />
      </mesh>

      {/* neck */}
      <mesh position={[0, 0.8, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.2, 24]} />
        <meshStandardMaterial color={SKIN_DEEP} roughness={0.45} />
      </mesh>

      {/* gold belt, collar and buttons */}
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.49, 0.055, 12, 48]} />
        <Gold />
      </mesh>
      <mesh position={[0, 0.7, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.29, 0.055, 12, 40]} />
        <Gold />
      </mesh>
      {[
        [0.56, 0.43],
        [0.45, 0.47],
        [0.34, 0.48],
      ].map(([y, z]) => (
        <mesh key={y} position={[0, y, z]}>
          <sphereGeometry args={[0.035, 12, 12]} />
          <Gold />
        </mesh>
      ))}

      {/* ===== Arms ===== */}
      {/* right arm waving */}
      <Limb from={[0.44, 0.56, 0.02]} to={[0.78, 0.8, 0.08]} radius={0.115} />
      <Limb from={[0.78, 0.8, 0.08]} to={[0.83, 1.2, 0.1]} radius={0.1} />
      <mesh position={[0.85, 1.31, 0.1]} castShadow>
        <sphereGeometry args={[0.135, 24, 24]} />
        <meshStandardMaterial color={SKIN} roughness={0.42} metalness={0.08} />
      </mesh>
      <mesh position={[0.82, 1.12, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.12, 0.032, 10, 28]} />
        <Gold />
      </mesh>

      {/* left arm presenting a wish */}
      <Limb from={[-0.44, 0.56, 0.02]} to={[-0.82, 0.4, 0.12]} radius={0.115} />
      <Limb from={[-0.82, 0.4, 0.12]} to={[-1.02, 0.6, 0.2]} radius={0.1} />
      <mesh position={[-1.05, 0.68, 0.22]} castShadow>
        <sphereGeometry args={[0.13, 24, 24]} />
        <meshStandardMaterial color={SKIN} roughness={0.42} metalness={0.08} />
      </mesh>
      <mesh position={[-0.98, 0.55, 0.19]} rotation={[0.5, 0.2, 0.3]}>
        <torusGeometry args={[0.115, 0.03, 10, 28]} />
        <Gold />
      </mesh>

      <MagicOrb />

      {/* ===== Head ===== */}
      <mesh position={[0, 1.02, 0]} scale={[1.04, 0.98, 0.96]} castShadow>
        <sphereGeometry args={[0.46, 48, 40]} />
        <meshStandardMaterial color={SKIN} roughness={0.4} metalness={0.08} />
      </mesh>

      {/* ears + hoops */}
      {[1, -1].map((side) => (
        <group key={side}>
          <mesh position={[0.45 * side, 1.03, 0]} scale={[0.55, 0.9, 0.72]} castShadow>
            <sphereGeometry args={[0.12, 20, 20]} />
            <meshStandardMaterial color={SKIN} roughness={0.42} />
          </mesh>
          <mesh position={[0.5 * side, 0.92, 0.03]} rotation={[0.15, 0, 0]}>
            <torusGeometry args={[0.062, 0.017, 8, 24]} />
            <Gold />
          </mesh>
        </group>
      ))}

      {/* eyes */}
      {[1, -1].map((side) => (
        <group key={`eye-${side}`}>
          <mesh position={[0.165 * side, 1.08, 0.395]} scale={[1, 1.18, 0.55]}>
            <sphereGeometry args={[0.1, 24, 24]} />
            <meshStandardMaterial color="#fffdf8" roughness={0.25} />
          </mesh>
          <mesh position={[0.165 * side, 1.075, 0.446]} scale={[1, 1.2, 0.55]}>
            <sphereGeometry args={[0.052, 20, 20]} />
            <meshStandardMaterial color={INK} roughness={0.2} />
          </mesh>
          <mesh position={[0.147 * side, 1.097, 0.47]}>
            <sphereGeometry args={[0.019, 12, 12]} />
            <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.4} />
          </mesh>
          <Limb
            from={[0.075 * side, 1.215, 0.41]}
            to={[0.27 * side, 1.235, 0.39]}
            radius={0.026}
            color={INK}
            roughness={0.5}
          />
        </group>
      ))}

      {/* nose, smile, cheeks, goatee */}
      <mesh position={[0, 0.985, 0.455]}>
        <sphereGeometry args={[0.056, 18, 18]} />
        <meshStandardMaterial color={SKIN_DEEP} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.895, 0.42]} rotation={[0, 0, Math.PI]}>
        <torusGeometry args={[0.12, 0.022, 8, 32, Math.PI]} />
        <meshStandardMaterial color={INK} roughness={0.45} />
      </mesh>
      {[1, -1].map((side) => (
        <mesh
          key={`cheek-${side}`}
          position={[0.3 * side, 0.94, 0.37]}
          scale={[1, 0.8, 0.35]}
        >
          <sphereGeometry args={[0.075, 16, 16]} />
          <meshStandardMaterial color="#ff8fa3" transparent opacity={0.5} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.79, 0.38]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.06, 0.16, 12]} />
        <meshStandardMaterial color={INK} roughness={0.5} />
      </mesh>

      {/* ===== Headwear ===== */}
      <group>
          {/* turban */}
          <mesh position={[0, 1.4, 0]} scale={[1.1, 0.64, 1.04]} castShadow>
            <sphereGeometry args={[0.45, 40, 32]} />
            <meshStandardMaterial color={CORAL} roughness={0.55} />
          </mesh>
          <mesh position={[0, 1.255, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.47, 0.048, 12, 48]} />
            <Gold />
          </mesh>
          {/* emerald jewel */}
          <mesh position={[0, 1.255, 0.465]} rotation={[0, 0, Math.PI / 4]} castShadow>
            <octahedronGeometry args={[0.085, 0]} />
            <meshStandardMaterial
              color="#2fbf71"
              emissive="#0d7a43"
              emissiveIntensity={0.5}
              metalness={0.4}
              roughness={0.18}
            />
          </mesh>
          {/* feather */}
          <mesh position={[0.17, 1.78, 0]} rotation={[0, 0, -0.3]} scale={[0.48, 1.55, 0.34]} castShadow>
            <sphereGeometry args={[0.15, 20, 20]} />
            <meshStandardMaterial color={CREAM} roughness={0.6} />
          </mesh>
          <mesh position={[0.25, 1.99, 0]} rotation={[0, 0, -0.3]} scale={[0.42, 0.7, 0.32]}>
            <sphereGeometry args={[0.14, 16, 16]} />
            <meshStandardMaterial color="#3ec6b8" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.63, 0]} castShadow>
            <sphereGeometry args={[0.06, 16, 16]} />
            <Gold />
          </mesh>
      </group>
    </group>
  )
}
