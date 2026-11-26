import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyAmbient, SkyGround, SkySun } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkyAmbient> & { timeOfDay: number }

/** Hemisphere fill that fades to its night values below `nightBelow` and to its day values above `dayAbove`. */
const meta = {
  title: 'Lighting/SkyAmbient',
  component: SkyAmbient,
  args: {
    timeOfDay: 20.4,
    intensity: 1,
    color: '#7088c0',
    groundColor: '#121a2c',
    dayIntensity: 0,
    nightBelow: -6,
    dayAbove: 3,
    followGrade: true,
  },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    intensity: { control: { type: 'range', min: 0, max: 4, step: 0.05 } },
    dayIntensity: { control: { type: 'range', min: 0, max: 2, step: 0.05 } },
    nightBelow: { control: { type: 'range', min: -18, max: 0, step: 0.5 } },
    dayAbove: { control: { type: 'range', min: 0, max: 15, step: 0.5 } },
    color: { control: 'color' },
    groundColor: { control: 'color' },
    dayColor: { control: 'color' },
    dayGroundColor: { control: 'color' },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, ...ambient }) => (
    <Stage>
      <Sky timeOfDay={timeOfDay}>
        <SkySun />
        <SkyAmbient {...ambient} />
        <SkyGround size={400} color="#55604a" />
        <SkyEffects />
      </Sky>
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Dusk: Story = {}

/** A small daytime fill on top of the IBL. */
export const DayFill: Story = { args: { timeOfDay: 14, dayIntensity: 0.4 } }
