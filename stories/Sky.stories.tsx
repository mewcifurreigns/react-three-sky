import type { Meta, StoryObj } from '@storybook/react-vite'
import { Sky, SkyGround, SkySun } from 'react-three-sky'
import type { SkyProps } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'
import { PLANET_CENTER, Ridge, Stage } from './Stage'
import type { View } from './Stage'

type Args = SkyProps & { view: View }

const meta = {
  title: 'Sky/Sky',
  component: Sky,
  args: {
    view: 'horizon',
    quality: 'medium',
    timeOfDay: 16.5,
    latitude: 37.7,
    dayOfYear: 172,
    north: '+Z',
    preset: 'earth',
    turbidity: 1,
    exposure: 40,
    sunDisc: true,
    sunColor: 'neutral',
    mirrorBelowHorizon: false,
    background: true,
    environment: true,
  },
  argTypes: {
    view: { control: 'inline-radio', options: ['ground', 'horizon', 'high', 'orbit'] },
    quality: { control: 'inline-radio', options: ['low', 'medium', 'high'] },
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    latitude: { control: { type: 'range', min: -90, max: 90, step: 0.1 } },
    dayOfYear: { control: { type: 'range', min: 1, max: 365, step: 1 } },
    north: { control: 'select', options: ['+Z', '-Z', '+X', '-X'] },
    preset: { control: 'inline-radio', options: ['earth', 'mars', 'titan'] },
    turbidity: { control: { type: 'range', min: 0, max: 6, step: 0.05 } },
    exposure: { control: { type: 'range', min: 1, max: 120, step: 1 } },
    multiScatteringFactor: { control: { type: 'range', min: 0, max: 2, step: 0.05 } },
    sunColor: { control: 'select', options: ['neutral', 'bruneton'] },
    grade: { control: 'select', options: [undefined, 'storybook', 'blue-night'] },
    cubeSize: { control: 'select', options: [128, 256, 512] },
    apKmPerSlice: { control: { type: 'range', min: 1, max: 32, step: 1 } },
    hazeStrength: { control: { type: 'range', min: 0, max: 3, step: 0.05 } },
    hazePolicy: { control: 'inline-radio', options: ['auto', 'ap', 'raymarch'] },
    apDistanceScale: { control: { type: 'range', min: 0, max: 8, step: 0.1 } },
    // Objects and callbacks are set per story.
    atmosphere: { control: 'object' },
    sunDirection: { control: 'object' },
    sunDisc: { control: 'boolean' },
    skyLuminanceFactor: { control: 'object' },
    camera: { table: { disable: true } },
    ref: { table: { disable: true } },
    children: { table: { disable: true } },
    onCreated: { table: { disable: true } },
    onGradeChange: { table: { disable: true } },
  },
  render: ({ view, ...sky }) => (
    <Stage view={view}>
      <Sky {...sky} planetCenter={view === 'orbit' ? PLANET_CENTER : sky.planetCenter}>
        <SkySun />
        <SkyGround mode={view === 'ground' || view === 'horizon' ? 'plane' : 'sphere'} size={12000} color="#4d5a40" />
        <SkyEffects />
      </Sky>
      {view === 'horizon' && <Ridge />}
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

/** Every `<Sky>` prop as a control. Construction props (`quality`, `cubeSize`, …) rebuild the sky. */
export const Playground: Story = {}

export const Sunrise: Story = { args: { timeOfDay: 5.6 } }

export const Midday: Story = { args: { timeOfDay: 12, view: 'ground' } }

/** `sunDirection` places the sun directly, bypassing the solar math. */
export const DirectSun: Story = {
  args: { sunDirection: { elevation: 4, azimuth: 250 }, timeOfDay: undefined },
}

/** Mie and turbidity on top of the preset: removing a key restores the preset's value. */
export const TunedAtmosphere: Story = {
  args: { atmosphere: { miePhaseG: 0.85 }, turbidity: 3, groundAlbedo: 0.3, timeOfDay: 17.5 },
}

export const Mars: Story = { args: { preset: 'mars', timeOfDay: 17.8, exposure: 60 } }

export const Titan: Story = { args: { preset: 'titan', timeOfDay: 13, exposure: 80 } }

export const StorybookGrade: Story = { args: { grade: 'storybook', timeOfDay: 18 } }

export const BlueNightGrade: Story = { args: { grade: 'blue-night', timeOfDay: 21.5 } }

/** A Y-mirror of the sky in the lower hemisphere instead of lit ground. */
export const MirrorBelowHorizon: Story = { args: { mirrorBelowHorizon: true, view: 'high' } }

/** Per-channel tint after the grade (Unreal `SkyLuminanceFactor`). */
export const LuminanceFactor: Story = { args: { skyLuminanceFactor: [1, 0.85, 0.7] } }

/** Planet mode: `planetCenter` makes altitude radial, from the ground to orbit. */
export const PlanetScale: Story = { args: { view: 'orbit', exposure: 8, timeOfDay: 9 } }
