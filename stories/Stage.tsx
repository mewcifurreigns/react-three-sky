import { OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { Group } from 'three/webgpu'

/** Camera placements used across the stories, in metres. */
export const VIEWS = {
  /** A few metres up, looking at the props. */
  ground: { position: [8, 3, 10], target: [0, 1, 0], near: 0.1, far: 200000 },
  /** An ordinary close-up camera (near 0.05, far 500), low over the props. */
  close: { position: [5, 1.2, 6], target: [0, 0.3, 0], near: 0.05, far: 500 },
  /** Low, looking out towards the horizon: sky, haze and clouds. */
  horizon: { position: [0, 2, 12], target: [0, 60, -400], near: 0.1, far: 200000 },
  /** 7 km up on flat ground, above a default cloud layer. */
  high: { position: [0, 7000, 0], target: [20000, 3000, 6000], near: 1, far: 400000 },
  /** Low orbit (planet mode), looking at the limb. */
  orbit: { position: [0, 400000, 0], target: [1500000, -300000, 0], near: 10, far: 1e8 },
} as const

export type View = keyof typeof VIEWS

function CameraRig({ view }: { view: View }) {
  const camera = useThree((s) => s.camera)
  useLayoutEffect(() => {
    const v = VIEWS[view]
    camera.position.set(v.position[0], v.position[1], v.position[2])
    if ('far' in camera) {
      camera.near = v.near
      camera.far = v.far
      camera.updateProjectionMatrix()
    }
  }, [camera, view])
  return null
}

export interface StageProps {
  children: ReactNode
  view?: View
  /** Show the demo props (sphere, box, column). Default `true` on the ground views. */
  props?: boolean
  /** Receives the props group, for `shadowFit`. */
  group?: RefObject<Group | null>
}

/** A WebGPU canvas with shadows, a camera view, orbit controls and some props to light. */
export function Stage({
  children,
  view = 'ground',
  props = view === 'ground' || view === 'horizon' || view === 'close',
  group,
}: StageProps) {
  const own = useRef<Group>(null)
  const v = VIEWS[view]
  return (
    <Canvas renderer={{ antialias: true, shadows: true }} camera={{ fov: 55 }}>
      <CameraRig view={view} />
      {children}
      {props && <Props group={group ?? own} />}
      <OrbitControls
        key={view}
        target={[...v.target]}
        maxPolarAngle={view === 'orbit' ? Math.PI : Math.PI / 2 - 0.02}
      />
    </Canvas>
  )
}

/** A metal sphere, a box and a column on the ground at the origin. */
export function Props({ group }: { group?: RefObject<Group | null> }) {
  return (
    <group ref={group}>
      <mesh position={[0, 1, 0]} castShadow receiveShadow>
        <sphereGeometry args={[1, 64, 32]} />
        <meshStandardMaterial metalness={1} roughness={0.15} />
      </mesh>
      <mesh position={[3, 0.75, -1]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 1.5, 1.5]} />
        <meshStandardMaterial color="#c8b8a0" roughness={0.6} />
      </mesh>
      <mesh position={[-3, 1.5, -2]} castShadow receiveShadow>
        <cylinderGeometry args={[0.5, 0.5, 3, 32]} />
        <meshStandardMaterial color="#8090a8" roughness={0.4} />
      </mesh>
    </group>
  )
}

/** A ring of hills 2–4 km out, so aerial perspective has distant geometry to act on. */
export function Ridge() {
  return (
    <>
      {Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2
        const distance = 1800 + ((i * 7919) % 2600)
        const height = 250 + ((i * 104729) % 600)
        return (
          <mesh
            key={i}
            position={[Math.cos(angle) * distance, height / 2, Math.sin(angle) * distance]}
            castShadow
            receiveShadow>
            <coneGeometry args={[height * 1.6, height, 6]} />
            <meshStandardMaterial color="#6b7b5e" roughness={1} flatShading />
          </mesh>
        )
      })}
    </>
  )
}

/** The planet centre for planet-mode stories: Earth's radius below the origin. */
export const PLANET_CENTER = [0, -6360000, 0] as const
