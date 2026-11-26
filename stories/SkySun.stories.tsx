import type { Meta, StoryObj } from '@storybook/react-vite'
import { useRef } from 'react'
import type { ComponentProps } from 'react'
import type { Group } from 'three/webgpu'
import { Sky, SkyGround, SkySun } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkySun> & { timeOfDay: number }

function Scene({ timeOfDay, ...sun }: Args) {
  const group = useRef<Group>(null)
  return (
    <Stage group={group}>
      <Sky timeOfDay={timeOfDay}>
        <SkySun {...sun} shadowFit={group} />
        <SkyGround size={400} color="#55604a" />
        <SkyEffects />
      </Sky>
    </Stage>
  )
}

/** A directional light on the sky's sun. The shadow frustum is fitted to the props on every sun move. */
const meta = {
  title: 'Lighting/SkySun',
  component: SkySun,
  args: { timeOfDay: 16, intensity: 4, physical: false, horizonFade: true, castShadow: true, color: '#ffffff' },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    intensity: { control: { type: 'range', min: 0, max: 10, step: 0.1 } },
    color: { control: 'color' },
    distance: { control: 'number' },
    shadow: { control: 'object' },
    target: { table: { disable: true } },
    shadowFit: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: (args) => <Scene {...args} />,
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** Intensity and tint from the sky (exposure × transmittance); `intensity` becomes a multiplier. */
export const Physical: Story = { args: { physical: true, intensity: 1 } }

/** Long evening shadows with a larger, softer map. */
export const LowSun: Story = { args: { timeOfDay: 18.6, shadow: { mapSize: 4096, radius: 2 } } }

/** `horizonFade` dims the light as the disc sets. */
export const Sunset: Story = { args: { timeOfDay: 19.1 } }
