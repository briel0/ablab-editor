import { lazy, Suspense, useEffect, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import type { Mesh } from 'three'
import { BASEPLATE_SIZE, DPR } from '../config'
import { useStore } from '../store'
import type { PartShape } from '../store'
import { addModel, addPart } from '../actions'
import { gizmoHovered, sceneApi } from './sceneApi'
import { FOV_DEG, StudioCamera } from './StudioCamera'
import { setReadoutElement } from './readout'
import { WorldObjects } from './WorldObjects'
import { EdgeBatch } from './EdgeBatch'
import { Selection } from './Selection'
// The draw tool (and its 2D join/cut library) loads only when first used.
const SketchTool = lazy(() => import('./SketchTool'))
function SketchToolLoader() {
  const on = useStore((s) => s.tool === 'sketch')
  return on ? (
    <Suspense fallback={null}>
      <SketchTool />
    </Suspense>
  ) : null
}
import { setHintElement } from './hint'
import { SketchBar } from '../ui/Panels'
import { AlignTool } from './AlignTool'

// Dev only: the measuring panel (`/?medir`, see CLAUDE.md). In production
// import.meta.env.DEV is false, so this and its chunk are dropped.
const PerfProbe =
  import.meta.env.DEV && new URLSearchParams(location.search).has('medir') ? lazy(() => import('../dev/perf')) : null

export const DND_PART = 'application/x-ablab-part'
export const DND_MODEL = 'application/x-ablab-model'

function SceneBridge() {
  const { camera, scene, gl, invalidate } = useThree()
  useEffect(() => {
    Object.assign(sceneApi, { camera, scene, canvas: gl.domElement, invalidate })
    if (import.meta.env.DEV) Object.assign(window, { __ablab: { sceneApi, gl, useStore } })
  }, [camera, scene, gl, invalidate])
  return null
}

function Baseplate() {
  const ref = useRef<Mesh>(null)
  // The drawn grid matches the snap step (one cell = one step); hidden when off.
  const gridOn = useStore((s) => s.gridOn)
  const gridStep = useStore((s) => s.gridStep)
  useEffect(() => {
    sceneApi.ground = ref.current
  }, [])
  return (
    <>
      <mesh ref={ref} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[BASEPLATE_SIZE, BASEPLATE_SIZE]} />
        {/* polygonOffset: edge lines on the floor line stay solid ("Com arestas") */}
        <meshLambertMaterial color="#5b9e4a" polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      {gridOn && (
        <gridHelper
          key={gridStep}
          args={[BASEPLATE_SIZE, Math.round(BASEPLATE_SIZE / gridStep), '#3b7230', '#427c37']}
          position-y={0.01}
          raycast={() => null}
        />
      )}
    </>
  )
}

// Performance rules: frameloop="demand", capped dpr, no shadows, no antialias.
export function Viewport() {
  return (
    <div
      className="viewport-inner"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DND_PART) || e.dataTransfer.types.includes(DND_MODEL)) e.preventDefault()
      }}
      onDrop={(e) => {
        const shape = e.dataTransfer.getData(DND_PART) as PartShape
        if (shape) addPart(shape, e.clientX, e.clientY)
        const model = e.dataTransfer.getData(DND_MODEL)
        if (model) addModel(model, e.clientX, e.clientY)
      }}
    >
      <Canvas
        frameloop="demand"
        flat // no tone mapping: ACES washed the palette out ("cores desbotadas")
        dpr={DPR}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: FOV_DEG, near: 0.1, far: 1000 }}
        onPointerMissed={(e) => {
          if (e.button === 0 && !gizmoHovered()) useStore.getState().select(null)
        }}
      >
        <SceneBridge />
        <color attach="background" args={['#9fd3ff']} />
        <hemisphereLight args={['#ffffff', '#7a8a6a', 1.4]} />
        <directionalLight position={[20, 40, 10]} intensity={1.5} />
        <Baseplate />
        <WorldObjects />
        <EdgeBatch />
        <Selection />
        <SketchToolLoader />
        <AlignTool />
        <StudioCamera />
        {PerfProbe && (
          <Suspense fallback={null}>
            <PerfProbe />
          </Suspense>
        )}
      </Canvas>
      <div className="readout" ref={setReadoutElement} />
      <SketchBar />
      <div className="sketch-hint" ref={setHintElement} />
    </div>
  )
}
