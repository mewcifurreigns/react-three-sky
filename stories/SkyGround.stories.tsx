import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyGround, SkySun } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { Stage } from './Stage'

type Args = ComponentProps<typeof SkyGround> & { timeOfDay: number }

/** A plane (optionally a mirror) for ground scenes, or a planet sphere for high-altitude views. */
const meta = {
  title: 'Scene/SkyGround',
  component: SkyGround,
  args: { timeOfDay: 17, mode: 'plane', size: 2000, color: '#4d5a40', roughness: 1, reflective: false },
  argTypes: {
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    mode: { control: 'inline-radio', options: ['plane', 'sphere'] },
    color: { control: 'color' },
    roughness: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    metalness: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    blur: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    material: { table: { disable: true } },
    reflectorOptions: { control: 'object' },
    ref: { table: { disable: true } },
  },
  render: ({ timeOfDay, ...ground }) => (
    <Stage view={ground.mode === 'sphere' ? 'high' : 'ground'}>
      <Sky timeOfDay={timeOfDay}>
        <SkySun />
        <SkyGround {...ground} />
        <SkyEffects />
      </Sky>
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

export const Plane: Story = {}

export const Reflective: Story = { args: { reflective: true, blur: 0.15, color: '#888888', roughness: 0 } }

/** Sized from the atmosphere's `bottomRadius`, tangent at y = 0. */
export const Sphere: Story = { args: { mode: 'sphere', timeOfDay: 15 } }
