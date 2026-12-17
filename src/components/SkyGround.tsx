import type { SkyGround as SkyGroundImpl } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useImperativeHandle } from 'react'
import { Color } from 'three/webgpu'
import type { ColorRepresentation, Material } from 'three/webgpu'
import { useSkyContext } from '../context.js'
import { groundSegmentsFor, groundSizeFor } from '../internal/ground.js'
import { useApply, useOwned } from '../internal/useOwned.js'
import { useVersion } from '../internal/useVersion.js'
import type { SkyGroundOptions } from '../types.js'

export interface SkyGroundProps {
  /**
   * `'plane'`: a flat square at y = 0, for ground-level scenes. `'sphere'`: a
   * planet-sized sphere tangent at y = 0, sized from the atmosphere's
   * `bottomRadius`, for high-altitude views. Default `'plane'`.
   */
  mode?: 'plane' | 'sphere'
  /**
   * Plane edge length (m). Default: four times the camera's `far` (read when
   * the ground is built), clamped to 2–200 km. A bigger plane reaches further
   * but needs more segments for the same tile size.
   */
  size?: number
  /**
   * Plane segments per side. Default: ~40 m tiles (`size / 40`), at most 256.
   * Huge untessellated triangles flicker against objects near y = 0 with a
   * small camera `near`; raise it if a large plane still does.
   */
  segments?: number
  /** Sphere radius (m). Default: the planet's radius. */
  radius?: number | null
  widthSegments?: number
  heightSegments?: number
  /** Ground colour. */
  color?: ColorRepresentation
  roughness?: number
  metalness?: number
  /** Your own material instead of the built-in one. Compared by identity. */
  material?: Material | null
  /** Mirror floor (plane mode only). */
  reflective?: boolean
  /** Reflection blur (reflective only). */
  blur?: number
  /** Options for three's `reflector()` node. Compared by value. */
  reflectorOptions?: SkyGroundOptions['reflectorOptions']
  /** Default `true`. */
  receiveShadow?: boolean
  /** Default `true`. */
  visible?: boolean
  ref?: Ref<SkyGroundImpl>
}

/** Grounds built with a caller-owned material, which must survive their disposal. */
const callerMaterial = new WeakSet<SkyGroundImpl>()

/**
 * Ground mesh for sky scenes (`sky.createGround`): a plane, optionally
 * reflective, or a planet sphere. Every prop but `visible` and
 * `receiveShadow` is construction-time; a change rebuilds the mesh.
 */
export function SkyGround({
  mode,
  size,
  segments,
  radius,
  widthSegments,
  heightSegments,
  color,
  roughness,
  metalness,
  material,
  reflective,
  blur,
  reflectorOptions,
  receiveShadow = true,
  visible = true,
  ref,
}: SkyGroundProps) {
  const { sky } = useSkyContext('<SkyGround>')
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  // The camera only matters while it sizes the plane.
  const sizingCamera = mode !== 'sphere' && size === undefined ? camera : null
  const invalidate = useThree((s) => s.invalidate)
  const reflectorV = useVersion(reflectorOptions)
  const colorHex = color === undefined ? undefined : new Color(color).getHex()

  const ground = useOwned(
    () => {
      const plane = mode !== 'sphere'
      const planeSize = plane ? (size ?? groundSizeFor((sizingCamera as { far?: number } | null)?.far)) : size
      const options: SkyGroundOptions = {
        mode,
        size: planeSize,
        segments: plane ? (segments ?? groundSegmentsFor(planeSize!)) : segments,
        radius,
        widthSegments,
        heightSegments,
        color: colorHex,
        roughness,
        metalness,
        material,
        reflective,
        blur,
        reflectorOptions,
        receiveShadow,
      }
      // Leave unset options out so the vanilla defaults apply.
      for (const key of Object.keys(options) as (keyof SkyGroundOptions)[]) {
        if (options[key] === undefined) delete options[key]
      }
      const created = sky.createGround(options).attach(scene)
      if (material) callerMaterial.add(created)
      return created
    },
    (g) => {
      // `SkyGround.dispose()` frees its material; a material passed in stays the caller's.
      if (callerMaterial.has(g)) (g as { material: Material | undefined }).material = undefined
      g.dispose()
    },
    [
      sky,
      scene,
      sizingCamera,
      mode,
      size,
      segments,
      radius,
      widthSegments,
      heightSegments,
      colorHex,
      roughness,
      metalness,
      material,
      reflective,
      blur,
      reflectorV,
    ],
  )

  useImperativeHandle(ref, () => ground as SkyGroundImpl, [ground])

  useApply(
    ground,
    (g) => {
      g.mesh.receiveShadow = receiveShadow
      g.setVisible(visible)
      invalidate()
    },
    [receiveShadow, visible],
  )

  return null
}
