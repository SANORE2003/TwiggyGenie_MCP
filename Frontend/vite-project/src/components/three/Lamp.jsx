import * as THREE from 'three'

const GOLD = '#f6b73c'

/* Classic genie-lamp profile, lathed around the vertical axis. */
const LAMP_PROFILE = [
  [0.001, -0.34],
  [0.3, -0.34],
  [0.44, -0.3],
  [0.52, -0.16],
  [0.56, 0],
  [0.5, 0.14],
  [0.34, 0.24],
  [0.28, 0.3],
  [0.33, 0.34],
  [0.28, 0.37],
].map(([radius, height]) => new THREE.Vector2(radius, height))

const SPOUT_CURVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.44, 0.03, 0),
  new THREE.Vector3(0.78, 0.08, 0),
  new THREE.Vector3(1.05, 0.24, 0),
  new THREE.Vector3(1.22, 0.42, 0),
])

function Gold(props) {
  return <meshStandardMaterial color={GOLD} metalness={0.95} roughness={0.22} {...props} />
}

export default function MagicLamp(props) {
  return (
    <group {...props}>
      {/* body */}
      <mesh castShadow>
        <latheGeometry args={[LAMP_PROFILE, 64]} />
        <Gold />
      </mesh>

      {/* base plate */}
      <mesh position={[0, -0.36, 0]} castShadow>
        <cylinderGeometry args={[0.4, 0.44, 0.05, 48]} />
        <Gold roughness={0.28} />
      </mesh>

      {/* mouth opening + lid */}
      <mesh position={[0, 0.355, 0]}>
        <cylinderGeometry args={[0.26, 0.26, 0.02, 40]} />
        <meshStandardMaterial color="#20163f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.39, 0]} castShadow>
        <sphereGeometry args={[0.17, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Gold />
      </mesh>
      <mesh position={[0, 0.5, 0]} castShadow>
        <sphereGeometry args={[0.07, 20, 20]} />
        <Gold />
      </mesh>

      {/* spout */}
      <mesh castShadow>
        <tubeGeometry args={[SPOUT_CURVE, 40, 0.075, 14, false]} />
        <Gold />
      </mesh>
      <mesh position={[1.27, 0.46, 0]} rotation={[0, 0, -1.0]} castShadow>
        <coneGeometry args={[0.085, 0.2, 20]} />
        <Gold />
      </mesh>

      {/* handle */}
      <mesh position={[-0.53, 0.02, 0]} rotation={[0, 0, 0.4]} castShadow>
        <torusGeometry args={[0.3, 0.05, 12, 40, Math.PI * 1.35]} />
        <Gold />
      </mesh>

      {/* decorative rings */}
      <mesh position={[0, 0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.3, 0.026, 10, 40]} />
        <Gold roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.44, 0.026, 10, 48]} />
        <Gold roughness={0.3} />
      </mesh>
    </group>
  )
}

export function Pedestal(props) {
  return (
    <group {...props}>
      <mesh receiveShadow>
        <cylinderGeometry args={[0.95, 1.04, 0.18, 64]} />
        <meshStandardMaterial color="#2c1b63" roughness={0.5} metalness={0.25} />
      </mesh>
      <mesh position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.94, 0.035, 12, 64]} />
        <Gold />
      </mesh>
      <mesh position={[0, 0.095, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.32, 0.8, 64]} />
        <meshBasicMaterial
          color="#ffb347"
          transparent
          opacity={0.16}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  )
}
