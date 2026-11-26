import { afterEach, describe, expect, it, vi } from 'vitest'
import { CLOUD_BUILD_DEFAULTS, CLOUD_DEFAULTS, CloudLayer, coverageToThreshold } from '../../src/clouds/CloudLayer.js'
import { acquireCloudNoise, DETAIL_SIZE, releaseCloudNoise, SHAPE_SIZE } from '../../src/clouds/noise.js'

describe('coverageToThreshold', () => {
  it('maps the ends and clamps outside 0..1', () => {
    expect(coverageToThreshold(0)).toBe(0)
    expect(coverageToThreshold(1)).toBe(0.7)
    expect(coverageToThreshold(-1)).toBe(0)
    expect(coverageToThreshold(2)).toBe(0.7)
  })

  it('passes through the calibration points and interpolates between them', () => {
    expect(coverageToThreshold(0.44)).toBeCloseTo(0.38)
    expect(coverageToThreshold(0.81)).toBeCloseTo(0.5)
    expect(coverageToThreshold(0.5)).toBeCloseTo(0.38 + (0.06 / 0.14) * 0.04)
  })

  it('is strictly increasing', () => {
    let previous = -1
    for (let c = 0; c <= 1.0001; c += 0.01) {
      const t = coverageToThreshold(c)
      expect(t).toBeGreaterThan(previous)
      previous = t
    }
  })
})

describe('CloudLayer', () => {
  it('starts from the defaults', () => {
    const layer = new CloudLayer()
    expect(layer.coverage.value).toBeCloseTo(coverageToThreshold(CLOUD_DEFAULTS.coverage))
    expect(layer.density.value).toBe(CLOUD_DEFAULTS.density)
    expect(layer.bottom.value).toBe(1500)
    expect(layer.top.value).toBe(4000)
    expect(layer.wind.toArray()).toEqual([8, 3])
    expect(layer.evolution).toBe(0.8)
    expect(layer.planetCenter).toBeNull()
    expect(CLOUD_BUILD_DEFAULTS).toEqual({ steps: 64, lightSteps: 6, resolution: 0.5, temporal: true })
  })

  it('set() changes only the given options', () => {
    const layer = new CloudLayer().set({ coverage: 0.81, top: 6000, wind: [1, 2], evolution: 0 })
    expect(layer.coverage.value).toBeCloseTo(0.5)
    expect(layer.top.value).toBe(6000)
    expect(layer.bottom.value).toBe(1500)
    expect(layer.wind.toArray()).toEqual([1, 2])
    expect(layer.evolution).toBe(0)
  })

  it('advance() integrates wind on X/Z and evolution on Y', () => {
    const layer = new CloudLayer({ wind: [10, -4], evolution: 2 })
    layer.advance(0.5)
    layer.advance(1.5)
    expect(layer.windOffset.value.toArray()).toEqual([20, 4, -8])
  })
})

describe('cloud noise', () => {
  afterEach(() => {
    // Drop any cache a failed test left behind.
    for (let i = 0; i < 4; i++) releaseCloudNoise()
  })

  /** Run the time-sliced generator to completion. */
  async function generate() {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const noise = acquireCloudNoise()
    const versions = [noise.shape.version, noise.detail.version]
    await vi.runAllTimersAsync()
    vi.useRealTimers()
    return { noise, versions }
  }

  it('is shared and ref-counted', () => {
    const a = acquireCloudNoise()
    const b = acquireCloudNoise()
    expect(b).toBe(a)
    const dispose = vi.spyOn(a.shape, 'dispose')
    releaseCloudNoise()
    expect(dispose).not.toHaveBeenCalled()
    releaseCloudNoise()
    expect(dispose).toHaveBeenCalledOnce()
    expect(acquireCloudNoise()).not.toBe(a)
    releaseCloudNoise()
  })

  it('starts zero-filled and uploads once generated', async () => {
    const { noise, versions } = await generate()
    const { shape, detail } = noise
    expect([shape.image.width, shape.image.depth]).toEqual([SHAPE_SIZE, SHAPE_SIZE])
    expect([detail.image.width, detail.image.depth]).toEqual([DETAIL_SIZE, DETAIL_SIZE])
    expect(shape.version).toBeGreaterThan(versions[0])
    expect(detail.version).toBeGreaterThan(versions[1])
    expect((shape.image.data as Uint8Array).some((v) => v > 0)).toBe(true)
    releaseCloudNoise()
  }, 30000)

  it('tiles seamlessly and is deterministic', async () => {
    const first = await generate()
    const data = Uint8Array.from(first.noise.shape.image.data as Uint8Array)
    releaseCloudNoise()

    // Every channel wraps: the step across the tile edge is no larger than
    // the steepest step inside the volume.
    const n = SHAPE_SIZE
    const at = (x: number, y: number, z: number, c: number) => data[((z * n + y) * n + x) * 4 + c]
    for (let c = 0; c < 4; c++) {
      let inner = 0
      let seam = 0
      for (let z = 0; z < n; z += 7) {
        for (let y = 0; y < n; y += 5) {
          for (let x = 0; x < n - 1; x++) inner = Math.max(inner, Math.abs(at(x + 1, y, z, c) - at(x, y, z, c)))
          seam = Math.max(seam, Math.abs(at(0, y, z, c) - at(n - 1, y, z, c)))
          seam = Math.max(seam, Math.abs(at(y, 0, z, c) - at(y, n - 1, z, c)))
          seam = Math.max(seam, Math.abs(at(y, z, 0, c) - at(y, z, n - 1, c)))
        }
      }
      expect(seam).toBeLessThanOrEqual(inner)
    }

    const second = await generate()
    expect(Uint8Array.from(second.noise.shape.image.data as Uint8Array)).toEqual(data)
    releaseCloudNoise()
  }, 60000)

  it('is not uploaded when released before it finishes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const noise = acquireCloudNoise()
    const version = noise.shape.version
    releaseCloudNoise()
    await vi.runAllTimersAsync()
    expect(noise.shape.version).toBe(version)
  })
})
