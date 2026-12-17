import { act } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Texture, Vector3 } from 'three/webgpu'
import { texture } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import type BloomNode from 'three/addons/tsl/display/BloomNode.js'
import { SkySun } from '../../src/index.js'
import { CLOUD_BUILD_DEFAULTS, CloudLayer, SkyClouds, SkyEffects } from '../../src/effects/index.js'
import type { SkyEffectsCompose, SkyEffectsHandle } from '../../src/effects/index.js'
import { applyClouds } from '../../src/clouds/CloudsNode.js'
import { argsOf, lastArgs } from '../fakes.js'
import { advance, root } from '../mocks/fiber.js'
import { node, pipeline } from '../mocks/tsl.js'
import type { FakeNode } from '../mocks/tsl.js'
import { createSkyContext, renderInSky } from '../utils.js'

vi.mock('../../src/clouds/CloudsNode.js', async () => {
  const { node } = await import('../mocks/tsl.js')
  return { applyClouds: vi.fn((color: FakeNode) => node(`clouds(${color.label})`)) }
})

const output = () => pipeline.state.renderPipeline.outputNode?.label
const step =
  (name: string): SkyEffectsCompose =>
  (color) =>
    node(`${name}(${(color as unknown as FakeNode).label})`) as never

describe('<SkyEffects>', () => {
  it('defaults to haze then dither, replacing the output transform', () => {
    const { sky } = renderInSky(<SkyEffects />)
    expect(output()).toBe('dither(haze(scene))')
    expect(pipeline.state.renderPipeline.outputColorTransform).toBe(false)
    const [, options] = lastArgs(sky.log, 'applyHaze')!
    expect(options).toMatchObject({ logarithmicDepthBuffer: false, shadows: false })
    expect((options as { scenePass: unknown }).scenePass).toBe(pipeline.state.passes.scenePass)
  })

  it('chains scene → before → haze → fog → clouds → after → dither', () => {
    const setup = vi.fn()
    const before = vi.fn(step('before'))
    renderInSky(
      <>
        <SkyClouds coverage={0.6} />
        <SkyEffects fog before={before} after={step('after')} setup={setup} dither={{ bits: 6 } as never} />
      </>,
    )
    expect(output()).toBe('dither(after(clouds(fog(haze(before(scene))))))')
    expect((pipeline.state.renderPipeline.outputNode as unknown as { options: unknown }).options).toEqual({ bits: 6 })
    expect(setup).toHaveBeenCalledWith(pipeline.state)
    expect(before.mock.calls[0][1]).toHaveProperty('sky')
    const [, options] = vi.mocked(applyClouds).mock.calls.at(-1)!
    expect(options).toMatchObject({ ...CLOUD_BUILD_DEFAULTS, logarithmicDepthBuffer: false })
    expect(options.layer).toBeInstanceOf(CloudLayer)
  })

  it('turns stages off', () => {
    const { sky } = renderInSky(<SkyEffects haze={false} dither={false} />)
    expect(output()).toBe('scene')
    expect(pipeline.state.renderPipeline.outputColorTransform).toBe(true)
    expect(sky._hazeApplied).toBe(false)
  })

  it('rebuilds only when a build-time option changes by value', () => {
    const { rerender } = renderInSky(<SkyEffects haze={{ debugMode: 0 } as never} fog={{ nightBlur: 1 }} />)
    const builds = pipeline.builds
    rerender(<SkyEffects haze={{ debugMode: 0 } as never} fog={{ nightBlur: 1 }} />)
    expect(pipeline.builds).toBe(builds)
    rerender(<SkyEffects haze={{ debugMode: 0 } as never} fog={{ nightBlur: 2 }} />)
    expect(pipeline.rebuilds).toBe(1)
    expect(root.state.invalidate).toHaveBeenCalled()
  })

  it('builds light shafts with the registered sun and keeps their knobs live', () => {
    const { sky, rerender } = renderInSky(
      <>
        <SkySun />
        <SkyEffects haze={{ shadows: { samples: 16 } }} />
      </>,
    )
    const sun = sky.created.suns[0]
    expect(output()).toBe('dither(haze(scene))')
    expect((lastArgs(sky.log, 'applyHaze')![1] as { shadows: unknown }).shadows).toEqual({ samples: 16, light: sun })
    expect(lastArgs(sky.log, 'setHazeShadows')).toEqual([{ light: sun, samples: 16 }])
    const rebuilds = pipeline.rebuilds
    rerender(
      <>
        <SkySun />
        <SkyEffects haze={{ shadows: { samples: 16, strength: 0.5 } }} />
      </>,
    )
    expect(pipeline.rebuilds).toBe(rebuilds)
    expect(lastArgs(sky.log, 'setHazeShadows')).toEqual([{ light: sun, samples: 16, strength: 0.5 }])
  })

  it('waits for a shadow light, then builds haze without shafts', () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { sky } = renderInSky(<SkyEffects haze={{ shadows: true }} />)
    expect(output()).toBe('dither(scene)')
    act(() => vi.advanceTimersByTime(1000))
    expect(warn).toHaveBeenCalledOnce()
    expect(output()).toBe('dither(haze(scene))')
    expect((lastArgs(sky.log, 'applyHaze')![1] as { shadows: unknown }).shadows).toBe(false)
  })

  it('exposes rebuild, passes persist, and releases on unmount', () => {
    vi.useFakeTimers()
    const ref = createRef<SkyEffectsHandle>()
    const { sky, unmount } = renderInSky(
      <>
        <SkyClouds />
        <SkyEffects ref={ref} />
      </>,
    )
    expect(pipeline.options).toEqual({ persist: false })
    expect(ref.current?.renderPipeline).toBe(pipeline.state.renderPipeline)
    const cloudNode = vi.mocked(applyClouds).mock.results.at(-1)!.value as FakeNode
    const rebuilds = pipeline.rebuilds
    act(() => ref.current!.rebuild())
    expect(pipeline.rebuilds).toBe(rebuilds + 1)
    // The replaced clouds node is freed after the pipeline lets go of it.
    expect(cloudNode.dispose).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)
    expect(cloudNode.dispose).toHaveBeenCalled()
    unmount()
    expect(sky._hazeApplied).toBe(false)
  })
})

describe('<SkyEffects> before / after', () => {
  /** An `after` that adds a real, render-target-owning bloom node, and records the ones it made. */
  function bloomAfter(made: BloomNode[]): SkyEffectsCompose {
    return () => {
      const node = bloom(texture(new Texture()), 0.15, 0.4, 0.9) as unknown as BloomNode
      vi.spyOn(node, 'dispose')
      made.push(node)
      return node as never
    }
  }

  it('rebuilds when a stage is added or removed, so a bloom toggle takes effect', () => {
    const withBloom = step('bloom')
    const { rerender } = renderInSky(<SkyEffects haze={false} dither={false} after={withBloom} />)
    expect(output()).toBe('bloom(scene)')
    rerender(<SkyEffects haze={false} dither={false} />)
    expect(output()).toBe('scene')
    rerender(<SkyEffects haze={false} dither={false} after={withBloom} />)
    expect(output()).toBe('bloom(scene)')
    // A new function for the same stage (an inline arrow) does not rebuild.
    const builds = pipeline.builds
    rerender(<SkyEffects haze={false} dither={false} after={step('bloom')} />)
    expect(pipeline.builds).toBe(builds)
  })

  it('disposes the effect nodes a callback made once a rebuild or unmount drops them', () => {
    vi.useFakeTimers()
    const made: BloomNode[] = []
    const after = bloomAfter(made)
    const { rerender, unmount } = renderInSky(<SkyEffects haze={false} after={after} />)
    expect(made).toHaveLength(1)
    // A rebuild for another reason: the callback makes a new bloom, the old one is freed.
    rerender(<SkyEffects haze={false} fog after={after} />)
    expect(made).toHaveLength(2)
    vi.advanceTimersByTime(500)
    expect(made[0].dispose).toHaveBeenCalledTimes(1)
    expect(made[1].dispose).not.toHaveBeenCalled()
    // Turning the stage off frees the live one.
    rerender(<SkyEffects haze={false} fog />)
    vi.advanceTimersByTime(500)
    expect(made[1].dispose).toHaveBeenCalledTimes(1)
    rerender(<SkyEffects haze={false} fog after={after} />)
    unmount()
    vi.advanceTimersByTime(500)
    expect(made[2].dispose).toHaveBeenCalledTimes(1)
  })

  it('keeps a node the caller reuses across builds', () => {
    vi.useFakeTimers()
    const made: BloomNode[] = []
    const shared = bloomAfter(made)(node('scene') as never, {} as never) as unknown as BloomNode
    const after: SkyEffectsCompose = () => shared as never
    const { rerender } = renderInSky(<SkyEffects haze={false} after={after} />)
    rerender(<SkyEffects haze={false} fog after={after} />)
    vi.advanceTimersByTime(500)
    expect(shared.dispose).not.toHaveBeenCalled()
  })
})

describe('<SkyClouds>', () => {
  it('publishes its layer with the build options and withdraws it on unmount', () => {
    const ref = createRef<CloudLayer>()
    const { context, unmount } = renderInSky(<SkyClouds ref={ref} steps={32} />)
    const entry = context.clouds.get()!
    expect(entry.layer).toBe(ref.current)
    expect(entry.build).toEqual({ ...CLOUD_BUILD_DEFAULTS, steps: 32 })
    unmount()
    expect(context.clouds.get()).toBeNull()
  })

  it('applies live options in place and republishes only on build options', () => {
    const { context, rerender } = renderInSky(<SkyClouds coverage={0.81} top={5000} />)
    const entry = context.clouds.get()!
    expect(entry.layer.coverage.value).toBeCloseTo(0.5)
    expect(entry.layer.top.value).toBe(5000)
    rerender(<SkyClouds coverage={0.81} />)
    // A removed option returns to its default.
    expect(entry.layer.top.value).toBe(4000)
    expect(context.clouds.get()).toBe(entry)
    rerender(<SkyClouds coverage={0.81} temporal={false} />)
    expect(context.clouds.get()).not.toBe(entry)
    expect(context.clouds.get()!.layer).toBe(entry.layer)
  })

  it('tracks the planet frame and keeps frames coming for the wind', () => {
    const { context } = renderInSky(<SkyClouds />)
    context.frame.planetCenter = new Vector3(0, -6360e3, 0)
    root.state.invalidate.mockClear()
    advance()
    expect(context.clouds.get()!.layer.planetCenter).toBe(context.frame.planetCenter)
    expect(root.state.invalidate).toHaveBeenCalled()
  })
})

describe('<SkyEffects> without aerial perspective', () => {
  it('logs and renders without haze', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const context = createSkyContext()
    context.fake.aerialPerspectiveTexture = null
    renderInSky(<SkyEffects />, context)
    expect(error).toHaveBeenCalledWith(expect.stringContaining('enableAerialPerspective'))
    expect(output()).toBe('dither(scene)')
    expect(argsOf(context.fake.log, 'applyHaze')).toEqual([])
  })
})
