import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ComponentProps } from 'react'
import { Sky, SkyGround, SkySun } from 'react-three-sky'
import { SkyClouds, SkyEffects } from 'react-three-sky/effects'
import { PLANET_CENTER, Ridge, Stage } from './Stage'
import type { View } from './Stage'

interface Args extends Omit<ComponentProps<typeof SkyClouds>, 'wind'> {
  view: View
  timeOfDay: number
  exposure: number
  windX: number
  windZ: number
  haze: boolean
}

/**
 * Volumetric clouds: one layer between `bottom` and `top`, lit by the sky's
 * sun (through the transmittance LUT), skylight and atmosphere. Rendered by
 * `<SkyEffects>` after haze and fog. Works on flat ground and in planet mode,
 * from below, inside and above the layer.
 */
const meta = {
  title: 'Clouds/SkyClouds',
  component: SkyClouds,
  args: {
    view: 'horizon',
    timeOfDay: 15,
    exposure: 40,
    haze: true,
    coverage: 0.4,
    density: 0.04,
    bottom: 1500,
    top: 4000,
    shapeScale: 4500,
    detailScale: 700,
    detail: 0.35,
    weatherScale: 30000,
    weatherContrast: 1.2,
    windX: 8,
    windZ: 3,
    evolution: 0.8,
    forwardScattering: 0.75,
    backScattering: -0.25,
    backScatteringWeight: 0.3,
    multipleScattering: 0.5,
    sunIntensity: 1,
    ambientIntensity: 1,
    maxDistance: 120000,
    steps: 64,
    lightSteps: 6,
    resolution: 0.5,
    temporal: true,
  },
  argTypes: {
    view: { control: 'inline-radio', options: ['ground', 'horizon', 'high', 'orbit'] },
    timeOfDay: { control: { type: 'range', min: 0, max: 24, step: 0.05 } },
    exposure: { control: { type: 'range', min: 1, max: 120, step: 1 } },
    coverage: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    density: { control: { type: 'range', min: 0.005, max: 0.2, step: 0.005 } },
    bottom: { control: { type: 'range', min: 200, max: 8000, step: 50 } },
    top: { control: { type: 'range', min: 500, max: 12000, step: 50 } },
    shapeScale: { control: { type: 'range', min: 1000, max: 20000, step: 100 } },
    detailScale: { control: { type: 'range', min: 100, max: 3000, step: 50 } },
    detail: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    weatherScale: { control: { type: 'range', min: 5000, max: 100000, step: 1000 } },
    weatherContrast: { control: { type: 'range', min: 0, max: 3, step: 0.05 } },
    windX: { control: { type: 'range', min: -40, max: 40, step: 1 } },
    windZ: { control: { type: 'range', min: -40, max: 40, step: 1 } },
    evolution: { control: { type: 'range', min: 0, max: 5, step: 0.1 } },
    forwardScattering: { control: { type: 'range', min: 0, max: 0.95, step: 0.01 } },
    backScattering: { control: { type: 'range', min: -0.95, max: 0, step: 0.01 } },
    backScatteringWeight: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    multipleScattering: { control: { type: 'range', min: 0, max: 1, step: 0.01 } },
    sunIntensity: { control: { type: 'range', min: 0, max: 4, step: 0.05 } },
    ambientIntensity: { control: { type: 'range', min: 0, max: 4, step: 0.05 } },
    maxDistance: { control: { type: 'range', min: 10000, max: 300000, step: 5000 } },
    steps: { control: { type: 'range', min: 16, max: 192, step: 8 } },
    lightSteps: { control: { type: 'range', min: 1, max: 16, step: 1 } },
    resolution: { control: { type: 'range', min: 0.25, max: 1, step: 0.05 } },
    temporal: { control: 'boolean' },
    ref: { table: { disable: true } },
  },
  render: ({ view, timeOfDay, exposure, windX, windZ, haze, ...clouds }) => (
    <Stage view={view}>
      <Sky timeOfDay={timeOfDay} exposure={exposure} planetCenter={view === 'orbit' ? PLANET_CENTER : undefined}>
        <SkySun />
        <SkyGround mode={view === 'ground' || view === 'horizon' ? 'plane' : 'sphere'} size={12000} color="#4d5a40" />
        <SkyClouds {...clouds} wind={[windX, windZ]} />
        <SkyEffects haze={haze} />
      </Sky>
      {view === 'horizon' && <Ridge />}
    </Stage>
  ),
} satisfies Meta<Args>

export default meta
type Story = StoryObj<typeof meta>

/** Fair-weather cumulus from the ground. Every cloud prop is live except the four build options. */
export const Afternoon: Story = {}

/** Low sun: warm, transmittance-tinted light and dark bases. */
export const Sunset: Story = { args: { timeOfDay: 18.9, coverage: 0.5 } }

export const Overcast: Story = { args: { coverage: 0.9, density: 0.06, timeOfDay: 13 } }

/** Thin, high, wispy layer. */
export const Wisps: Story = {
  args: { coverage: 0.25, bottom: 6000, top: 7500, density: 0.015, detail: 0.7, shapeScale: 9000 },
}

/** 7 km up on flat ground, looking across the cloud tops. */
export const AboveTheClouds: Story = { args: { view: 'high', timeOfDay: 16.5 } }

/** Low orbit in planet mode: the layer wraps the planet, lit and shadowed by it. */
export const Orbit: Story = { args: { view: 'orbit', exposure: 8, timeOfDay: 9, coverage: 0.5 } }

/** Each frame on its own (no temporal accumulation): needs more steps for the same smoothness. */
export const NoTemporal: Story = { args: { temporal: false, steps: 128 } }
