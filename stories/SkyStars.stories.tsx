import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyAmbient, SkyGround, SkyStars } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkyStars> & { timeOfDay: number; latitude: number; dayOfYear: number }

/**
 * Named bright stars plus a procedural field as pixel-sharp sprites, and the
 * Milky Way baked into the sky cube. Oriented from the sky's time, date,
 * latitude and north; faded against the sky's luminance through twilight.
 */
const meta = {
  title: 'Night/SkyStars',
  component: SkyStars,
  args: {
    timeOfDay: 23,
    latitude: 37.7,
    dayOfYear: 172,
    count: 9000,
    intensity: 1,
    size: 0.7,
    magnitudeContrast: 0.75,
    contrast: 40,
    twinkle: 0.25,
    milkyWay: 0.25,
    milkyWayContrast: 20,
  },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    latitude: { control: { type: 'range', min: -90, max: 90, step: 0.5 } },
    dayOfYear: { control: { type: 'range', min: 1, max: 365, step: 1 } },
    count: { control: { type: 'range', min: 0, max: 40000, step: 500 } },
    seed: { control: 'number' },
    intensity: { control: { type: 'range', min: 0, max: 4, step: 0.05 } },
    size: { control: { type: 'range', min: 0.3, max: 3, step: 0.05 } },
    magnitudeContrast: { control: { type: 'range', min: 0.2, max: 1.5, step: 0.05 } },
    contrast: { control: { type: 'range', min: 1, max: 200, step: 1 } },
    twinkle: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    milkyWay: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    milkyWayContrast: { control: { type: 'range', min: 1, max: 100, step: 1 } },
    catalog: { table: { disable: true } },
    milkyWayTexture: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, latitude, dayOfYear, ...stars }) => (
    <Stage view="horizon" props={false}>
      <Sky timeOfDay={timeOfDay} latitude={latitude} dayOfYear={dayOfYear}>
        <SkyStars {...stars} />
        <SkyAmbient />
        <SkyGround size={12000} color="#2a3022" />
        <SkyEffects />
      </Sky>
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Night: Story = {}

/** Stars and Milky Way fade in through nautical twilight. */
export const Twilight: Story = { args: { timeOfDay: 20.6 } }

/** Southern sky in December. */
export const Southern: Story = { args: { latitude: -33.9, dayOfYear: 355, timeOfDay: 1 } }
