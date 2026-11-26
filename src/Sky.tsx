import { FOG_DEFAULTS, Sky as VanillaSky } from '@pmndrs/sky'
import type { FogOptions, SkyGrade, SkyNorth, SkyPmremOptions } from '@pmndrs/sky'
import { useFrame, useThree } from '@react-three/fiber'
import type { ReactNode, Ref } from 'react'
import { Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { Camera } from 'three/webgpu'
import { SkyContext, Store, SunRegistry } from './context.js'
import type { SkyContextValue, SkyFrame } from './context.js'
import { useVersion } from './internal/useVersion.js'
import { toVector3 } from './internal/vector.js'
import type {
  AtmosphereInput,
  GroundAlbedo,
  HazeAltitudeBlend,
  HazePolicy,
  SkyGradeProp,
  SkyInstance,
  SkyLuminanceFactor,
  SkyPreset,
  SkyQuality,
  SunColor,
  SunDirection,
  SunDiscOptions,
  Vector3Like,
} from './types.js'

export interface SkyProps {
  //* Construction: a change disposes the instance and builds a new one; children remount.

  /** LUT resolution tier. Default `'medium'`. */
  quality?: SkyQuality
  /** Cube face size (px) of the background and IBL bake. Default `256`. */
  cubeSize?: number
  /** Build the aerial-perspective LUT. Needed by `<SkyEffects haze>`. Default `true`. */
  enableAerialPerspective?: boolean
  /** AP LUT depth-slice size in km. Default `8`. */
  apKmPerSlice?: number
  /** IBL prefilter options (`generator`, `quality`, `minInterval`, `levelsPerFrame`). Compared by value. */
  pmrem?: SkyPmremOptions

  //* Scene slots (re-attach, no rebuild)

  /** Claim `scene.background` for the sky cube. Default `true`. */
  background?: boolean
  /** Claim `scene.environment` for the sky's IBL. `false` keeps your own environment map. Default `true`. */
  environment?: boolean

  //* Per-frame update

  /** Camera the sky is evaluated from. Default: the canvas's default camera. */
  camera?: Camera
  /**
   * Planet centre in world units (metres). When set, altitude is the distance
   * to this point minus the planet radius, and "up" is radial: the planet-scale
   * mode for ground-to-orbit scenes. Default: flat ground, altitude = `y`.
   */
  planetCenter?: Vector3Like

  //* Time and place (sun rebake)

  /** Hours, `0..24`, from NOAA solar math with `latitude` and `dayOfYear`. Vanilla default `12`. */
  timeOfDay?: number
  /** Degrees. Vanilla default `37.7`. */
  latitude?: number
  /** `1..365`. Vanilla default `172`. */
  dayOfYear?: number
  /**
   * Direct sun placement in degrees, bypassing the solar math. Compared by value.
   * Whichever of this and the solar inputs changed last wins; on mount this one does.
   */
  sunDirection?: SunDirection
  /** Where geographic north points: `'+X' | '-X' | '+Z' | '-Z'` or degrees clockwise from +Z. Default `'+Z'`. */
  north?: SkyNorth

  //* Atmosphere (full rebake). These are applied as one group on top of `preset`,
  //* so removing a key or a prop restores the preset's value.

  /** `'earth' | 'mars' | 'titan'` or a registered preset. Default `'earth'`. Swapped live, no rebuild. */
  preset?: SkyPreset
  /** Partial `AtmosphereParams`, merged onto `preset`. Compared by value. */
  atmosphere?: AtmosphereInput
  /** Scales Mie scattering, extinction and absorption. `0` turns Mie off. Default `1`. */
  turbidity?: number
  /** Ground bounce in the multi-scatter LUT and the cube's lower hemisphere. Compared by value. */
  groundAlbedo?: GroundAlbedo
  /** Unreal `MultiScatteringFactor`. `1` is physical. */
  multiScatteringFactor?: number

  //* Appearance (cube rebake or uniform)

  /** Sky luminance scale. Default `40`. */
  exposure?: number
  /** Show the sun disc, or `{ visible, angularDiameter, edgeSoftness, intensity }`. Default `true`. */
  sunDisc?: boolean | SunDiscOptions
  /** Colour of the sun as a light. Default `'neutral'`. Compared by value. */
  sunColor?: SunColor
  /** Unreal `SkyLuminanceFactor`: per-channel tint after the grade. Default white. Compared by value. */
  skyLuminanceFactor?: SkyLuminanceFactor
  /**
   * Sky grade. A `SkyGrade` is kept by reference (edits apply live); names,
   * definitions and saved grades are compared by value. `null` clears it, and
   * removing the prop clears a grade this prop set.
   */
  grade?: SkyGradeProp
  /** Bake a Y-mirror of the sky into the lower hemisphere instead of lit ground. Default `false`. */
  mirrorBelowHorizon?: boolean

  //* Haze knobs (uniforms). Live once `<SkyEffects>` (or your own `applyHaze` / `applyFog`) is wired.

  /** Multiplies inscatter and AP alpha. `0` = no haze. Default `1`. */
  hazeStrength?: number
  /** Default `'auto'`. */
  hazePolicy?: HazePolicy
  /** Altitude window of the `'auto'` blend. Default `{ startKm: 50, endKm: 100 }`. */
  hazeAltitudeBlend?: HazeAltitudeBlend
  /** Unreal `AerialPerspectiveViewDistanceScale`: haze per metre. Default `1`. */
  apDistanceScale?: number
  /** Height-fog knobs, merged onto `FOG_DEFAULTS`. Compared by value. */
  fog?: FogOptions

  //* Instance access

  /** Receives the vanilla `Sky` instance (and `null` when it is disposed). */
  ref?: Ref<SkyInstance>
  /** Called once per instance, after it is attached and before its first frame. */
  onCreated?: (sky: SkyInstance) => void
  /** Grade assignments and edits, including edits made through the instance or the editor. */
  onGradeChange?: (grade: SkyGrade | null) => void

  children?: ReactNode
}

interface SkyConfig {
  renderer: unknown
  scene: unknown
  quality: SkyQuality
  cubeSize: number
  enableAerialPerspective: boolean
  apKmPerSlice: number
  pmremVersion: number
}

interface SkyResource {
  context: SkyContextValue
  config: SkyConfig
  /** Set once `sky.compileAsync()` settles; the per-frame update waits for it. */
  compiled: { current: boolean }
}

function sameConfig(a: SkyConfig, b: SkyConfig): boolean {
  return (
    a.renderer === b.renderer &&
    a.scene === b.scene &&
    a.quality === b.quality &&
    a.cubeSize === b.cubeSize &&
    a.enableAerialPerspective === b.enableAerialPerspective &&
    a.apKmPerSlice === b.apKmPerSlice &&
    a.pmremVersion === b.pmremVersion
  )
}

/**
 * Physically based sky, IBL and atmosphere for a WebGPU `<Canvas>`.
 *
 * Owns one vanilla `Sky`: builds it against the canvas renderer, attaches it
 * to the scene (`background` + `environment`), updates it every frame after
 * the `update` phase and disposes it on unmount. Every other prop is applied
 * live through the matching setter. Children render once the instance exists,
 * inside a `<Suspense fallback={null}>`, so `useSky()` is always defined there.
 */
export function Sky(props: SkyProps) {
  const {
    quality = 'medium',
    cubeSize = 256,
    enableAerialPerspective = true,
    apKmPerSlice = 8,
    pmrem,
    children,
  } = props

  const renderer = useThree((s) => s.renderer)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const pmremVersion = useVersion(pmrem)

  // The constructor seeds the first bake from the live props; the controller
  // re-applies them once mounted, so they are read here, not tracked as deps.
  const latest = useRef(props)
  latest.current = props

  const config: SkyConfig = { renderer, scene, quality, cubeSize, enableAerialPerspective, apKmPerSlice, pmremVersion }
  const [resource, setResource] = useState<SkyResource | null>(null)

  useEffect(() => {
    const p = latest.current
    const background = p.background ?? true
    const environment = p.environment ?? true
    const sky = new VanillaSky(renderer, {
      preset: p.preset ?? 'earth',
      quality,
      cubeSize,
      atmosphere: p.atmosphere,
      enableAerialPerspective,
      apKmPerSlice,
      pmrem,
      mirrorBelowHorizon: p.mirrorBelowHorizon ?? false,
      exposure: p.exposure ?? 40,
      north: p.north ?? '+Z',
      sunDisc: p.sunDisc ?? true,
      timeOfDay: p.timeOfDay,
      latitude: p.latitude,
      dayOfYear: p.dayOfYear,
      sunDirection: p.sunDirection,
      turbidity: p.turbidity,
      groundAlbedo: p.groundAlbedo,
      sunColor: p.sunColor,
    })
    // Attach with the requested roles straight away: attaching with both and
    // narrowing later would overwrite, then clear, the caller's own slot.
    sky.attach(scene, { background, environment })

    // The sky's internal passes compile in the background; the per-frame
    // update holds its bake until they are ready instead of compiling them
    // synchronously inside a frame. A failed compile only means the first bake
    // compiles them.
    const compiled = { current: false }
    const settle = () => {
      compiled.current = true
      invalidate()
    }
    sky.compileAsync().then(settle, settle)

    setResource({
      context: { sky, suns: new SunRegistry(), clouds: new Store(null), frame: { planetCenter: null } },
      config: { renderer, scene, quality, cubeSize, enableAerialPerspective, apKmPerSlice, pmremVersion },
      compiled,
    })

    return () => {
      sky.dispose()
      setResource((current) => (current?.context.sky === sky ? null : current))
    }
    // `pmrem` is tracked through `pmremVersion` (by value).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderer, scene, quality, cubeSize, enableAerialPerspective, apKmPerSlice, pmremVersion, invalidate])

  // Nothing renders against an instance whose config no longer matches: the
  // effect above disposes it and builds the replacement in this same commit.
  if (!resource || !sameConfig(resource.config, config)) return null

  return (
    <SkyContext.Provider value={resource.context}>
      <SkyController
        {...props}
        sky={resource.context.sky}
        frame={resource.context.frame}
        clouds={resource.context.clouds}
        compiled={resource.compiled}
      />
      {/* Assets loading below must not suspend and replay the resource owner. */}
      <Suspense fallback={null}>{children}</Suspense>
    </SkyContext.Provider>
  )
}

interface SkyControllerProps extends SkyProps {
  sky: SkyInstance
  frame: SkyFrame
  clouds: SkyContextValue['clouds']
  compiled: { current: boolean }
}

/** Applies the live props to the instance and drives `update()` every frame. */
function SkyController({
  sky,
  frame,
  clouds,
  compiled,
  ref,
  onCreated,
  onGradeChange,
  camera,
  planetCenter,
  background = true,
  environment = true,
  timeOfDay,
  latitude,
  dayOfYear,
  sunDirection,
  north = '+Z',
  preset = 'earth',
  atmosphere,
  turbidity = 1,
  groundAlbedo,
  multiScatteringFactor,
  exposure = 40,
  sunDisc = true,
  sunColor = 'neutral',
  skyLuminanceFactor = WHITE,
  grade,
  mirrorBelowHorizon = false,
  hazeStrength = 1,
  hazePolicy = 'auto',
  hazeAltitudeBlend,
  apDistanceScale = 1,
  fog,
}: SkyControllerProps) {
  const invalidate = useThree((s) => s.invalidate)

  useImperativeHandle(ref, () => sky, [sky])

  const sunDirectionV = useVersion(sunDirection)
  const atmosphereV = useVersion(atmosphere)
  const groundAlbedoV = useVersion(groundAlbedo)
  const sunDiscV = useVersion(sunDisc)
  const sunColorV = useVersion(sunColor)
  const skyLuminanceFactorV = useVersion(skyLuminanceFactor)
  const gradeV = useVersion(grade)
  const hazeAltitudeBlendV = useVersion(hazeAltitudeBlend)
  const fogV = useVersion(fog)
  const planetCenterV = useVersion(planetCenter)
  // Re-created only when the tuple's contents change; reused every frame.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const planetCenterVec = useMemo(() => (planetCenter ? toVector3(planetCenter) : null), [planetCenterV])

  useEffect(() => {
    frame.planetCenter = planetCenterVec
  }, [frame, planetCenterVec])

  // Each setter marks only the bake stages it affects; the next frame bakes
  // them. `invalidate()` gets that frame on a demand frameloop.

  useEffect(() => {
    const scene = sky._scene
    if (scene && (sky._ownsBackground !== background || sky._ownsEnvironment !== environment)) {
      sky.attach(scene, { background, environment })
      invalidate()
    }
  }, [sky, background, environment, invalidate])

  // Solar inputs and `sunDirection` both move the sun; separate effects so the
  // one that changed last wins. `sunDirection` is declared last: it wins on mount.
  useEffect(() => {
    if (typeof timeOfDay === 'number') {
      sky.setTimeOfDay(timeOfDay)
      invalidate()
    }
  }, [sky, timeOfDay, invalidate])

  useEffect(() => {
    if (typeof latitude === 'number') {
      sky.setLatitude(latitude)
      invalidate()
    }
  }, [sky, latitude, invalidate])

  useEffect(() => {
    if (typeof dayOfYear === 'number') {
      sky.setDayOfYear(dayOfYear)
      invalidate()
    }
  }, [sky, dayOfYear, invalidate])

  useEffect(() => {
    if (sunDirection) {
      sky.setSunDirection(sunDirection)
      invalidate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, sunDirectionV, invalidate])

  useEffect(() => {
    sky.setNorth(north)
    invalidate()
  }, [sky, north, invalidate])

  // The atmosphere group, re-applied whole on top of the preset whenever any of
  // it changes, so the result depends only on the current props. Order matters:
  // `setPreset` resets turbidity and the Mie baseline, Mie fields in
  // `setAtmosphere` define a new baseline, and turbidity scales that baseline.
  useEffect(() => {
    sky.setPreset(preset)
    if (atmosphere) sky.setAtmosphere(atmosphere)
    if (groundAlbedo != null) sky.setGroundAlbedo(groundAlbedo)
    if (typeof multiScatteringFactor === 'number') sky.setMultiScatteringFactor(multiScatteringFactor)
    sky.setTurbidity(turbidity)
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, preset, atmosphereV, groundAlbedoV, multiScatteringFactor, turbidity, invalidate])

  useEffect(() => {
    sky.setMirrorBelowHorizon(mirrorBelowHorizon)
    invalidate()
  }, [sky, mirrorBelowHorizon, invalidate])

  useEffect(() => {
    sky.setExposure(exposure)
    invalidate()
  }, [sky, exposure, invalidate])

  useEffect(() => {
    sky.setSunDisc(sunDisc)
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, sunDiscV, invalidate])

  useEffect(() => {
    sky.setSunColor(sunColor)
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, sunColorV, invalidate])

  useEffect(() => {
    sky.setSkyLuminanceFactor(skyLuminanceFactor)
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, skyLuminanceFactorV, invalidate])

  // Removing the prop clears a grade it set; one assigned through the
  // instance (`useSky().setGrade(...)`) is left alone.
  const gradeSetByProp = useRef(false)
  useEffect(() => {
    if (grade !== undefined) {
      sky.setGrade(grade)
      gradeSetByProp.current = grade !== null
      invalidate()
    } else if (gradeSetByProp.current) {
      sky.setGrade(null)
      gradeSetByProp.current = false
      invalidate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, gradeV, invalidate])

  const onGradeChangeRef = useRef(onGradeChange)
  onGradeChangeRef.current = onGradeChange
  useEffect(() => sky.onGradeChange((g) => onGradeChangeRef.current?.(g)), [sky])

  useEffect(() => {
    sky.setHazeStrength(hazeStrength)
    invalidate()
  }, [sky, hazeStrength, invalidate])

  useEffect(() => {
    sky.setHazePolicy(hazePolicy)
    invalidate()
  }, [sky, hazePolicy, invalidate])

  useEffect(() => {
    sky.setHazeAltitudeBlend({ ...HAZE_ALTITUDE_DEFAULTS, ...hazeAltitudeBlend })
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, hazeAltitudeBlendV, invalidate])

  useEffect(() => {
    sky.setAerialPerspectiveDistanceScale(apDistanceScale)
    invalidate()
  }, [sky, apDistanceScale, invalidate])

  useEffect(() => {
    sky.setFog({ ...FOG_DEFAULTS, ...fog })
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, fogV, invalidate])

  // Declared after every setter, so `onCreated` sees the props applied.
  const onCreatedRef = useRef(onCreated)
  onCreatedRef.current = onCreated
  useEffect(() => {
    onCreatedRef.current?.(sky)
  }, [sky])

  // After `update` (camera controls move the camera there) and before `render`.
  useFrame(
    (state) => {
      if (!compiled.current) return
      sky.update(camera ?? state.camera, planetCenterVec ? { planetCenter: planetCenterVec } : undefined)
      // The AP LUT is camera-relative, but only worth refreshing once it has
      // a consumer: haze (`applyHaze` sets `_hazeApplied`) or clouds, which
      // take their aerial perspective from it.
      if (sky._hazeApplied || clouds.get()) void sky.updateAerialPerspective()
      // A throttled IBL refresh or a deferred bake needs another frame.
      if (sky.needsUpdate) state.invalidate()
    },
    { after: 'update', before: 'render' },
  )

  return null
}

const WHITE = [1, 1, 1]
const HAZE_ALTITUDE_DEFAULTS = { startKm: 50, endKm: 100 } as const
