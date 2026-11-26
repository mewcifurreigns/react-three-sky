import { SkyHelper as SkyHelperImpl } from '@pmndrs/sky'
import type { Vector3 } from '@react-three/fiber'
import type { Ref } from 'react'
import { useImperativeHandle } from 'react'
import { useSkyContext } from '../context.js'
import { useOwned } from '../internal/useOwned.js'

export interface SkyHelperProps {
  /** Compass ring radius. Rebuilds the helper. Default `10`. */
  size?: number
  position?: Vector3
  visible?: boolean
  ref?: Ref<SkyHelperImpl>
}

/**
 * Debug compass: cardinal ticks (+Z north in red), a sun arrow and its
 * elevation arc, tracking the sun live. Placed where it is rendered.
 */
export function SkyHelper({ size, position, visible = true, ref }: SkyHelperProps) {
  const { sky } = useSkyContext('<SkyHelper>')
  const helper = useOwned(
    () => new SkyHelperImpl(sky, size === undefined ? undefined : { size }),
    (h) => h.dispose(),
    [sky, size],
  )

  useImperativeHandle(ref, () => helper as SkyHelperImpl, [helper])

  if (!helper) return null
  // Disposed by `useOwned`, not by R3F.
  return <primitive object={helper} position={position} visible={visible} dispose={null} />
}
