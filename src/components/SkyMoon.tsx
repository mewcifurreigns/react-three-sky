import type { SkyMoon as SkyMoonImpl } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useEffect, useImperativeHandle, useMemo } from 'react'
import { Box3, Color } from 'three/webgpu'
import type { ColorRepresentation, Object3D, Vector3 } from 'three/webgpu'
import { useSkyContext } from '../context.js'
import { applyShadow, resolveFitBox, SHADOW_CAMERA_DEFAULTS } from '../internal/shadow.js'
import type { ShadowSettings } from '../internal/shadow.js'
import { useApply, useOwned } from '../internal/useOwned.js'
import { useVersion } from '../internal/useVersion.js'
import type { ShadowFitTarget } from '../types.js'

/** Compass placement in degrees; `azimuth` is clockwise from the sky's `north`. */
export interface CelestialDirection {
  elevation: number
  azimuth: number
}

export interface SkyMoonProps {
  /** Light intensity before the horizon fade. Default `0.15`. */
  intensity?: number
  /** Light colour. Default `0xb0c8e0`. */
  color?: ColorRepresentation
  /** Distance of the light from its target. Default `50000`. */
  distance?: number
  /** Light target. Construction: a change rebuilds the helper. */
  target?: Object3D
  /** Lunar phase: `0` new, `0.5` full, wraps modulo 1. Default `0.5`. */
  phase?: number
  /** Crescent mask, phase-scaled light and the camera's local horizon. Default `false`. */
  phaseLighting?: boolean
  /** Wash the disc into the sky in daylight and haze. Default `true`. */
  daylightFade?: boolean
  /**
   * Manual placement. While set the moon stays here and turns with `north`;
   * without it the moon follows the sun (anti-sun rotated by `phase`).
   */
  direction?: CelestialDirection
  /** Show the moon disc. Default `true`. */
  showDisc?: boolean
  /** Disc radiance multiplier. Default `1`. */
  discIntensity?: number
  /** Disc angular diameter, radians. Default `0.00935` (~0.535°). */
  discAngularDiameter?: number
  /** Disc tint. Construction: a change rebuilds. Default: the built-in cool white. */
  discColor?: ColorRepresentation | Vector3
  /** Default `false`. */
  castShadow?: boolean
  /** Defaults: 1024 px, bias −0.0001, normal bias 0.05, radius 1, ±50 m. */
  shadow?: ShadowSettings
  /** Fit the shadow frustum to this object, box or ref; re-fitted when the moon moves. */
  shadowFit?: ShadowFitTarget
  ref?: Ref<SkyMoonImpl>
}

const MOON_SHADOW_DEFAULTS = {
  mapSize: 1024,
  bias: -0.0001,
  normalBias: 0.05,
  radius: 1,
  camera: SHADOW_CAMERA_DEFAULTS,
}

/** Moonlight: a directional light and disc placed from the sun and `phase` (`sky.createMoon`). */
export function SkyMoon({
  intensity = 0.15,
  color = 0xb0c8e0,
  distance = 50000,
  target,
  phase = 0.5,
  phaseLighting = false,
  daylightFade = true,
  direction,
  showDisc = true,
  discIntensity = 1,
  discAngularDiameter = 0.00935,
  discColor,
  castShadow = false,
  shadow,
  shadowFit,
  ref,
}: SkyMoonProps) {
  const { sky } = useSkyContext('<SkyMoon>')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const discColorV = useVersion(discColor)

  const moon = useOwned(
    () =>
      sky
        .createMoon({
          intensity,
          color: new Color(color).getHex(),
          distance,
          target,
          phase,
          phaseLighting,
          daylightFade,
          showDisc,
          discIntensity,
          discAngularDiameter,
          discColor: discColor === undefined ? null : toDiscColor(discColor),
          castShadow,
        })
        .attach(scene),
    (m) => m.dispose(),
    [sky, scene, target, discColorV],
  )

  useImperativeHandle(ref, () => moon as SkyMoonImpl, [moon])

  const directionV = useVersion(direction)
  const shadowV = useVersion(shadow)
  const fitBox = useMemo(() => new Box3(), [])

  useApply(moon, (m) => m.setIntensity(intensity), [intensity])
  useApply(moon, (m) => m.color.set(color), [color])
  useApply(moon, (m) => m.setDistance(distance), [distance])
  useApply(moon, (m) => m.setPhaseLighting(phaseLighting), [phaseLighting])
  // Phase before placement: following the sun uses it.
  useApply(moon, (m) => m.setPhase(phase), [phase])
  useApply(
    moon,
    (m) => {
      if (direction) m.setDirection(direction)
      else m.setFollowSun(true)
      invalidate()
    },
    [directionV],
  )
  useApply(moon, (m) => m.setDaylightFade(daylightFade), [daylightFade])
  useApply(moon, (m) => m.setDiscVisible(showDisc), [showDisc])
  useApply(moon, (m) => m.setDiscIntensity(discIntensity), [discIntensity])
  useApply(moon, (m) => m.setDiscAngularDiameter(discAngularDiameter), [discAngularDiameter])
  useApply(moon, (m) => (m.castShadow = castShadow), [castShadow])
  useApply(
    moon,
    (m) => {
      applyShadow(m.light, shadow ?? {}, MOON_SHADOW_DEFAULTS)
      invalidate()
    },
    [shadowV],
  )

  // Every applied change can move or dim the moon; one more frame shows it.
  useEffect(() => {
    if (moon) invalidate()
  })

  useEffect(() => {
    if (!moon || !shadowFit) return
    const fit = () => {
      const box = resolveFitBox(shadowFit, fitBox)
      if (box && !box.isEmpty()) moon.fitShadowToBox(box)
    }
    fit()
    const unsubscribe = moon.addChangeListener(fit)
    return () => {
      unsubscribe()
    }
  }, [moon, shadowFit, shadowV, directionV, fitBox])

  return null
}

function toDiscColor(value: ColorRepresentation | Vector3): Color | Vector3 {
  if (typeof value === 'object' && 'isVector3' in value && value.isVector3) return value
  return new Color(value as ColorRepresentation)
}
