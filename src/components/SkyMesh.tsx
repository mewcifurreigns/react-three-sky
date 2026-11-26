import { useFrame, useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useImperativeHandle } from 'react'
import type { Camera, Mesh } from 'three/webgpu'
import { bakerOf, useSkyContext } from '../context.js'
import { useApply, useOwned } from '../internal/useOwned.js'

export interface SkyMeshProps {
  /**
   * Edge length of the sky box (m). It is kept centred on the camera and drawn
   * at the far plane, so it only has to fit inside the camera's far plane.
   * Default `450000`.
   */
  scale?: number
  /** Camera the box follows. Default: the canvas's default camera. */
  camera?: Camera
  /** Default `true`. */
  visible?: boolean
  ref?: Ref<Mesh>
}

/**
 * The sky drawn live in the scene (`sky.baker.createSkyMesh`) instead of the
 * baked cube: per-pixel Sky-View LUT sampling, drawn after opaque geometry.
 * Pair it with `<Sky background={false}>`. Its sun disc follows `<Sky sunDisc>`.
 * The box follows the camera, so it works from the ground to orbit.
 */
export function SkyMesh({ scale = 450000, camera, visible = true, ref }: SkyMeshProps) {
  const { sky } = useSkyContext('<SkyMesh>')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)

  const mesh = useOwned(
    () => {
      // `showSunDisc: false` leaves the disc uniform to `<Sky sunDisc>`.
      const created = bakerOf(sky).createSkyMesh({ scale, showSunDisc: false })
      scene.add(created)
      return created
    },
    (m) => {
      // Geometry and material are the baker's. The disc is ours to release.
      m.removeFromParent()
      if (sky.state === 'disposed') return
      const baker = bakerOf(sky)
      for (const disc of baker._liveSunDiscs) {
        if (disc.parent === m) {
          baker._liveSunDiscs.delete(disc)
          disc.dispose()
        }
      }
      sky._syncSunDiscAttachment()
    },
    [sky, scene],
  )

  useImperativeHandle(ref, () => mesh as Mesh, [mesh])

  useApply(
    mesh,
    (m) => {
      m.scale.setScalar(scale)
      m.visible = visible
      invalidate()
    },
    [scale, visible],
  )

  // The box is drawn in world space: keep the camera inside it.
  useFrame(
    (state) => {
      mesh?.position.copy((camera ?? state.camera).position)
    },
    { after: 'update', before: 'render' },
  )

  return null
}
