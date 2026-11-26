import { uniform } from 'three/tsl'
import { Vector2, Vector3 } from 'three/webgpu'

/** Live cloud settings: uniforms, changed without recompiling. */
export interface CloudLayerOptions {
  /** Approximate fraction of the sky covered by cloud, `0..1`. Default `0.4`. */
  coverage?: number
  /** Extinction per metre at full density. Higher is thicker, darker cloud. Default `0.04`. */
  density?: number
  /** Cloud base above the ground, metres. Default `1500`. */
  bottom?: number
  /** Cloud tops above the ground, metres. Default `4000`. */
  top?: number
  /** Size of the main billows, metres per tile of the shape noise. Default `4500`. */
  shapeScale?: number
  /** Size of the edge erosion, metres per tile of the detail noise. Default `700`. */
  detailScale?: number
  /** How much the detail noise erodes edges into wisps, `0..1`. Default `0.35`. */
  detail?: number
  /** Size of the cloud/clear-sky patches, metres per tile of the coverage noise. Default `30000`. */
  weatherScale?: number
  /** How strongly coverage varies between patches. `0` = uniform coverage. Default `1.2`. */
  weatherContrast?: number
  /** Wind in m/s along world X and Z. Default `[8, 3]`. */
  wind?: readonly [number, number]
  /** Upward drift of the noise in m/s: clouds slowly change shape. Default `0.8`. */
  evolution?: number
  /** Forward-scattering anisotropy (silver lining). Default `0.75`. */
  forwardScattering?: number
  /** Back-scattering anisotropy (negative). Default `-0.25`. */
  backScattering?: number
  /** Weight of the back-scattering lobe, `0..1`. Default `0.3`. */
  backScatteringWeight?: number
  /** Multiple-scattering strength, `0..1`: brightens the cores and shadowed sides. Default `0.5`. */
  multipleScattering?: number
  /** Sunlight multiplier. Default `1`. */
  sunIntensity?: number
  /** Skylight multiplier. Default `1`. */
  ambientIntensity?: number
  /** Longest stretch of cloud marched along a view ray, metres. Default `120000`. */
  maxDistance?: number
}

/** Compile-time settings: a change rebuilds the effect. */
export interface CloudBuildOptions {
  /** Samples per view ray. Default `64`. */
  steps?: number
  /** Samples per light ray (self-shadowing). Default `6`. */
  lightSteps?: number
  /** March resolution relative to the drawing buffer. Default `0.5`. */
  resolution?: number
  /**
   * Accumulate frames: jittered samples are averaged over time, so fewer
   * steps look smooth. Off renders each frame on its own. Default `true`.
   */
  temporal?: boolean
}

export const CLOUD_DEFAULTS: Required<CloudLayerOptions> = {
  coverage: 0.4,
  density: 0.04,
  bottom: 1500,
  top: 4000,
  shapeScale: 4500,
  detailScale: 700,
  detail: 0.35,
  weatherScale: 30000,
  weatherContrast: 1.2,
  wind: [8, 3],
  evolution: 0.8,
  forwardScattering: 0.75,
  backScattering: -0.25,
  backScatteringWeight: 0.3,
  multipleScattering: 0.5,
  sunIntensity: 1,
  ambientIntensity: 1,
  maxDistance: 120000,
}

export const CLOUD_BUILD_DEFAULTS: Required<CloudBuildOptions> = {
  steps: 64,
  lightSteps: 6,
  resolution: 0.5,
  temporal: true,
}

/**
 * One cloud layer: a spherical shell around the planet between `bottom` and
 * `top`, so it curves away at the horizon and wraps the planet in orbit
 * views. Holds the uniforms the effect reads; `set()` changes them live.
 */
export class CloudLayer {
  /** Internal coverage threshold (see `coverageToThreshold`), not the 0..1 fraction. */
  readonly coverage = uniform(coverageToThreshold(CLOUD_DEFAULTS.coverage))
  readonly density = uniform(CLOUD_DEFAULTS.density)
  readonly bottom = uniform(CLOUD_DEFAULTS.bottom)
  readonly top = uniform(CLOUD_DEFAULTS.top)
  readonly shapeScale = uniform(CLOUD_DEFAULTS.shapeScale)
  readonly detailScale = uniform(CLOUD_DEFAULTS.detailScale)
  readonly detail = uniform(CLOUD_DEFAULTS.detail)
  readonly weatherScale = uniform(CLOUD_DEFAULTS.weatherScale)
  readonly weatherContrast = uniform(CLOUD_DEFAULTS.weatherContrast)
  readonly forwardScattering = uniform(CLOUD_DEFAULTS.forwardScattering)
  readonly backScattering = uniform(CLOUD_DEFAULTS.backScattering)
  readonly backScatteringWeight = uniform(CLOUD_DEFAULTS.backScatteringWeight)
  readonly multipleScattering = uniform(CLOUD_DEFAULTS.multipleScattering)
  readonly sunIntensity = uniform(CLOUD_DEFAULTS.sunIntensity)
  readonly ambientIntensity = uniform(CLOUD_DEFAULTS.ambientIntensity)
  readonly maxDistance = uniform(CLOUD_DEFAULTS.maxDistance)
  /** Accumulated wind displacement (m), advanced every frame. */
  readonly windOffset = uniform(new Vector3())

  /** World-space wind in m/s (x, z) and the upward evolution speed. */
  readonly wind = new Vector2(...CLOUD_DEFAULTS.wind)
  evolution = CLOUD_DEFAULTS.evolution

  /**
   * Planet centre in world metres when the sky runs in planet mode
   * (`<Sky planetCenter>`), `null` for flat ground. In flat mode the
   * coverage pattern is anchored to world X/Z; in planet mode to the sphere.
   */
  planetCenter: Vector3 | null = null

  constructor(options: CloudLayerOptions = {}) {
    this.set({ ...CLOUD_DEFAULTS, ...options })
  }

  /** Apply options; unset ones keep their current value. */
  set(options: CloudLayerOptions): this {
    const scalar = (key: Exclude<keyof CloudLayerOptions, 'wind' | 'evolution' | 'coverage'>) => {
      const value = options[key]
      if (value !== undefined) this[key].value = value
    }
    if (options.coverage !== undefined) this.coverage.value = coverageToThreshold(options.coverage)
    scalar('density')
    scalar('bottom')
    scalar('top')
    scalar('shapeScale')
    scalar('detailScale')
    scalar('detail')
    scalar('weatherScale')
    scalar('weatherContrast')
    scalar('forwardScattering')
    scalar('backScattering')
    scalar('backScatteringWeight')
    scalar('multipleScattering')
    scalar('sunIntensity')
    scalar('ambientIntensity')
    scalar('maxDistance')
    if (options.wind) this.wind.set(options.wind[0], options.wind[1])
    if (options.evolution !== undefined) this.evolution = options.evolution
    return this
  }

  /** Advance the wind by `delta` seconds. */
  advance(delta: number): void {
    // Not wrapped: a wrap would jump the pattern. At 8 m/s float32 keeps
    // centimetre precision for days of runtime.
    const o = this.windOffset.value
    o.x += this.wind.x * delta
    o.y += this.evolution * delta
    o.z += this.wind.y * delta
  }
}

/**
 * Maps the user-facing coverage (fraction of vertical columns with an
 * optical depth above 0.5, measured over the noise with the default shape
 * settings) to the density threshold the shader uses. Piecewise linear
 * through the measured points.
 */
const COVERAGE_TABLE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.01, 0.1],
  [0.06, 0.2],
  [0.12, 0.25],
  [0.22, 0.3],
  [0.32, 0.34],
  [0.44, 0.38],
  [0.58, 0.42],
  [0.69, 0.46],
  [0.81, 0.5],
  [0.91, 0.55],
  [0.96, 0.6],
  [1, 0.7],
]

export function coverageToThreshold(coverage: number): number {
  const c = Math.min(1, Math.max(0, coverage))
  for (let i = 1; i < COVERAGE_TABLE.length; i++) {
    const [u1, t1] = COVERAGE_TABLE[i]
    if (c <= u1) {
      const [u0, t0] = COVERAGE_TABLE[i - 1]
      return t0 + ((c - u0) / (u1 - u0)) * (t1 - t0)
    }
  }
  return COVERAGE_TABLE[COVERAGE_TABLE.length - 1][1]
}
