import type {
  GroundedSkybox,
  Sky,
  SkyAtmosphereBaker,
  SkyGround,
  SkyMoon,
  SkySun,
  applyHaze,
  mergeAtmosphereParams,
} from '@pmndrs/sky'
import type { RefObject } from 'react'
import type { Box3, Object3D, Vector3 } from 'three/webgpu'

/** The vanilla `Sky` facade from `@pmndrs/sky`. */
export type SkyInstance = Sky
/** The vanilla `SkyAtmosphereBaker` behind `sky.baker`. */
export type SkyBaker = SkyAtmosphereBaker

/** Built-in atmosphere presets. Any name registered on `presets` is accepted too. */
export type SkyPreset = 'earth' | 'mars' | 'titan' | (string & {})
/** LUT resolution tier. */
export type SkyQuality = 'low' | 'medium' | 'high'
/** `'auto'` blends AP → raymarch by altitude, `'ap'` is AP-first, `'raymarch'` marches every geometry pixel. */
export type HazePolicy = 'auto' | 'ap' | 'raymarch'

/** `{ elevation, azimuth, raw? }` in degrees. `azimuth` is clockwise from `north` unless `raw`. */
export type SunDirection = Parameters<Sky['setSunDirection']>[0]
/** Object form of `sunDisc`: `angularDiameter` in radians, `edgeSoftness` as a fraction of the radius. */
export type SunDiscOptions = Exclude<Parameters<Sky['setSunDisc']>[0], boolean>
/** `'neutral' | 'bruneton'`, an sRGB hex string or number, a `Color`, a `Vector3` or linear `[r, g, b]`. */
export type SunColor = Parameters<Sky['setSunColor']>[0]
/** An sRGB hex string or number, a `Color`, a `Vector3` or linear `[r, g, b]`. */
export type SkyLuminanceFactor = Parameters<Sky['setSkyLuminanceFactor']>[0]
/** A `SkyGrade`, a registered name, a definition, a key list or a saved grade (object or JSON string); `null` clears. */
export type SkyGradeProp = Parameters<Sky['setGrade']>[0]
/** Partial `AtmosphereParams`; vector fields accept `Vector3`, `{ x, y, z }` or `[x, y, z]`. */
export type AtmosphereInput = NonNullable<Parameters<typeof mergeAtmosphereParams>[1]>
/** A scalar (grey), a `Vector3` or `{ x, y, z }`. Missing components default to 0.1. */
export type GroundAlbedo = number | Vector3 | { x?: number; y?: number; z?: number }
/** `{ startKm, endKm }` window over which `'auto'` blends from the AP LUT to raymarching. */
export interface HazeAltitudeBlend {
  startKm?: number
  endKm?: number
}

/** Options of `applyHaze` (the vanilla type is not exported). */
export type ApplyHazeOptions = NonNullable<Parameters<typeof applyHaze>[1]>

/** Construction options of the helpers (their vanilla types are not exported). */
export type SkySunOptions = NonNullable<ConstructorParameters<typeof SkySun>[1]>
export type SkyGroundOptions = NonNullable<ConstructorParameters<typeof SkyGround>[1]>
export type SkyMoonOptions = NonNullable<ConstructorParameters<typeof SkyMoon>[1]>
export type GroundedSkyboxOptions = NonNullable<ConstructorParameters<typeof GroundedSkybox>[1]>

/** `left/right/top/bottom/near/far` of a directional light's orthographic shadow camera. */
export interface ShadowCameraBounds {
  left?: number
  right?: number
  top?: number
  bottom?: number
  near?: number
  far?: number
}

/** What a light helper fits its shadow frustum to: an object (its world bounds), a box, or a ref to either. */
export type ShadowFitTarget = Object3D | Box3 | RefObject<Object3D | null>

/** A `[x, y, z]` tuple or a `Vector3`. */
export type Vector3Like = Vector3 | readonly [number, number, number]
