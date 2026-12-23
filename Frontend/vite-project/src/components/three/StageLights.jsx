import { Environment, Lightformer } from '@react-three/drei'

/**
 * Studio-style lighting for the 3D scenes. The Environment uses Lightformers
 * (no remote HDR downloads) so gold and steel surfaces get warm reflections.
 */
export default function StageLights({ intensity = 1 }) {
  return (
    <>
      <ambientLight intensity={0.6 * intensity} color="#fff1df" />
      <directionalLight
        position={[3.5, 5, 4]}
        intensity={2.6 * intensity}
        color="#fff0d8"
      />
      <directionalLight
        position={[-4, 2.5, 2.5]}
        intensity={1.1 * intensity}
        color="#ffb27a"
      />
      <pointLight
        position={[0, 1.4, 2.6]}
        intensity={9 * intensity}
        distance={9}
        color="#ffe2b8"
      />
      <pointLight
        position={[0, 1.6, -1.8]}
        intensity={6 * intensity}
        distance={6}
        color="#ff8a5c"
      />

      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#fff6e8"
          position={[0, 4, 3]}
          scale={[6, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#ff9a62"
          position={[-4, 1.5, 2]}
          rotation-y={0.7}
          scale={[3.5, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#ffd3e2"
          position={[4, 0.5, 2]}
          rotation-y={-0.7}
          scale={[3.5, 4, 1]}
        />
        <Lightformer
          form="circle"
          intensity={2.2}
          color="#ffffff"
          position={[0, 2, 5]}
          scale={2.4}
        />
      </Environment>
    </>
  )
}
