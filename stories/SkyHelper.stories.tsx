import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyGround, SkyHelper, SkySun } from 'react-three-sky'
import type { SkyNorth } from '@pmndrs/sky'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkyHelper> & { timeOfDay: number; latitude: number; north: SkyNorth }

/** Debug compass: cardinal ticks (north in red), a sun arrow and its elevation arc, tracking the sun live. */
const meta = {
  title: 'Debug/SkyHelper',
  component: SkyHelper,
  args: { timeOfDay: 15, latitude: 37.7, north: '+Z', size: 4, visible: true },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    latitude: { control: { type: 'range', min: -90, max: 90, step: 0.5 } },
    north: { control: 'inline-radio', options: ['+Z', '+X', '-Z', '-X'] },
    size: { control: { type: 'range', min: 1, max: 20, step: 0.5 } },
    position: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, latitude, north, ...helper }) => (
    <Stage props={false}>
      <Sky timeOfDay={timeOfDay} latitude={latitude} north={north}>
        <SkySun />
        <SkyHelper {...helper} position={[0, 0.02, 0]} />
        <SkyGround size={400} color="#55604a" />
      </Sky>
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** `north` turns the sun (its azimuth is measured from north); the ring's red tick stays on +Z. */
export const NorthOnX: Story = { args: { north: '+X' } }
