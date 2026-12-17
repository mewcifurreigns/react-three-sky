import type { SkyMoonlight as SkyMoonlightImpl } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useCallback, useEffect, useImperativeHandle } from 'react'
import { Color } from 'three/webgpu'
import type { ColorRepresentation, Object3D, Vector3 } from 'three/webgpu'
import { useSkyContext } from '../context.js'
import { SHADOW_CAMERA_DEFAULTS } from '../internal/shadow.js'
import type { ShadowDefaults, ShadowSettings } from '../internal/shadow.js'
import { useApply, useOwned } from '../internal/useOwned.js'
import { useShadowFrustum } from '../internal/useShadowFrustum.js'
import { useVersion } from '../internal/useVersion.js'
import type { ShadowFitTarget } from '../types.js'
import type { CelestialDirection } from './SkyMoon.js'

export interface SkyMoonlightProps {
  /** Overall artistic strength. Default `1`. */
  intensity?: number
  /** Directional-light strength at full moon and full night. Default `1.2`. */
  moonIntensity?: number
  /** Hemisphere fill at full moon. Default `0.65`. */
  ambientIntensity?: number
  /** Fraction of the fill kept with no visible moon, `0..1`. Default `0.15`. */
  moonlessFloor?: number
  /** Night sky fill strength. Default `1`. */
  skyBrightness?: number
  /**
   * Install a night grade while mounted (the previous grade comes back on
   * unmount). Don't combine with `<Sky grade>`: both assign the grade.
   * Construction: a change rebuilds. Default `true`.
   */
  skyFill?: boolean
  /** Lunar phase: `0` new, `0.5` full. Default `0.5`. */
  phase?: number
  /** Manual placement; without it the moon follows the sun. */
  direction?: CelestialDirection
  /** Moon light colour. Default `0xb0c8e0`. */
  color?: ColorRepresentation
  /** Default `50000`. */
  distance?: number
  /** Construction: a change rebuilds. */
  target?: Object3D
  /** Default `true`. */
  daylightFade?: boolean
  /** Default `true`. */
  showDisc?: boolean
  /** Default `3`. */
  discIntensity?: number
  /** Radians. Default `0.00935`. */
  discAngularDiameter?: number
  /** Construction: a change rebuilds. */
  discColor?: ColorRepresentation | Vector3
  /** Default `true`. */
  castShadow?: boolean
  /**
   * Defaults: 1024 px, bias −0.0001, normal bias 0.05, radius 1, ±50 m across
   * and ±100 m deep around the target (`shadow.depthRadius`).
   */
  shadow?: ShadowSettings
  /**
   * Fit the moon's shadow frustum to this object, box or ref (kept fitted as
   * the moon moves). It should hold the casters; the ground they shadow is
   * covered by `shadowFitGround`, other receivers must be inside it.
   */
  shadowFit?: ShadowFitTarget
  /**
   * Height (m) of the ground that `shadowFit` shadows land on: the fit is
   * extended along the light ray down to it. `null` fits the casters alone.
   * Default `0`.
   */
  shadowFitGround?: number | null
  ref?: Ref<SkyMoonlightImpl>
}

const MOON_SHADOW_DEFAULTS: ShadowDefaults = {
  mapSize: 1024,
  bias: -0.0001,
  normalBias: 0.05,
  radius: 1,
  camera: SHADOW_CAMERA_DEFAULTS,
}

/**
 * Artistic night (`sky.createMoonlight`): a phase-lit moon with shadows, a
 * hemisphere fill and a blue sky fill grade, faded in as the sun goes down.
 */
export function SkyMoonlight({
  intensity = 1,
  moonIntensity = 1.2,
  ambientIntensity = 0.65,
  moonlessFloor = 0.15,
  skyBrightness = 1,
  skyFill = true,
  phase = 0.5,
  direction,
  color = 0xb0c8e0,
  distance = 50000,
  target,
  daylightFade = true,
  showDisc = true,
  discIntensity = 3,
  discAngularDiameter = 0.00935,
  discColor,
  castShadow = true,
  shadow,
  shadowFit,
  shadowFitGround,
  ref,
}: SkyMoonlightProps) {
  const { sky } = useSkyContext('<SkyMoonlight>')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const discColorV = useVersion(discColor)

  const moonlight = useOwned(
    () =>
      sky
        .createMoonlight({
          intensity,
          moonIntensity,
          ambientIntensity,
          moonlessFloor,
          skyBrightness,
          skyFill,
          phase,
          color: new Color(color).getHex(),
          distance,
          target,
          daylightFade,
          showDisc,
          discIntensity,
          discAngularDiameter,
          discColor:
            discColor === undefined
              ? null
              : typeof discColor === 'object' && 'isVector3' in discColor
                ? discColor
                : new Color(discColor),
          castShadow,
        })
        .attach(scene),
    (m) => m.dispose(),
    [sky, scene, skyFill, target, discColorV],
  )

  useImperativeHandle(ref, () => moonlight as SkyMoonlightImpl, [moonlight])

  const directionV = useVersion(direction)

  useApply(moonlight, (m) => m.setIntensity(intensity), [intensity])
  useApply(moonlight, (m) => m.setMoonIntensity(moonIntensity), [moonIntensity])
  useApply(moonlight, (m) => m.setAmbientIntensity(ambientIntensity), [ambientIntensity])
  useApply(moonlight, (m) => m.setMoonlessFloor(moonlessFloor), [moonlessFloor])
  useApply(moonlight, (m) => m.setSkyBrightness(skyBrightness), [skyBrightness])
  useApply(moonlight, (m) => m.setPhase(phase), [phase])
  useApply(
    moonlight,
    (m) => {
      if (direction) m.setDirection(direction)
      else m.setFollowSun(true)
    },
    [directionV],
  )
  useApply(moonlight, (m) => m.moon.color.set(color), [color])
  useApply(moonlight, (m) => m.moon.setDistance(distance), [distance])
  useApply(moonlight, (m) => m.moon.setDaylightFade(daylightFade), [daylightFade])
  useApply(moonlight, (m) => m.moon.setDiscVisible(showDisc), [showDisc])
  useApply(moonlight, (m) => m.moon.setDiscIntensity(discIntensity), [discIntensity])
  useApply(moonlight, (m) => m.moon.setDiscAngularDiameter(discAngularDiameter), [discAngularDiameter])
  useApply(moonlight, (m) => (m.moon.castShadow = castShadow), [castShadow])

  // Fitted here rather than with the vanilla `fitShadowToBox`, which would
  // re-apply its own (unextended) fit on every sync.
  const subscribe = useCallback(
    (fn: () => void) => (moonlight ? moonlight.moon.addChangeListener(fn) : () => {}),
    [moonlight],
  )
  useShadowFrustum(moonlight?.moon.light ?? null, {
    shadow,
    shadowFit,
    shadowFitGround,
    defaults: MOON_SHADOW_DEFAULTS,
    subscribe,
    deps: [],
    invalidate,
  })

  useEffect(() => {
    if (moonlight) invalidate()
  })

  return null
}
