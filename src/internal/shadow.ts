import { Box3 } from 'three/webgpu'
import type { DirectionalLight, Object3D } from 'three/webgpu'
import type { ShadowCameraBounds, ShadowFitTarget } from '../types.js'

/** Shadow settings of a directional light helper. Unset fields fall back to `defaults`. */
export interface ShadowSettings {
  /** Shadow map size in texels (square). */
  mapSize?: number
  bias?: number
  normalBias?: number
  /** PCF soft-shadow radius. */
  radius?: number
  /** Orthographic frustum. Ignored while `shadowFit` is set. */
  camera?: ShadowCameraBounds
}

export interface ShadowDefaults {
  mapSize: number
  bias: number
  normalBias: number
  radius: number
  camera: Required<ShadowCameraBounds>
}

export const SHADOW_CAMERA_DEFAULTS: Required<ShadowCameraBounds> = {
  left: -50,
  right: 50,
  top: 50,
  bottom: -50,
  near: 1,
  far: 200000,
}

/** Write `settings` onto `light.shadow`. WebGPU's shadow node resizes its map from `mapSize` on the next render. */
export function applyShadow(light: DirectionalLight, settings: ShadowSettings, defaults: ShadowDefaults): void {
  const shadow = light.shadow
  const size = settings.mapSize ?? defaults.mapSize
  shadow.mapSize.set(size, size)
  shadow.bias = settings.bias ?? defaults.bias
  shadow.normalBias = settings.normalBias ?? defaults.normalBias
  shadow.radius = settings.radius ?? defaults.radius
  const cam = shadow.camera
  const bounds = { ...defaults.camera, ...settings.camera }
  cam.left = bounds.left
  cam.right = bounds.right
  cam.top = bounds.top
  cam.bottom = bounds.bottom
  cam.near = bounds.near
  cam.far = bounds.far
  cam.updateProjectionMatrix()
}

/** The world-space box a fit target stands for, or `null` while a ref is empty. */
export function resolveFitBox(target: ShadowFitTarget, out: Box3): Box3 | null {
  if (target instanceof Box3) return out.copy(target)
  const object: Object3D | null = 'current' in target ? target.current : target
  if (!object) return null
  object.updateWorldMatrix(true, true)
  return out.setFromObject(object)
}
