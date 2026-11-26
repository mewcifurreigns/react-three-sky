import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyGround, SkyMesh, SkySun } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Ridge, Stage } from './Stage'

type Args = ComponentProps<typeof SkyMesh> & { timeOfDay: number }

/**
 * The sky drawn live per pixel from the Sky-View LUT instead of the baked
 * cube, paired with `<Sky background={false}>`. Sharper sun and horizon
 * detail; the cube still lights the scene.
 */
const meta = {
  title: 'Scene/SkyMesh',
  component: SkyMesh,
  args: { timeOfDay: 18.2, visible: true },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    scale: { control: 'number' },
    camera: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, ...mesh }) => (
    <Stage view="horizon">
      <Sky timeOfDay={timeOfDay} background={false}>
        <SkyMesh {...mesh} />
        <SkySun />
        <SkyGround size={12000} color="#4d5a40" />
        <SkyEffects />
      </Sky>
      <Ridge />
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
