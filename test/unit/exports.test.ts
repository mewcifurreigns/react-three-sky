import { describe, expect, it } from 'vitest'

// The public surface of each entry point. A change here is an API change.
describe('entry points', () => {
  it('react-three-sky', async () => {
    expect(Object.keys(await import('../../src/index.js')).sort()).toEqual([
      'GroundedSkybox',
      'Sky',
      'SkyAmbient',
      'SkyGround',
      'SkyHelper',
      'SkyMesh',
      'SkyMoon',
      'SkyMoonlight',
      'SkyStars',
      'SkySun',
      'useBakeListener',
      'useSky',
      'useSkyBaker',
      'useSkyOptional',
      'useSkySun',
      'useSunListener',
    ])
  })

  it('react-three-sky/effects', async () => {
    expect(Object.keys(await import('../../src/effects/index.js')).sort()).toEqual([
      'CLOUD_BUILD_DEFAULTS',
      'CLOUD_DEFAULTS',
      'CloudLayer',
      'SkyClouds',
      'SkyEffects',
      'applyClouds',
      'coverageToThreshold',
    ])
  })

  it('react-three-sky/editor', async () => {
    expect(Object.keys(await import('../../src/editor/index.js'))).toEqual(['SkyEditor'])
  })
})
