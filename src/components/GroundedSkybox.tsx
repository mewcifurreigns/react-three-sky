import type { GroundedSkybox as GroundedSkyboxImpl } from '@pmndrs/sky'
import { useFrame, useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useImperativeHandle } from 'react'
import type { Camera, Material } from 'three/webgpu'
import { useSkyContext } from '../context.js'
import { useApply, useOwned } from '../internal/useOwned.js'
import type { GroundedSkyboxOptions } from '../types.js'

export interface GroundedSkyboxProps {
  /** Camera-eye height above the projected floor. Default `4`. */
  height?: number
  /** Dome radius; must exceed the camera's working range. Default `200`. */
  radius?: number
  /** Sphere tessellation. Default `128`. */
  resolution?: number
  /** Mirror the sky on the floor ("wet pavement"). Default `false`. */
  reflective?: boolean
  /** Camera the dome follows. Default: the canvas's default camera. */
  camera?: Camera
  /** Default `true`. */
  visible?: boolean
  ref?: Ref<GroundedSkyboxImpl>
}

/**
 * Ground-projected sky cube (`sky.createGroundedSkybox`): the cube's lower
 * hemisphere projected onto a floor at y = 0 that follows the camera. Every
 * shape prop is construction-time; a change rebuilds the mesh.
 */
export function GroundedSkybox({
  height,
  radius,
  resolution,
  reflective,
  camera,
  visible = true,
  ref,
}: GroundedSkyboxProps) {
  const { sky } = useSkyContext('<GroundedSkybox>')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)

  const skybox = useOwned(
    () => {
      const options: GroundedSkyboxOptions = {}
      if (height !== undefined) options.height = height
      if (radius !== undefined) options.radius = radius
      if (resolution !== undefined) options.resolution = resolution
      if (reflective !== undefined) options.reflective = reflective
      const mesh = sky.createGroundedSkybox(options)
      scene.add(mesh)
      return mesh
    },
    (mesh) => {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      // The cube texture it samples belongs to the sky.
      ;(mesh.material as Material).dispose()
    },
    [sky, scene, height, radius, resolution, reflective],
  )

  useImperativeHandle(ref, () => skybox as GroundedSkyboxImpl, [skybox])

  useApply(
    skybox,
    (mesh) => {
      mesh.visible = visible
      invalidate()
    },
    [visible],
  )

  useFrame(
    (state) => {
      skybox?.followCamera(camera ?? state.camera)
    },
    { after: 'update', before: 'render' },
  )

  return null
}
