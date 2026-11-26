import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { RenderTarget } from 'three/webgpu'
import type { Group } from 'three/webgpu'
import { useRenderPipeline } from '@react-three/tsl'
import {
  GroundedSkybox,
  Sky,
  SkyAmbient,
  SkyGround,
  SkyHelper,
  SkyMesh,
  SkyMoon,
  SkyMoonlight,
  SkyStars,
  SkySun,
  useSky,
} from 'react-three-sky'
import { SkyClouds, SkyEffects } from 'react-three-sky/effects'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'

/** Reports sky state to the test harness through `window.__sky`. */
function Probe() {
  const sky = useSky()
  useEffect(() => {
    ;(window as unknown as { __sky: unknown }).__sky = sky
  }, [sky])
  return null
}

/**
 * Headless Chrome can't composite or read back a WebGPU canvas, so on request
 * re-render one frame through the render pipeline into a render target and
 * read that back.
 */
function Snapshot() {
  const { renderPipeline } = useRenderPipeline()
  useFrame(
    ({ renderer }) => {
      const w = window as unknown as { __snapRequest?: boolean; __snap?: string; __frames?: number }
      w.__frames = (w.__frames ?? 0) + 1
      if (!w.__snapRequest || !renderPipeline) return
      w.__snapRequest = false
      const { width, height } = renderer.domElement
      const target = new RenderTarget(width, height)
      renderer.setRenderTarget(target)
      renderPipeline.render()
      renderer.setRenderTarget(null)
      void renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height).then((pixels) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const image = new ImageData(
          new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, width * height * 4),
          width,
          height,
        )
        canvas.getContext('2d')!.putImageData(image, 0, 0)
        w.__snap = canvas.toDataURL('image/png')
        target.dispose()
      })
    },
    { phase: 'finish' },
  )
  return null
}

function Passthrough() {
  useRenderPipeline(() => {})
  return null
}

const VIEWS = {
  ground: { position: [8, 3, 10], target: [0, 1, 0], far: 200000 },
  // Flat ground, above the cloud tops.
  high: { position: [0, 7000, 0], target: [20000, 3000, 6000], far: 400000 },
  // Planet mode, low orbit, looking at the limb.
  orbit: { position: [0, 400000, 0], target: [1500000, -300000, 0], far: 1e8 },
  // Planet mode, low orbit, looking steeply down.
  orbitDown: { position: [0, 400000, 0], target: [250000, 0, 0], far: 1e8 },
} as const

function CameraRig({ view }: { view: keyof typeof VIEWS }) {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    const v = VIEWS[view]
    camera.position.set(v.position[0], v.position[1], v.position[2])
    camera.lookAt(v.target[0], v.target[1], v.target[2])
    if ('far' in camera) {
      camera.near = view.startsWith('orbit') ? 10 : 0.1
      camera.far = v.far
      camera.updateProjectionMatrix()
    }
  }, [camera, view])
  return null
}

/** Scenes for the headless check: `?test=<name>&t=<hour>`. */
export function Test({ name, hour, view = 'ground' }: { name: string; hour: number; view?: keyof typeof VIEWS }) {
  const group = useRef<Group>(null)
  if (name === 'nosky')
    return (
      <Canvas>
        <Snapshot />
        <Passthrough />
        <color attach="background" args={['#336699']} />
        <mesh>
          <boxGeometry />
          <meshBasicMaterial color="orange" />
        </mesh>
      </Canvas>
    )
  const effects = name.includes('haze') || name.includes('fog') || name.includes('shafts')
  return (
    <Canvas
      renderer={{ antialias: false, shadows: true }}
      camera={{ position: [8, 3, 10], fov: 55, near: 0.1, far: 20000 }}>
      <CameraRig view={view} />
      <Sky
        timeOfDay={hour}
        exposure={Number(new URLSearchParams(location.search).get('exp') ?? 40)}
        background={!name.includes('mesh')}
        planetCenter={view.startsWith('orbit') ? [0, -6360000, 0] : undefined}>
        <Probe />
        {name.includes('clouds') && (
          <SkyClouds coverage={Number(new URLSearchParams(location.search).get('c') ?? 0.4)} />
        )}
        {name.includes('sun') && <SkySun shadowFit={group} />}
        {name.includes('moonlight') ? <SkyMoonlight /> : name.includes('moon') && <SkyMoon />}
        {name.includes('ambient') && <SkyAmbient />}
        {name.includes('stars') && <SkyStars />}
        {name.includes('ground') && <SkyGround size={12000} color="#4d5a40" />}
        {name.includes('grounded') && <GroundedSkybox />}
        {name.includes('helper') && <SkyHelper size={4} />}
        {name.includes('mesh') && <SkyMesh />}
        <SkyEffects
          haze={effects && name.includes('haze') ? { shadows: name.includes('shafts') } : false}
          fog={name.includes('fog')}
          after={name.includes('bloom') ? (color) => color.add(bloom(color, 0.15, 0.4, 0.9)) : undefined}
        />
      </Sky>
      <Snapshot />
      <group ref={group}>
        <mesh position={[0, 1, 0]} castShadow receiveShadow>
          <sphereGeometry args={[1, 64, 32]} />
          <meshStandardMaterial metalness={1} roughness={0.15} />
        </mesh>
        <mesh position={[3, 0.75, -1]} castShadow receiveShadow>
          <boxGeometry args={[1.5, 1.5, 1.5]} />
          <meshStandardMaterial color="#c8b8a0" roughness={0.6} />
        </mesh>
      </group>
      {[...Array(12)].map((_, i) => {
        const a = (i / 12) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 2500, 200, Math.sin(a) * 2500]}>
            <coneGeometry args={[600, 400, 6]} />
            <meshStandardMaterial color="#6b7b5e" roughness={1} />
          </mesh>
        )
      })}
    </Canvas>
  )
}
