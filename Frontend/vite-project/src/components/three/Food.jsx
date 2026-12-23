import * as THREE from 'three'

const STEEL = '#e6ecf3'
const CREAM = '#f7f1e6'
const GOLD = '#f6b73c'

function SteelPlate({ radius = 0.42, ...props }) {
  return (
    <group {...props}>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius * 0.8, 0.035, 40]} />
        <meshStandardMaterial color={STEEL} metalness={0.85} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.97, 0.017, 8, 48]} />
        <meshStandardMaterial color="#cfd8e3" metalness={0.9} roughness={0.26} />
      </mesh>
    </group>
  )
}

function CeramicPlate({ radius = 0.38, ...props }) {
  return (
    <group {...props}>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius * 0.82, 0.045, 40]} />
        <meshStandardMaterial color={CREAM} roughness={0.35} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.028, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.94, 0.016, 8, 48]} />
        <meshStandardMaterial color={GOLD} metalness={0.85} roughness={0.3} />
      </mesh>
    </group>
  )
}

function ChutneyBowl({ color, position }) {
  return (
    <group position={position}>
      <mesh castShadow>
        <cylinderGeometry args={[0.078, 0.062, 0.055, 24]} />
        <meshStandardMaterial color="#f4ece0" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.064, 0.064, 0.012, 24]} />
        <meshStandardMaterial color={color} roughness={0.35} />
      </mesh>
    </group>
  )
}

export function DosaPlate(props) {
  return (
    <group {...props}>
      <SteelPlate radius={0.44} />

      {/* rolled dosas */}
      <group position={[-0.05, 0.12, 0.02]} rotation={[0, 0.35, 1.38]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.13, 0.13, 0.62, 24]} />
          <meshStandardMaterial color="#d69a45" roughness={0.62} metalness={0.02} />
        </mesh>
        {[1, -1].map((side) => (
          <mesh key={side} position={[0, side * 0.312, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.128, 24]} />
            <meshStandardMaterial
              color="#f1d9a7"
              roughness={0.7}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>

      <group position={[0.06, 0.1, -0.15]} rotation={[0.1, -0.4, 1.5]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.105, 0.105, 0.5, 22]} />
          <meshStandardMaterial color="#c98a3a" roughness={0.65} />
        </mesh>
      </group>

      <ChutneyBowl color="#3f8f3a" position={[0.22, 0.055, 0.24]} />
      <ChutneyBowl color="#f7f1e6" position={[0.33, 0.055, 0.08]} />
      <ChutneyBowl color="#b93b2b" position={[0.24, 0.055, -0.12]} />
    </group>
  )
}

const RICE_TOPPINGS = [
  [0.1, 0.33, 0.1, '#e07a2f'],
  [-0.12, 0.32, 0.13, '#3f8f3a'],
  [0.02, 0.35, -0.08, '#b0442c'],
  [-0.08, 0.33, -0.15, '#f2c14e'],
  [0.17, 0.31, -0.02, '#3f8f3a'],
  [-0.19, 0.3, 0.02, '#e07a2f'],
]

export function BiryaniHandi(props) {
  return (
    <group {...props}>
      {/* clay pot */}
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.24, 0.34, 32]} />
        <meshStandardMaterial color="#3a2a22" roughness={0.62} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.315, 0.035, 10, 40]} />
        <meshStandardMaterial color={GOLD} metalness={0.9} roughness={0.28} />
      </mesh>

      {/* rice dome */}
      <mesh position={[0, 0.18, 0]} scale={[1, 0.62, 1]} castShadow>
        <sphereGeometry args={[0.31, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#f4e3b2" roughness={0.82} />
      </mesh>

      {RICE_TOPPINGS.map(([x, y, z, color]) => (
        <mesh key={`${x}-${z}`} position={[x, y, z]} castShadow>
          <sphereGeometry args={[0.028, 12, 12]} />
          <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
      ))}

      {/* mint leaves */}
      {[
        [0.06, 0.4, 0.04, 0.5],
        [-0.04, 0.4, -0.06, -0.6],
      ].map(([x, y, z, rot]) => (
        <mesh key={`${x}-${z}`} position={[x, y, z]} rotation={[0.4, rot, 0.2]} scale={[1, 0.35, 0.6]}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshStandardMaterial color="#3f8f3a" roughness={0.55} />
        </mesh>
      ))}
    </group>
  )
}

export function GulabJamun(props) {
  const jamuns = [
    [0.1, 0.13, 0.07],
    [-0.09, 0.13, 0.12],
    [-0.03, 0.14, -0.12],
    [0.15, 0.12, -0.1],
  ]

  return (
    <group {...props}>
      <CeramicPlate radius={0.4} />

      {/* syrup */}
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.02, 32]} />
        <meshStandardMaterial
          color="#8a4a1f"
          roughness={0.08}
          metalness={0.15}
          transparent
          opacity={0.9}
        />
      </mesh>

      {jamuns.map(([x, y, z], index) => (
        <mesh key={index} position={[x, y, z]} castShadow>
          <sphereGeometry args={[0.128, 24, 24]} />
          <meshStandardMaterial color="#7a3f1c" roughness={0.14} metalness={0.08} />
        </mesh>
      ))}

      {/* pistachio flakes */}
      {[
        [0.04, 0.26, 0.04],
        [-0.1, 0.25, 0.02],
        [0.14, 0.24, -0.04],
      ].map(([x, y, z], index) => (
        <mesh key={index} position={[x, y, z]} rotation={[0.2, 0.5, 0.1]}>
          <boxGeometry args={[0.05, 0.012, 0.03]} />
          <meshStandardMaterial color="#7fbf5a" roughness={0.5} />
        </mesh>
      ))}
    </group>
  )
}

export function ChaiCup(props) {
  return (
    <group {...props}>
      {/* saucer */}
      <mesh position={[0, -0.17, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.27, 0.24, 0.03, 36]} />
        <meshStandardMaterial color={CREAM} roughness={0.35} />
      </mesh>

      {/* cup */}
      <mesh castShadow>
        <cylinderGeometry args={[0.165, 0.115, 0.3, 32]} />
        <meshStandardMaterial color={CREAM} roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.09, 0]}>
        <cylinderGeometry args={[0.14, 0.14, 0.02, 32]} />
        <meshStandardMaterial color="#a85b2a" roughness={0.12} metalness={0.1} />
      </mesh>

      {/* coral stripe + handle */}
      <mesh position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.156, 0.011, 8, 32]} />
        <meshStandardMaterial color="#ff7a4d" roughness={0.4} />
      </mesh>
      <mesh position={[0.18, 0.0, 0]} rotation={[0, 0, 0]}>
        <torusGeometry args={[0.085, 0.02, 8, 24]} />
        <meshStandardMaterial color={CREAM} roughness={0.35} />
      </mesh>
    </group>
  )
}

export function Samosa(props) {
  return (
    <group {...props}>
      <SteelPlate radius={0.36} />
      <mesh position={[-0.08, 0.15, 0.02]} rotation={[0.3, 0.5, 0.12]} castShadow>
        <tetrahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color="#d9a24b" roughness={0.72} />
      </mesh>
      <mesh position={[0.13, 0.14, -0.05]} rotation={[0.15, -0.4, 0.2]} castShadow>
        <tetrahedronGeometry args={[0.22, 0]} />
        <meshStandardMaterial color="#c98f3d" roughness={0.75} />
      </mesh>
      <ChutneyBowl color="#3f8f3a" position={[0.16, 0.06, 0.18]} />
    </group>
  )
}

const SESAME = [
  [0.05, 0.545, 0.1, 0.2],
  [-0.1, 0.53, 0.1, -0.3],
  [0.13, 0.535, -0.03, 0.4],
  [-0.05, 0.538, -0.13, -0.2],
  [0, 0.555, -0.05, 0.1],
  [-0.15, 0.528, -0.02, 0.5],
  [0.16, 0.505, 0.1, -0.5],
  [0, 0.515, 0.18, 0.2],
  [-0.07, 0.52, 0.17, -0.4],
  [0.1, 0.51, 0.15, 0.3],
]

const LETTUCE = Array.from({ length: 11 }, (_, index) => {
  const angle = (index / 11) * Math.PI * 2
  return [
    Math.cos(angle) * 0.275,
    0.266 + (index % 2) * 0.014,
    Math.sin(angle) * 0.275,
  ]
})

export function Burger(props) {
  return (
    <group {...props}>
      {/* bottom bun */}
      <mesh position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.265, 0.235, 0.12, 32]} />
        <meshStandardMaterial color="#e0a04e" roughness={0.68} />
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.225, 0.035, 8, 32]} />
        <meshStandardMaterial color="#c98a3a" roughness={0.7} />
      </mesh>

      {/* patty */}
      <mesh position={[0, 0.17, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.28, 0.11, 32]} />
        <meshStandardMaterial color="#5f3320" roughness={0.78} />
      </mesh>

      {/* cheese slice + drips */}
      <mesh position={[0, 0.235, 0]} rotation={[0, Math.PI / 4, 0]}>
        <boxGeometry args={[0.48, 0.022, 0.48]} />
        <meshStandardMaterial color="#ffc53d" roughness={0.45} />
      </mesh>
      {[0, 1, 2, 3].map((index) => {
        const angle = (index / 4) * Math.PI * 2 + Math.PI / 4
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * 0.245, 0.215, Math.sin(angle) * 0.245]}
            scale={[1, 1.45, 1]}
          >
            <sphereGeometry args={[0.05, 14, 14]} />
            <meshStandardMaterial color="#ffc53d" roughness={0.45} />
          </mesh>
        )
      })}

      {/* ruffled lettuce */}
      {LETTUCE.map(([x, y, z], index) => (
        <mesh key={index} position={[x, y, z]} scale={[1.15, 0.55, 1.15]} castShadow>
          <sphereGeometry args={[0.068, 14, 14]} />
          <meshStandardMaterial color={index % 2 ? '#63b95a' : '#7acb63'} roughness={0.55} />
        </mesh>
      ))}

      {/* tomato slices */}
      {[
        [-0.11, 0.31, 0.07],
        [0.11, 0.31, 0.05],
      ].map(([x, y, z], index) => (
        <mesh key={index} position={[x, y, z]}>
          <cylinderGeometry args={[0.095, 0.095, 0.03, 22]} />
          <meshStandardMaterial color="#e5484d" roughness={0.35} />
        </mesh>
      ))}

      {/* top bun dome + rim */}
      <mesh position={[0, 0.325, 0]} scale={[1, 0.84, 1]} castShadow>
        <sphereGeometry args={[0.285, 36, 22, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#e8ab58" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.335, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.283, 0.028, 8, 36]} />
        <meshStandardMaterial color="#d99a48" roughness={0.65} />
      </mesh>

      {/* sesame seeds */}
      {SESAME.map(([x, y, z, rot], index) => (
        <mesh
          key={index}
          position={[x, y, z]}
          rotation={[0.2, rot, 0.3]}
          scale={[1.25, 0.45, 0.75]}
        >
          <sphereGeometry args={[0.021, 10, 10]} />
          <meshStandardMaterial color="#fff1d0" roughness={0.5} />
        </mesh>
      ))}
    </group>
  )
}

const PEPPERONI = [
  [0.01, 0.24, 0.062],
  [-0.1, 0.4, 0.075],
  [0.11, 0.43, 0.068],
  [0.0, 0.52, 0.062],
  [-0.02, 0.36, 0.052],
]

/** A flat wedge lying in the XZ plane, apex toward -z, crust toward +z. */
export function PizzaSlice(props) {
  const halfArc = Math.PI / 8 + 0.07

  return (
    <group {...props}>
      <group position={[0, 0, -0.3]}>
        {/* cheese base */}
        <mesh castShadow>
          <cylinderGeometry args={[0.62, 0.62, 0.05, 10, 1, false, -Math.PI / 8, Math.PI / 4]} />
          <meshStandardMaterial color="#f5bf4a" roughness={0.55} />
        </mesh>

        {/* tomato sauce peeking out around the edge */}
        <mesh position={[0, -0.026, 0]}>
          <cylinderGeometry
            args={[0.645, 0.645, 0.034, 10, 1, false, -Math.PI / 8 - 0.015, Math.PI / 4 + 0.03]}
          />
          <meshStandardMaterial color="#d9552f" roughness={0.62} />
        </mesh>

        {/* puffy crust */}
        <group position={[0, 0.018, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2 - halfArc]} castShadow>
            <torusGeometry args={[0.618, 0.062, 12, 18, halfArc * 2]} />
            <meshStandardMaterial color="#c98237" roughness={0.7} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2 - halfArc]} position={[0, 0, -0.016]} scale={[1, 1, 0.8]}>
            <torusGeometry args={[0.618, 0.046, 10, 18, halfArc * 2]} />
            <meshStandardMaterial color="#dd9c4f" roughness={0.64} />
          </mesh>
        </group>

        {/* pepperoni */}
        {PEPPERONI.map(([x, z, radius], index) => (
          <mesh key={index} position={[x, 0.038, z]} castShadow>
            <cylinderGeometry args={[radius, radius, 0.028, 24]} />
            <meshStandardMaterial color="#c63b2f" roughness={0.5} />
          </mesh>
        ))}

        {/* herb flecks */}
        {[
          [0.05, 0.032, 0.3],
          [-0.07, 0.032, 0.5],
          [0.08, 0.032, 0.34],
          [-0.02, 0.032, 0.44],
        ].map(([x, y, z], index) => (
          <mesh key={index} position={[x, y, z]} scale={[1.4, 0.4, 0.8]} rotation={[0, index, 0]}>
            <sphereGeometry args={[0.026, 10, 10]} />
            <meshStandardMaterial color="#4d9a45" roughness={0.55} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
