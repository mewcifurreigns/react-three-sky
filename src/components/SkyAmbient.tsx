import type { ColorInput, SkyAmbient as SkyAmbientImpl } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import type { Ref } from 'react'
import { useImperativeHandle } from 'react'
import { useSkyContext } from '../context.js'
import { useApply, useOwned } from '../internal/useOwned.js'
import { useVersion } from '../internal/useVersion.js'

export interface SkyAmbientProps {
  /** Night light from above. Default `'#7088c0'`. */
  color?: ColorInput
  /** Night light from below. Default `'#121a2c'`. */
  groundColor?: ColorInput
  /** Night intensity. Default `1`. */
  intensity?: number
  /** Daytime light from above. Default white. */
  dayColor?: ColorInput
  /** Daytime light from below. Default `'#6b6b6b'`. */
  dayGroundColor?: ColorInput
  /** Daytime intensity. Default `0`: the sky's IBL lights the day. */
  dayIntensity?: number
  /** Sun elevation (degrees) at and below which the night values hold. Default `-6`. */
  nightBelow?: number
  /** Sun elevation (degrees) at and above which the day values hold. Default `3`. */
  dayAbove?: number
  /** Follow the grade's keyframed ambient when the grade has one. Default `true`. */
  followGrade?: boolean
  ref?: Ref<SkyAmbientImpl>
}

/** Night fill: a hemisphere light that fades in as the sun sets (`sky.createAmbient`). */
export function SkyAmbient({
  color = '#7088c0',
  groundColor = '#121a2c',
  intensity = 1,
  dayColor = '#ffffff',
  dayGroundColor = '#6b6b6b',
  dayIntensity = 0,
  nightBelow = -6,
  dayAbove = 3,
  followGrade = true,
  ref,
}: SkyAmbientProps) {
  const { sky } = useSkyContext('<SkyAmbient>')
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)

  const ambient = useOwned(
    () =>
      sky
        .createAmbient({
          color,
          groundColor,
          intensity,
          dayColor,
          dayGroundColor,
          dayIntensity,
          nightBelow,
          dayAbove,
          followGrade,
        })
        .attach(scene),
    (a) => a.dispose(),
    [sky, scene],
  )

  useImperativeHandle(ref, () => ambient as SkyAmbientImpl, [ambient])

  const nightV = useVersion([color, groundColor])
  const dayV = useVersion([dayColor, dayGroundColor])

  useApply(
    ambient,
    (a) => {
      a.setNight({ color, groundColor, intensity })
      invalidate()
    },
    [nightV, intensity],
  )
  useApply(
    ambient,
    (a) => {
      a.setDay({ color: dayColor, groundColor: dayGroundColor, intensity: dayIntensity })
      invalidate()
    },
    [dayV, dayIntensity],
  )
  useApply(
    ambient,
    (a) => {
      a.setFade(nightBelow, dayAbove)
      invalidate()
    },
    [nightBelow, dayAbove],
  )
  useApply(
    ambient,
    (a) => {
      a.setFollowGrade(followGrade)
      invalidate()
    },
    [followGrade],
  )

  return null
}
