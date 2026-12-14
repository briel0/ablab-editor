import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { BASEPLATE_SIZE, DPR } from '../config'

// Regras de desempenho: frameloop="demand", dpr limitado, sem sombras.
export function Viewport() {
  return (
    <Canvas
      frameloop="demand"
      dpr={DPR}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      camera={{ position: [12, 10, 12], fov: 60, near: 0.1, far: 1000 }}
    >
      <color attach="background" args={['#9fd3ff']} />
      <hemisphereLight args={['#ffffff', '#7a8a6a', 1.2]} />
      <directionalLight position={[20, 40, 10]} intensity={1.5} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.5}>
        <planeGeometry args={[BASEPLATE_SIZE, BASEPLATE_SIZE]} />
        <meshLambertMaterial color="#5b9e4a" />
      </mesh>
      <gridHelper args={[BASEPLATE_SIZE, BASEPLATE_SIZE, '#4a8a3a', '#4f9340']} position-y={-0.49} />
      <OrbitControls makeDefault />
    </Canvas>
  )
}
