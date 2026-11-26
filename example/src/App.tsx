import { OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { folder, Leva, useControls } from 'leva'
import { useRef } from 'react'
import type { RefObject } from 'react'
import { Group } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Sky, SkyAmbient, SkyGround, SkyHelper, SkyMoon, SkyStars, SkySun } from 'react-three-sky'
import { SkyClouds, SkyEffects } from 'react-three-sky/effects'
import type { SkyEffectsCompose, SkyHazeConfig } from 'react-three-sky/effects'
import type { HazePolicy, SkyPreset } from 'react-three-sky'

/** A hazy ridge of cones a few km out, so aerial perspective has something to act on. */
function Ridge() {
  const peaks = Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * Math.PI * 2
    const distance = 1800 + ((i * 7919) % 2600)
    const height = 250 + ((i * 104729) % 600)
    return { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance, height }
  })
  return (
    <>
      {peaks.map((p, i) => (
        <mesh key={i} position={[p.x, p.height / 2, p.z]} castShadow receiveShadow>
          <coneGeometry args={[p.height * 1.6, p.height, 6]} />
          <meshStandardMaterial color="#6b7b5e" roughness={1} flatShading />
        </mesh>
      ))}
    </>
  )
}

function Props({ group }: { group: RefObject<Group | null> }) {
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

// Bloom on the hazed image; strength, radius, threshold.
const withBloom: SkyEffectsCompose = (color) => color.add(bloom(color, 0.15, 0.4, 0.9))

export function App() {
  const sky = useControls('Sky', {
    timeOfDay: { value: 17.2, min: 0, max: 24, step: 0.05 },
    latitude: { value: 37.7, min: -90, max: 90, step: 0.1 },
    dayOfYear: { value: 172, min: 1, max: 365, step: 1 },
    preset: { value: 'earth' as SkyPreset, options: ['earth', 'mars', 'titan'] },
    turbidity: { value: 1, min: 0, max: 6, step: 0.05 },
    exposure: { value: 40, min: 5, max: 120, step: 1 },
    grade: { value: 'none', options: ['none', 'storybook', 'blue-night'] },
  })
  const haze = useControls('Haze', {
    enabled: true,
    hazeStrength: { value: 1, min: 0, max: 3, step: 0.05 },
    hazePolicy: { value: 'auto', options: ['auto', 'ap', 'raymarch'] },
    apDistanceScale: { value: 1, min: 0, max: 8, step: 0.1 },
    lightShafts: false,
    bloom: true,
    fog: folder({ heightFog: false, density: { value: 0.3, min: 0, max: 6, step: 0.05 } }),
  })
  const clouds = useControls('Clouds', {
    cloudsOn: { value: true, label: 'enabled' },
    coverage: { value: 0.4, min: 0, max: 1, step: 0.01 },
    density: { value: 0.04, min: 0.005, max: 0.2, step: 0.005 },
    bottom: { value: 1500, min: 200, max: 8000, step: 50 },
    top: { value: 4000, min: 500, max: 12000, step: 50 },
    windX: { value: 8, min: -40, max: 40, step: 1 },
    windZ: { value: 3, min: -40, max: 40, step: 1 },
  })
  const night = useControls('Night', {
    stars: true,
    starIntensity: { value: 1, min: 0, max: 4, step: 0.05 },
    milkyWay: { value: 0.25, min: 0, max: 1, step: 0.01 },
    moon: true,
    moonPhase: { value: 0.5, min: 0, max: 1, step: 0.01 },
    ambient: true,
    helper: false,
  })

  const group = useRef<Group>(null)
  const hazeConfig: SkyHazeConfig = {
    shadows: haze.lightShafts ? { samples: 32, maxDistance: 4000 } : false,
  }

  return (
    <>
      <Canvas
        renderer={{ antialias: true, shadows: true }}
        camera={{ position: [8, 3, 10], fov: 55, near: 0.1, far: 20000 }}>
        <Sky
          preset={sky.preset}
          timeOfDay={sky.timeOfDay}
          latitude={sky.latitude}
          dayOfYear={sky.dayOfYear}
          turbidity={sky.turbidity}
          exposure={sky.exposure}
          grade={sky.grade === 'none' ? undefined : sky.grade}
          hazeStrength={haze.hazeStrength}
          hazePolicy={haze.hazePolicy as HazePolicy}
          apDistanceScale={haze.apDistanceScale}
          fog={{ density: haze.density }}>
          <SkySun castShadow shadowFit={group} />
          {night.moon && <SkyMoon phase={night.moonPhase} />}
          {night.ambient && <SkyAmbient />}
          {night.stars && <SkyStars intensity={night.starIntensity} milkyWay={night.milkyWay} />}
          {night.helper && <SkyHelper size={6} position={[0, 0.02, 0]} />}
          <SkyGround size={12000} color="#4d5a40" roughness={1} />
          {clouds.cloudsOn && (
            <SkyClouds
              coverage={clouds.coverage}
              density={clouds.density}
              bottom={clouds.bottom}
              top={clouds.top}
              wind={[clouds.windX, clouds.windZ]}
            />
          )}
          <SkyEffects
            haze={haze.enabled ? hazeConfig : false}
            fog={haze.heightFog}
            after={haze.bloom ? withBloom : undefined}
          />
        </Sky>
        <Props group={group} />
        <Ridge />
        <OrbitControls target={[0, 1, 0]} maxPolarAngle={Math.PI / 2 - 0.02} />
      </Canvas>
      <Leva collapsed={false} />
    </>
  )
}
