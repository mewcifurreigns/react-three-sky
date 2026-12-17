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

/**
 * Regression: the default plane under an ordinary camera (near 0.05, far 500).
 * The plates sit 2 cm above y = 0; the ground must not show through them, and
 * must not flicker while orbiting.
 */
export const DefaultPlaneSmallNear: StoryObj<Meta<Args & { plateHeight: number }>> = {
  args: { size: undefined, timeOfDay: 12, plateHeight: 0.02 },
  argTypes: { plateHeight: { control: { type: 'range', min: 0.001, max: 0.1, step: 0.001 } } },
  render: ({ timeOfDay, plateHeight, ...ground }) => (
    <Stage view="close">
      <Sky timeOfDay={timeOfDay}>
        <SkySun />
        <SkyGround {...ground} />
        <SkyEffects />
      </Sky>
      {[-1.5, 0, 1.5].map((x) =>
        [-1.5, 0, 1.5].map((z) => (
          <mesh key={`${x},${z}`} position={[x + 0.5, plateHeight, z + 1.5]} rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[1.2, 1.2]} />
            <meshStandardMaterial color={(x + z) % 3 === 0 ? '#d8d0c0' : '#a04030'} roughness={0.8} />
          </mesh>
        )),
      )}
    </Stage>
  ),
}
