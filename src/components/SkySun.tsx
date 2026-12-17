import type { SkySun as SkySunImpl } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useCallback, useEffect, useImperativeHandle } from 'react'
import { Color } from 'three/webgpu'
import type { ColorRepresentation, Object3D } from 'three/webgpu'
import { bakerOf, useSkyContext } from '../context.js'
import { SHADOW_CAMERA_DEFAULTS } from '../internal/shadow.js'
import type { ShadowDefaults, ShadowSettings } from '../internal/shadow.js'
import { useApply, useOwned } from '../internal/useOwned.js'
import { useShadowFrustum } from '../internal/useShadowFrustum.js'
import type { ShadowFitTarget } from '../types.js'

export interface SkySunProps {
  /**
   * Requested daytime intensity. Default `4`; with `physical` it is a
   * multiplier on the sky-derived illuminance instead, default `1`.
   */
  intensity?: number
  /** Base light colour, multiplied by the sky's sun colour. Default white. */
  color?: ColorRepresentation
  /** Derive intensity and tint from the sky (`exposure × T(sun)`). Default `false`. */
  physical?: boolean
  /** Fade the light out as the sun's disc sets. Default `true`. */
  horizonFade?: boolean
  /** Distance of the light from its target along the sun ray. Default `50000`. */
  distance?: number
  /** Light target. Construction: a change rebuilds the helper. Default: a new object at the origin. */
  target?: Object3D
  /** Default `true`. */
  castShadow?: boolean
  /**
   * Shadow map and frustum. Defaults: 2048 px, bias −0.0001, normal bias 0.05,
   * radius 1, ±50 m across and ±100 m deep around the target (`shadow.depthRadius`).
   */
  shadow?: ShadowSettings
  /**
   * Fit the shadow frustum to this object (its world bounds), box or ref,
   * re-fitted on every sun move. Leave out to use `shadow.camera`. The fit is
   * extended along the sun ray down to `shadowFitGround`, so shadows cast onto
   * the ground beside it are kept; any other receivers must be inside it.
   */
  shadowFit?: ShadowFitTarget
  /**
   * Height (m) of the ground that `shadowFit` shadows land on. `null` fits the
   * casters alone. Default `0`.
   */
  shadowFitGround?: number | null
  /** Receives the vanilla `SkySun` (light in `.light`, disc in `.disc`). */
  ref?: Ref<SkySunImpl>
}

const SUN_SHADOW_DEFAULTS: ShadowDefaults = {
  mapSize: 2048,
  bias: -0.0001,
  normalBias: 0.05,
  radius: 1,
  camera: SHADOW_CAMERA_DEFAULTS,
}

/**
 * A directional light that tracks the sky's sun (`sky.createSun`), attached to
 * the scene. With it in the scene the sun disc rides on the light. The latest
 * mounted `<SkySun>` is what `<SkyEffects haze={{ shadows: true }}>` uses.
 */
export function SkySun({
  intensity,
  color = 0xffffff,
  physical = false,
  horizonFade = true,
  distance = 50000,
  target,
  castShadow = true,
  shadow,
  shadowFit,
  shadowFitGround,
  ref,
}: SkySunProps) {
  const { sky, suns } = useSkyContext('<SkySun>')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)

  const sun = useOwned(
    () =>
      sky
        .createSun({ color: new Color(color).getHex(), physical, intensity, horizonFade, distance, target, castShadow })
        .attach(scene),
    (s) => s.dispose(),
    [sky, scene, target],
  )

  useImperativeHandle(ref, () => sun as SkySunImpl, [sun])

  useEffect(() => (sun ? suns.add(sun) : undefined), [sun, suns])

  // Physical mode first: switching it changes what `intensity` means.
  useApply(sun, (s) => s.setPhysical(physical), [physical])
  useApply(
    sun,
    (s) => {
      s.setIntensity(intensity ?? (physical ? 1 : 4))
      invalidate()
    },
    [intensity, physical],
  )
  useApply(
    sun,
    (s) => {
      s.setColor(color)
      invalidate()
    },
    [color],
  )
  useApply(sun, (s) => s.setHorizonFade(horizonFade), [horizonFade])
  useApply(sun, (s) => s.setDistance(distance), [distance])
  useApply(
    sun,
    (s) => {
      s.castShadow = castShadow
      invalidate()
    },
    [castShadow],
  )

  // Registered after the sun's own listener, so the light is already placed.
  const subscribe = useCallback((fn: () => void) => bakerOf(sky).addSunListener(fn), [sky])
  useShadowFrustum(sun?.light ?? null, {
    shadow,
    shadowFit,
    shadowFitGround,
    defaults: SUN_SHADOW_DEFAULTS,
    subscribe,
    deps: [distance],
    invalidate,
  })

  return null
}
