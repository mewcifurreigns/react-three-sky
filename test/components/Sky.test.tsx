import { FOG_DEFAULTS } from '@pmndrs/sky'
import { render } from '@testing-library/react'
import { createRef, StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { Sky, useSky, useSkyOptional } from '../../src/index.js'
import type { SkyInstance, SkyProps } from '../../src/index.js'
import { argsOf, FakeSky, lastArgs, names } from '../fakes.js'
import type { FakeSkyInstance } from '../fakes.js'
import { advance, frameOptions, root } from '../mocks/fiber.js'
import { flush } from '../utils.js'

const ATMOSPHERE = [
  'setPreset',
  'setAtmosphere',
  'setGroundAlbedo',
  'setMultiScatteringFactor',
  'setTurbidity',
] as const

async function mount(props: SkyProps = {}) {
  const result = render(<Sky {...props} />)
  await flush()
  const sky = () => FakeSky.instances.at(-1) as FakeSkyInstance
  return { ...result, sky, rerender: (next: SkyProps) => result.rerender(<Sky {...next} />) }
}

describe('<Sky>', () => {
  it('builds one instance from the construction and initial props', async () => {
    const { sky } = await mount({
      quality: 'high',
      cubeSize: 128,
      apKmPerSlice: 4,
      preset: 'mars',
      exposure: 20,
      timeOfDay: 7,
      sunDisc: false,
    })
    expect(FakeSky.instances).toHaveLength(1)
    expect(sky().renderer).toBe(root.state.renderer)
    expect(sky().options).toMatchObject({
      quality: 'high',
      cubeSize: 128,
      apKmPerSlice: 4,
      enableAerialPerspective: true,
      preset: 'mars',
      exposure: 20,
      timeOfDay: 7,
      sunDisc: false,
      north: '+Z',
      mirrorBelowHorizon: false,
    })
  })

  it('attaches with the requested scene roles and re-attaches when they change', async () => {
    const { sky, rerender } = await mount({ environment: false })
    expect(lastArgs(sky().log, 'attach')).toEqual([root.state.scene, { background: true, environment: false }])
    rerender({ environment: true, background: false })
    expect(lastArgs(sky().log, 'attach')).toEqual([root.state.scene, { background: false, environment: true }])
    expect(FakeSky.instances).toHaveLength(1)
  })

  it('renders children only once the instance exists, with useSky() defined', async () => {
    const seen: (SkyInstance | null)[] = []
    function Child() {
      seen.push(useSky())
      return null
    }
    render(
      <Sky>
        <Child />
      </Sky>,
    )
    await flush()
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((s) => s === (FakeSky.instances[0] as unknown))).toBe(true)
  })

  it('rebuilds on a construction prop and disposes the old instance', async () => {
    const { sky, rerender } = await mount({ quality: 'low', pmrem: { quality: 'fast' } })
    const first = sky()
    rerender({ quality: 'low', pmrem: { quality: 'fast' } })
    expect(FakeSky.instances).toHaveLength(1)
    rerender({ quality: 'medium', pmrem: { quality: 'fast' } })
    expect(first.state).toBe('disposed')
    expect(FakeSky.instances).toHaveLength(2)
    rerender({ quality: 'medium', pmrem: { quality: 'three' } })
    expect(FakeSky.instances).toHaveLength(3)
  })

  it('applies live props through setters without rebuilding', async () => {
    const { sky, rerender } = await mount({ exposure: 40 })
    sky().log.length = 0
    rerender({ exposure: 10, hazeStrength: 0.5, timeOfDay: 18, north: 90 })
    expect(FakeSky.instances).toHaveLength(1)
    expect(lastArgs(sky().log, 'setExposure')).toEqual([10])
    expect(lastArgs(sky().log, 'setHazeStrength')).toEqual([0.5])
    expect(lastArgs(sky().log, 'setTimeOfDay')).toEqual([18])
    expect(lastArgs(sky().log, 'setNorth')).toEqual([90])
    expect(root.state.invalidate).toHaveBeenCalled()
  })

  it('ignores inline objects that are equal by value', async () => {
    const props = (): SkyProps => ({ atmosphere: { miePhaseG: 0.7 }, fog: { density: 0.1 }, sunColor: [1, 0.9, 0.8] })
    const { sky, rerender } = await mount(props())
    sky().log.length = 0
    rerender(props())
    expect(names(sky().log, [...ATMOSPHERE, 'setFog', 'setSunColor'])).toEqual([])
  })

  it('re-applies the atmosphere group in order on top of the preset', async () => {
    const { sky, rerender } = await mount({ atmosphere: { miePhaseG: 0.7 }, turbidity: 2, groundAlbedo: 0.3 })
    expect(names(sky().log, ATMOSPHERE)).toEqual(['setPreset', 'setAtmosphere', 'setGroundAlbedo', 'setTurbidity'])
    sky().log.length = 0
    // Removing a prop restores the preset's value: the group runs without it.
    rerender({ turbidity: 2, groundAlbedo: 0.3, multiScatteringFactor: 1 })
    expect(names(sky().log, ATMOSPHERE)).toEqual([
      'setPreset',
      'setGroundAlbedo',
      'setMultiScatteringFactor',
      'setTurbidity',
    ])
    expect(lastArgs(sky().log, 'setPreset')).toEqual(['earth'])
  })

  it('lets the sun input that changed last win, sunDirection on mount', async () => {
    const { sky, rerender } = await mount({ timeOfDay: 9, sunDirection: { elevation: 10, azimuth: 0 } })
    expect(names(sky().log, ['setTimeOfDay', 'setSunDirection'])).toEqual(['setTimeOfDay', 'setSunDirection'])
    sky().log.length = 0
    rerender({ timeOfDay: 10, sunDirection: { elevation: 10, azimuth: 0 } })
    expect(names(sky().log, ['setTimeOfDay', 'setSunDirection'])).toEqual(['setTimeOfDay'])
  })

  it('clears only a grade the prop set', async () => {
    const { sky, rerender } = await mount({ grade: 'golden' })
    expect(lastArgs(sky().log, 'setGrade')).toEqual(['golden'])
    rerender({})
    expect(lastArgs(sky().log, 'setGrade')).toEqual([null])
    sky().log.length = 0
    rerender({ exposure: 30 })
    expect(argsOf(sky().log, 'setGrade')).toEqual([])
  })

  it('forwards grade changes and merges haze/fog defaults', async () => {
    const onGradeChange = vi.fn()
    const { sky } = await mount({ onGradeChange, fog: { density: 0.2 }, hazeAltitudeBlend: { endKm: 80 } })
    for (const fn of sky().gradeListeners) fn('g')
    expect(onGradeChange).toHaveBeenCalledWith('g')
    expect(lastArgs(sky().log, 'setFog')).toEqual([{ ...FOG_DEFAULTS, density: 0.2 }])
    expect(lastArgs(sky().log, 'setHazeAltitudeBlend')).toEqual([{ startKm: 50, endKm: 80 }])
    expect(lastArgs(sky().log, 'setHazePolicy')).toEqual(['auto'])
    expect(lastArgs(sky().log, 'setAerialPerspectiveDistanceScale')).toEqual([1])
  })

  it('exposes the instance through ref and onCreated, after the setters', async () => {
    const ref = createRef<SkyInstance>()
    const onCreated = vi.fn((s: FakeSkyInstance) => s.log.push(['onCreated']))
    const { sky, unmount } = await mount({ ref, onCreated: onCreated as never })
    expect(ref.current).toBe(sky())
    expect(onCreated).toHaveBeenCalledOnce()
    const log = names(sky().log)
    expect(log.indexOf('onCreated')).toBeGreaterThan(log.lastIndexOf('setFog'))
    unmount()
    expect(sky().state).toBe('disposed')
    expect(ref.current).toBeNull()
  })

  it('updates after the update phase once compiled, with the planet centre', async () => {
    const camera = new PerspectiveCamera()
    const result = render(<Sky camera={camera} planetCenter={[0, -6360e3, 0]} />)
    await flush()
    const sky = FakeSky.instances[0] as FakeSkyInstance
    expect(frameOptions()).toEqual([{ after: 'update', before: 'render' }])

    advance()
    const [cam, options] = lastArgs(sky.log, 'update')!
    expect(cam).toBe(camera)
    expect((options as { planetCenter: Vector3 }).planetCenter.toArray()).toEqual([0, -6360e3, 0])
    result.rerender(<Sky />)
    advance()
    expect(lastArgs(sky.log, 'update')).toEqual([root.state.camera, undefined])
  })

  it('skips frames before compileAsync settles', async () => {
    render(<Sky />)
    const sky = FakeSky.instances[0] as FakeSkyInstance
    // Effects ran, the compile promise has not resolved yet.
    advance()
    expect(argsOf(sky.log, 'update')).toEqual([])
    await flush()
    advance()
    expect(argsOf(sky.log, 'update')).toHaveLength(1)
  })

  it('refreshes the AP LUT only for a consumer, and asks for frames while baking', async () => {
    const { sky } = await mount()
    advance()
    expect(argsOf(sky().log, 'updateAerialPerspective')).toEqual([])
    sky()._hazeApplied = true
    sky().needsUpdate = true
    root.state.invalidate.mockClear()
    advance()
    expect(argsOf(sky().log, 'updateAerialPerspective')).toHaveLength(1)
    expect(root.state.invalidate).toHaveBeenCalled()
  })

  it('survives StrictMode with a single live instance', async () => {
    render(
      <StrictMode>
        <Sky />
      </StrictMode>,
    )
    await flush()
    const live = FakeSky.instances.filter((s) => s.state !== 'disposed')
    expect(live).toHaveLength(1)
  })
})

describe('context hooks', () => {
  it('useSky throws outside <Sky>; useSkyOptional returns null', () => {
    function Throws() {
      useSky()
      return null
    }
    const seen: unknown[] = []
    function Optional() {
      seen.push(useSkyOptional())
      return null
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Throws />)).toThrow('useSky() must be rendered inside <Sky>.')
    render(<Optional />)
    expect(seen).toEqual([null])
  })
})
