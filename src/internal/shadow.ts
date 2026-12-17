import { Box3, Vector3 } from 'three/webgpu'
import type { DirectionalLight, Object3D } from 'three/webgpu'
import type { ShadowCameraBounds, ShadowFitTarget } from '../types.js'

/** Shadow settings of a directional light helper. Unset fields fall back to `defaults`. */
export interface ShadowSettings {
  /** Shadow map size in texels (square). */
  mapSize?: number
  /** Depth bias, in normalized shadow-map depth: it scales with the frustum's depth range. */
  bias?: number
  normalBias?: number
  /** PCF soft-shadow radius. */
  radius?: number
  /**
   * Orthographic frustum. Ignored while `shadowFit` is set. Leave `near` and
   * `far` out to keep the depth range centred on the light's target, `depthRadius`
   * either side of it.
   */
  camera?: ShadowCameraBounds
  /**
   * Half the depth of the default frustum (m): it spans the target ± this along
   * the light ray, re-centred when the light moves. Default `100`.
   */
  depthRadius?: number
}

export interface ShadowDefaults {
  mapSize: number
  bias: number
  normalBias: number
  radius: number
  camera: ShadowCameraBounds
}

/**
 * The default frustum: ±50 m across. `near`/`far` are left out, so the depth
 * range follows the light ({@link fitShadowDepth}) instead of spanning the
 * whole 50 km from the light, where the bias would be ~20 m of world space.
 */
export const SHADOW_CAMERA_DEFAULTS: ShadowCameraBounds = {
  left: -50,
  right: 50,
  top: 50,
  bottom: -50,
}

/** Default half depth of the frustum around the target (m). */
export const SHADOW_DEPTH_RADIUS = 100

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
  cam.left = bounds.left ?? cam.left
  cam.right = bounds.right ?? cam.right
  cam.top = bounds.top ?? cam.top
  cam.bottom = bounds.bottom ?? cam.bottom
  cam.near = bounds.near ?? cam.near
  cam.far = bounds.far ?? cam.far
  cam.updateProjectionMatrix()
}

/** Whether `settings` leave the depth range to {@link fitShadowDepth}. */
export function hasAutoDepth(settings: ShadowSettings | undefined): boolean {
  return settings?.camera?.near === undefined && settings?.camera?.far === undefined
}

const _lightPos = new Vector3()
const _targetPos = new Vector3()

/**
 * Centre the shadow frustum's depth range on the light's target:
 * `near = d − radius`, `far = d + radius`, with `d` the light-to-target
 * distance. Keeps `shadow.bias` (normalized depth) a few centimetres of world
 * space instead of tens of metres.
 */
export function fitShadowDepth(light: DirectionalLight, radius = SHADOW_DEPTH_RADIUS): void {
  light.updateWorldMatrix(true, false)
  light.target.updateWorldMatrix(true, false)
  const d = light.getWorldPosition(_lightPos).distanceTo(light.target.getWorldPosition(_targetPos))
  const cam = light.shadow.camera
  cam.near = Math.max(0.1, d - radius)
  cam.far = Math.max(cam.near + 1, d + radius)
  cam.updateProjectionMatrix()
}

/** Options of {@link fitShadowToBox}. */
export interface ShadowFitOptions {
  /**
   * Height of the ground that receives the shadows (m). The fit is extended
   * along the light ray down to it, so shadows thrown beyond the box stay in
   * the frustum. `null` fits the box alone. Default `0`.
   */
  ground?: number | null
  /** Extra margin around the fitted frustum (m). Default `1`. */
  margin?: number
}

/**
 * The shallowest light elevation (sine) the ground extension follows. Below
 * it a shadow would be longer than ~57× its caster's height; the frustum stops
 * there rather than growing without bound as the light sets.
 */
const MIN_SIN_ELEVATION = Math.sin((1 * Math.PI) / 180)

const _corners = Array.from({ length: 16 }, () => new Vector3())
const _toLight = new Vector3()

/**
 * Fit the light's orthographic shadow frustum to `box` (world space), and to
 * where `box` throws its shadow on the ground at `options.ground`: each corner
 * above the ground is also projected along the light ray onto it.
 */
export function fitShadowToBox(light: DirectionalLight, box: Box3, options: ShadowFitOptions = {}): void {
  if (box.isEmpty()) return
  const { ground = 0, margin = 1 } = options
  light.updateWorldMatrix(true, false)
  light.target.updateWorldMatrix(true, false)
  light.shadow.updateMatrices(light)
  const cam = light.shadow.camera

  _toLight.subVectors(light.getWorldPosition(_lightPos), light.target.getWorldPosition(_targetPos)).normalize()
  const extend = ground !== null && _toLight.y > 0
  const sinElevation = Math.max(_toLight.y, MIN_SIN_ELEVATION)

  let count = 0
  for (let i = 0; i < 8; i++) {
    const c = _corners[count++].set(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z,
    )
    if (extend && c.y > ground) {
      // Walk away from the light until the ray meets the ground.
      _corners[count++].copy(c).addScaledVector(_toLight, -(c.y - ground) / sinElevation)
    }
  }

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (let i = 0; i < count; i++) {
    const c = _corners[i].applyMatrix4(cam.matrixWorldInverse)
    minX = Math.min(minX, c.x)
    maxX = Math.max(maxX, c.x)
    minY = Math.min(minY, c.y)
    maxY = Math.max(maxY, c.y)
    minZ = Math.min(minZ, c.z)
    maxZ = Math.max(maxZ, c.z)
  }
  cam.left = minX - margin
  cam.right = maxX + margin
  cam.bottom = minY - margin
  cam.top = maxY + margin
  cam.near = Math.max(0.1, -maxZ - margin)
  cam.far = -minZ + margin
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
