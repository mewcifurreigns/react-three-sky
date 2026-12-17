import { useEffect, useMemo } from 'react'
import { Box3 } from 'three/webgpu'
import type { DirectionalLight } from 'three/webgpu'
import type { ShadowFitTarget } from '../types.js'
import { applyShadow, fitShadowDepth, fitShadowToBox, hasAutoDepth, resolveFitBox } from './shadow.js'
import type { ShadowDefaults, ShadowSettings } from './shadow.js'
import { useVersion } from './useVersion.js'

export interface ShadowFrustumOptions {
  shadow: ShadowSettings | undefined
  shadowFit: ShadowFitTarget | undefined
  /** Ground height for `shadowFit` (see `ShadowFitOptions.ground`). */
  shadowFitGround: number | null | undefined
  defaults: ShadowDefaults
  /** Calls `fn` after every move of the light; returns an unsubscribe. */
  subscribe: (fn: () => void) => () => void
  /** Inputs that move the light without a `subscribe` event (the sun's `distance`). */
  deps: readonly unknown[]
  invalidate: () => void
}

/**
 * Keep a helper's directional-light shadow in shape: write `shadow`, then on
 * every light move either fit the frustum to `shadowFit` (extended to the
 * ground) or, by default, re-centre its depth range on the target.
 */
export function useShadowFrustum(light: DirectionalLight | null, options: ShadowFrustumOptions): void {
  const { shadow, shadowFit, shadowFitGround, defaults, subscribe, deps, invalidate } = options
  const shadowV = useVersion(shadow)
  const fitBox = useMemo(() => new Box3(), [])

  useEffect(() => {
    if (!light) return
    applyShadow(light, shadow ?? {}, defaults)
    const autoDepth = hasAutoDepth(shadow)
    if (!shadowFit && !autoDepth) {
      invalidate()
      return
    }
    const update = () => {
      if (shadowFit) {
        const box = resolveFitBox(shadowFit, fitBox)
        if (box && !box.isEmpty()) fitShadowToBox(light, box, { ground: shadowFitGround })
      } else {
        fitShadowDepth(light, shadow?.depthRadius)
      }
    }
    update()
    invalidate()
    return subscribe(update)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [light, shadowV, shadowFit, shadowFitGround, defaults, subscribe, fitBox, invalidate, ...deps])
}
