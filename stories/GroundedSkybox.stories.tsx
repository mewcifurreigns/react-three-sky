import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { GroundedSkybox, Sky, SkySun } from 'react-three-sky'
import { Stage } from './Stage'

type Args = ComponentProps<typeof GroundedSkybox> & { timeOfDay: number }

/** The sky cube's lower hemisphere projected onto a floor at y = 0 that follows the camera. */
const meta = {
  title: 'Scene/GroundedSkybox',
  component: GroundedSkybox,
  args: { timeOfDay: 17.5, height: 4, radius: 200, resolution: 128, reflective: false, visible: true },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    height: { control: { type: 'range', min: 0.5, max: 50, step: 0.5 } },
    radius: { control: { type: 'range', min: 50, max: 2000, step: 10 } },
    camera: { table: { disable: true } },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, ...skybox }) => (
    <Stage>
      <Sky timeOfDay={timeOfDay}>
        <SkySun />
        <GroundedSkybox {...skybox} />
      </Sky>
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** "Wet pavement": the floor mirrors the sky. */
export const Reflective: Story = { args: { reflective: true } }
