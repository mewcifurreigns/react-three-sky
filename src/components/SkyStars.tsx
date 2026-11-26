import type { SkyNight, StarCatalog } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useEffect, useImperativeHandle, useState } from 'react'
import type { Texture } from 'three/webgpu'
import { useSkyContext } from '../context.js'

export interface SkyStarsProps {
  /** Procedural stars on top of the named bright stars. Rebuilds the buffers. Default `9000`. */
  count?: number
  /** Procedural seed. Rebuilds the buffers. */
  seed?: number
  /** Your own catalog instead of the procedural one. Rebuilds the buffers. */
  catalog?: StarCatalog
  /** Brightness multiplier. Default `1`. */
  intensity?: number
  /** PSF σ in CSS pixels. Default `0.7`. */
  size?: number
  /** Exponent on flux: `1` = physical magnitude ratios. Default `0.75`. */
  magnitudeContrast?: number
  /** Star : sky luminance ratio at the midpoint of the twilight fade. Default `40`. */
  contrast?: number
  /** Scintillation depth `0..1`. Default `0.25`. */
  twinkle?: number
  /** Milky Way glow intensity; `0` hides it. Default `0.25`. */
  milkyWay?: number
  /** Glow : sky ratio at the midpoint of the Milky Way's fade. Default `20`. */
  milkyWayContrast?: number
  /** All-sky map in galactic coordinates instead of the procedural one. Stays yours to dispose. */
  milkyWayTexture?: Texture | null
  /** Receives the `SkyNight` controller. */
  ref?: Ref<SkyNight>
}

/**
 * Night sky: pixel-sharp star sprites in the scene and the Milky Way baked
 * into the sky cube (`sky.enableStars`). Oriented from the sky's time, date,
 * latitude and north. Unmounting hides both (`sky.disableStars`).
 */
export function SkyStars({
  count = 9000,
  seed,
  catalog,
  intensity = 1,
  size = 0.7,
  magnitudeContrast = 0.75,
  contrast = 40,
  twinkle = 0.25,
  milkyWay = 0.25,
  milkyWayContrast = 20,
  milkyWayTexture = null,
  ref,
}: SkyStarsProps) {
  const { sky } = useSkyContext('<SkyStars>')
  const invalidate = useThree((s) => s.invalidate)
  const [night, setNight] = useState<SkyNight | null>(null)

  // On and off with the component. `enableStars` runs synchronously up to its
  // return, so `sky.stars` exists right after the call.
  useEffect(() => {
    // A texture given up front skips generating the procedural map.
    void sky.enableStars(milkyWayTexture ? { count, seed, catalog, milkyWayTexture } : { count, seed, catalog })
    setNight(sky.stars)
    invalidate()
    return () => {
      sky.disableStars()
      setNight(null)
      invalidate()
    }
    // Options are applied in place below; this effect only owns on/off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, invalidate])

  useImperativeHandle(ref, () => night as SkyNight, [night])

  // In-place update; `count`, `seed` and `catalog` rebuild the star buffers
  // only when they actually change.
  useEffect(() => {
    if (!night) return
    void sky.enableStars({
      count,
      seed,
      catalog,
      intensity,
      size,
      magnitudeContrast,
      contrast,
      twinkle,
      milkyWay,
      milkyWayContrast,
    })
    invalidate()
  }, [
    sky,
    night,
    count,
    seed,
    catalog,
    intensity,
    size,
    magnitudeContrast,
    contrast,
    twinkle,
    milkyWay,
    milkyWayContrast,
    invalidate,
  ])

  // Swapped only when it differs from what is bound: re-binding the
  // procedural map would dispose and regenerate it.
  useEffect(() => {
    if (!night) return
    const bound = milkyWayTexture ? night.milkyWayTexture === milkyWayTexture : night._ownsMilkyWayTexture
    if (!bound) {
      night.setMilkyWayTexture(milkyWayTexture)
      invalidate()
    }
  }, [night, milkyWayTexture, invalidate])

  return null
}
