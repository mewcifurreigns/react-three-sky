import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { useRef } from 'react'
import type { Group } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Sky, SkyGround, SkySun } from 'react-three-sky'
import type { HazePolicy } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import type { SkyEffectsCompose } from 'react-three-sky/effects'
import { Ridge, Stage } from './Stage'

interface Args extends Omit<ComponentProps<typeof SkyEffects>, 'after'> {
  timeOfDay: number
  hazeStrength: number
  hazePolicy: HazePolicy
  apDistanceScale: number
  fogDensity: number
  fogFalloff: number
  /** Bloom through the `after` stage. */
  bloom: boolean
}

const withBloom: SkyEffectsCompose = (color) => color.add(bloom(color, 0.15, 0.4, 0.9))

function Scene({
  timeOfDay,
  hazeStrength,
  hazePolicy,
  apDistanceScale,
  fogDensity,
  fogFalloff,
  bloom,
  ...effects
}: Args) {
  const group = useRef<Group>(null)
  return (
    <Stage view="horizon" group={group}>
      <Sky
        timeOfDay={timeOfDay}
        hazeStrength={hazeStrength}
        hazePolicy={hazePolicy}
        apDistanceScale={apDistanceScale}
        fog={{ density: fogDensity, heightFalloff: fogFalloff }}>
        <SkySun shadowFit={group} />
        <SkyGround size={12000} color="#4d5a40" />
        <SkyEffects {...effects} after={bloom ? withBloom : undefined} />
      </Sky>
      <Ridge />
    </Stage>
  )
}

/**
 * The sky's post-processing on R3F's render pipeline: scene → `before` →
 * haze → fog → clouds → `after` → dither. Haze strength, policy, distance
 * scale and fog knobs are live `<Sky>` props; the `haze`, `fog` and `dither`
 * options rebuild the pipeline.
 */
const meta = {
  title: 'Effects/SkyEffects',
  component: SkyEffects,
  args: {
    timeOfDay: 17.2,
    haze: true,
    fog: false,
    dither: true,
    bloom: false,
    hazeStrength: 1,
    hazePolicy: 'auto',
    apDistanceScale: 1,
    fogDensity: 0.3,
    fogFalloff: 300,
  },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    haze: { control: 'object' },
    fog: { control: 'boolean' },
    dither: { control: 'boolean' },
    hazeStrength: { control: { type: 'range', min: 0, max: 3, step: 0.05 } },
    hazePolicy: { control: 'inline-radio', options: ['auto', 'ap', 'raymarch'] },
    apDistanceScale: { control: { type: 'range', min: 0, max: 8, step: 0.1 } },
    fogDensity: { control: { type: 'range', min: 0, max: 6, step: 0.05 } },
    fogFalloff: { control: { type: 'range', min: 10, max: 2000, step: 10 } },
    before: { table: { disable: true } },
    setup: { table: { disable: true } },
    persist: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: (args) => <Scene {...args} />,
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

/** Aerial-perspective haze on the distant ridge, dithered output. */
export const Haze: Story = {}

/** Sky-coloured exponential height fog after the haze. */
export const HeightFog: Story = { args: { fog: true, fogDensity: 1.2, timeOfDay: 7.5 } }

/** Light shafts: in-scatter hidden by the sun's shadow map is removed from the haze. */
export const LightShafts: Story = {
  args: { haze: { shadows: { samples: 32, maxDistance: 4000 } }, timeOfDay: 18.4, hazeStrength: 2 },
}

/** More haze per metre (Unreal `AerialPerspectiveViewDistanceScale`). */
export const DistanceScale: Story = { args: { apDistanceScale: 4 } }

/** Bloom on the hazed image through the `after` stage. */
export const Bloom: Story = { args: { bloom: true, timeOfDay: 18.9 } }

/** Without dithering: compare the dusk gradient for contour bands. */
export const NoDither: Story = { args: { dither: false, timeOfDay: 19.6 } }
