import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { FakeSky } from './fakes.js'
import { resetRoot } from './mocks/fiber.js'
import { resetPipeline } from './mocks/tsl.js'

// The vanilla classes the bindings construct themselves; everything else
// (`FOG_DEFAULTS`, `ditherOutput`, types) is the real module.
vi.mock('@pmndrs/sky', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pmndrs/sky')>()
  const { Object3D } = await import('three/webgpu')
  class SkyHelper extends Object3D {
    static instances: SkyHelper[] = []
    constructor(
      readonly sky: unknown,
      readonly options?: { size?: number },
    ) {
      super()
      SkyHelper.instances.push(this)
    }
    override dispose = vi.fn()
  }
  return {
    ...actual,
    Sky: FakeSky,
    SkyHelper,
    ditherOutput: (color: { label: string }, options: unknown) => ({ label: `dither(${color.label})`, options }),
  }
})

beforeEach(() => {
  resetRoot()
  resetPipeline()
  FakeSky.reset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
