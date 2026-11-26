import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyAmbient, SkyGround, SkyMoon, SkyStars } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkyMoon> & { timeOfDay: number }

/** A moon disc and directional light, placed opposite the sun and rotated by `phase`, or by `direction`. */
const meta = {
  title: 'Night/SkyMoon',
  component: SkyMoon,
  args: {
    timeOfDay: 22,
    intensity: 0.15,
    color: '#b0c8e0',
    phase: 0.5,
    phaseLighting: false,
    daylightFade: true,
    showDisc: true,
    discIntensity: 1,
    discAngularDiameter: 0.00935,
    castShadow: false,
  },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    intensity: { control: { type: 'range', min: 0, max: 2, step: 0.01 } },
    color: { control: 'color' },
    phase: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    discIntensity: { control: { type: 'range', min: 0, max: 10, step: 0.1 } },
    discAngularDiameter: { control: { type: 'range', min: 0.002, max: 0.1, step: 0.001 } },
    discColor: { control: 'color' },
    direction: { control: 'object' },
    shadow: { control: 'object' },
    target: { table: { disable: true } },
    shadowFit: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, ...moon }) => (
    <Stage view="horizon">
      <Sky timeOfDay={timeOfDay}>
        <SkyMoon {...moon} />
        <SkyStars />
        <SkyAmbient />
        <SkyGround size={12000} color="#2a3022" />
        <SkyEffects />
      </Sky>
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const FullMoon: Story = {}

/** `phaseLighting` masks the crescent and scales the light with the phase. */
export const Crescent: Story = { args: { phase: 0.18, phaseLighting: true } }

/** Placed by compass direction instead of following the sun. */
export const Placed: Story = { args: { direction: { elevation: 25, azimuth: 160 }, discAngularDiameter: 0.03 } }

/** The disc washes into the daylight sky. */
export const DaytimeMoon: Story = { args: { timeOfDay: 16, direction: { elevation: 30, azimuth: 120 } } }
