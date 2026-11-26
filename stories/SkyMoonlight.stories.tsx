import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { useRef } from 'react'
import type { Group } from 'three/webgpu'
import { Sky, SkyGround, SkyMoonlight, SkyStars } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkyMoonlight> & { timeOfDay: number }

function Scene({ timeOfDay, ...moonlight }: Args) {
  const group = useRef<Group>(null)
  return (
    <Stage group={group}>
      <Sky timeOfDay={timeOfDay}>
        <SkyMoonlight {...moonlight} shadowFit={group} />
        <SkyStars />
        <SkyGround size={400} color="#3a4232" />
        <SkyEffects />
      </Sky>
    </Stage>
  )
}

/**
 * Artistic night: a phase-lit, shadow-casting moon, a hemisphere fill and a
 * blue sky-fill grade, faded in as the sun goes down.
 */
const meta = {
  title: 'Night/SkyMoonlight',
  component: SkyMoonlight,
  args: {
    timeOfDay: 22.5,
    intensity: 1,
    moonIntensity: 1.2,
    ambientIntensity: 0.65,
    moonlessFloor: 0.15,
    skyBrightness: 1,
    skyFill: true,
    phase: 0.5,
    showDisc: true,
    discIntensity: 3,
    castShadow: true,
  },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    intensity: { control: { type: 'range', min: 0, max: 3, step: 0.05 } },
    moonIntensity: { control: { type: 'range', min: 0, max: 4, step: 0.05 } },
    ambientIntensity: { control: { type: 'range', min: 0, max: 2, step: 0.05 } },
    moonlessFloor: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    skyBrightness: { control: { type: 'range', min: 0, max: 3, step: 0.05 } },
    phase: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    discIntensity: { control: { type: 'range', min: 0, max: 10, step: 0.1 } },
    color: { control: 'color' },
    discColor: { control: 'color' },
    direction: { control: 'object' },
    shadow: { control: 'object' },
    target: { table: { disable: true } },
    shadowFit: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: (args) => <Scene {...args} />,
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const FullMoon: Story = {}

/** With no visible moon the fill keeps `moonlessFloor` of its strength. */
export const NewMoon: Story = { args: { phase: 0.02 } }

/** Without the sky-fill grade (`skyFill={false}`): physically dark sky, moonlit scene. */
export const NoSkyFill: Story = { args: { skyFill: false } }
