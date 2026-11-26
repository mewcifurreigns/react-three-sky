import { useFrame, useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useEffect, useImperativeHandle, useMemo } from 'react'
import { useSkyContext } from '../context.js'
import { useVersion } from '../internal/useVersion.js'
import { CLOUD_BUILD_DEFAULTS, CLOUD_DEFAULTS, CloudLayer } from './CloudLayer.js'
import type { CloudBuildOptions, CloudLayerOptions } from './CloudLayer.js'

export interface SkyCloudsProps extends CloudLayerOptions, CloudBuildOptions {
  /** Receives the `CloudLayer` (its uniforms and `set()`). */
  ref?: Ref<CloudLayer>
}

/**
 * Volumetric clouds: one layer between `bottom` and `top`, lit by the sky's
 * sun, skylight and atmosphere. Rendered by `<SkyEffects>` (after haze and
 * fog, with their own aerial perspective), so both must be inside the same
 * `<Sky>`.
 *
 * Every prop except `steps`, `lightSteps`, `resolution` and `temporal` is
 * live; those four rebuild the effect. Works on flat ground and in planet
 * mode (`<Sky planetCenter>`), from below, inside and above the layer.
 */
export function SkyClouds({ ref, steps, lightSteps, resolution, temporal, ...options }: SkyCloudsProps) {
  const { sky, clouds, frame } = useSkyContext('<SkyClouds>')
  const invalidate = useThree((s) => s.invalidate)

  // One layer per sky; its uniforms outlive prop changes.
  const layer = useMemo(() => {
    void sky
    return new CloudLayer()
  }, [sky])
  useImperativeHandle(ref, () => layer, [layer])

  const optionsVersion = useVersion(options)
  useEffect(() => {
    layer.set({ ...CLOUD_DEFAULTS, ...withoutUndefined(options) })
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, optionsVersion, invalidate])

  const build = useMemo<Required<CloudBuildOptions>>(
    () => ({
      steps: steps ?? CLOUD_BUILD_DEFAULTS.steps,
      lightSteps: lightSteps ?? CLOUD_BUILD_DEFAULTS.lightSteps,
      resolution: resolution ?? CLOUD_BUILD_DEFAULTS.resolution,
      temporal: temporal ?? CLOUD_BUILD_DEFAULTS.temporal,
    }),
    [steps, lightSteps, resolution, temporal],
  )

  useEffect(() => {
    const entry = { layer, build }
    clouds.set(entry)
    return () => {
      if (clouds.get() === entry) clouds.set(null)
    }
  }, [clouds, layer, build])

  // Wind keeps the clouds moving: a demand frameloop needs frames for that.
  useFrame(
    (state) => {
      layer.planetCenter = frame.planetCenter
      state.invalidate()
    },
    { after: 'update', before: 'render' },
  )

  return null
}

function withoutUndefined(options: CloudLayerOptions): CloudLayerOptions {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(options)) if (value !== undefined) out[key] = value
  return out as CloudLayerOptions
}
