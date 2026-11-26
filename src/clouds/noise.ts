import { Data3DTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three/webgpu'

/**
 * Tileable 3D noise volumes for the cloud density field, generated once on
 * the CPU and shared by every cloud layer (Schneider 2015, "The real-time
 * volumetric cloudscapes of Horizon Zero Dawn"):
 *
 * - `shape` (64³): R = Perlin-Worley, G/B/A = Worley fBm at increasing
 *   frequencies. Builds the billowy base shape.
 * - `detail` (32³): R/G/B = Worley fBm at increasing frequencies. Erodes the
 *   base shape's edges into wisps.
 *
 * Every octave uses an integer number of cells per tile, so both volumes wrap
 * seamlessly with `RepeatWrapping`.
 */
export interface CloudNoiseTextures {
  shape: Data3DTexture
  detail: Data3DTexture
}

export const SHAPE_SIZE = 64
export const DETAIL_SIZE = 32

let cache: CloudNoiseTextures | null = null
let users = 0
let generation = 0

/**
 * The shared noise volumes. Pair every call with `releaseCloudNoise()`.
 *
 * The volumes start out zero, which the density function reads as clear
 * sky, and are filled in time-sliced chunks (about 1 s of work on a slow
 * CPU, spread so no frame blocks for more than a few ms). Clouds appear once
 * both are filled.
 */
export function acquireCloudNoise(): CloudNoiseTextures {
  if (!cache) {
    const shape = createVolume(SHAPE_SIZE, 'SkyClouds.shape')
    const detail = createVolume(DETAIL_SIZE, 'SkyClouds.detail')
    cache = { shape, detail }
    const id = ++generation
    runSliced(
      (function* () {
        yield* generateShape(SHAPE_SIZE, shape.image.data as Uint8Array)
        yield* generateDetail(DETAIL_SIZE, detail.image.data as Uint8Array)
      })(),
      () => id === generation,
      () => {
        shape.needsUpdate = true
        detail.needsUpdate = true
      },
    )
  }
  users++
  return cache
}

/** Frees the volumes once the last user releases them. */
export function releaseCloudNoise(): void {
  users = Math.max(0, users - 1)
  if (users === 0 && cache) {
    cache.shape.dispose()
    cache.detail.dispose()
    cache = null
    generation++
  }
}

/** Runs `work` in chunks of about `budgetMs`, yielding to the event loop between them. */
function runSliced(work: Generator<void>, alive: () => boolean, done: () => void, budgetMs = 6): void {
  const step = () => {
    if (!alive()) return
    const end = performance.now() + budgetMs
    while (performance.now() < end) {
      if (work.next().done) {
        done()
        return
      }
    }
    setTimeout(step, 0)
  }
  setTimeout(step, 0)
}

function createVolume(size: number, name: string): Data3DTexture {
  const texture = new Data3DTexture(new Uint8Array(size * size * size * 4), size, size, size)
  texture.name = name
  texture.format = RGBAFormat
  texture.type = UnsignedByteType
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.wrapR = RepeatWrapping
  texture.generateMipmaps = false
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

function* generateShape(size: number, out: Uint8Array): Generator<void> {
  const n = size * size * size
  const worley4 = yield* worleyVolume(size, 4, 11)
  const worley8 = yield* worleyVolume(size, 8, 23)
  const worley16 = yield* worleyVolume(size, 16, 37)
  const worley32 = yield* worleyVolume(size, 32, 53)
  const perlin = yield* perlinFbmVolume(size, 4, 4, 71)
  for (let i = 0; i < n; i++) {
    if ((i & 4095) === 0) yield
    const wFbm = worley4[i] * 0.625 + worley8[i] * 0.25 + worley16[i] * 0.125
    // Perlin-Worley: Perlin fBm remapped into the Worley fBm's range, which
    // gives connected, billowy blobs instead of Perlin's ridges.
    const perlinWorley = remap(perlin[i], 0, 1, wFbm, 1)
    out[i * 4] = toByte(perlinWorley)
    out[i * 4 + 1] = toByte(wFbm)
    out[i * 4 + 2] = toByte(worley8[i] * 0.625 + worley16[i] * 0.25 + worley32[i] * 0.125)
    out[i * 4 + 3] = toByte(worley16[i] * 0.75 + worley32[i] * 0.25)
  }
}

function* generateDetail(size: number, out: Uint8Array): Generator<void> {
  const n = size * size * size
  const worley2 = yield* worleyVolume(size, 2, 97)
  const worley4 = yield* worleyVolume(size, 4, 101)
  const worley8 = yield* worleyVolume(size, 8, 131)
  const worley16 = yield* worleyVolume(size, 16, 149)
  for (let i = 0; i < n; i++) {
    if ((i & 4095) === 0) yield
    out[i * 4] = toByte(worley2[i] * 0.625 + worley4[i] * 0.25 + worley8[i] * 0.125)
    out[i * 4 + 1] = toByte(worley4[i] * 0.625 + worley8[i] * 0.25 + worley16[i] * 0.125)
    out[i * 4 + 2] = toByte(worley8[i] * 0.75 + worley16[i] * 0.25)
    out[i * 4 + 3] = 255
  }
}

/** Inverted Worley (F1) noise, `cells` cells per tile edge, values in [0, 1]. */
function* worleyVolume(size: number, cells: number, seed: number): Generator<void, Float32Array> {
  // One feature point per cell.
  const points = new Float32Array(cells * cells * cells * 3)
  for (let z = 0; z < cells; z++) {
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const c = (z * cells + y) * cells + x
        points[c * 3] = x + hash01(x, y, z, seed)
        points[c * 3 + 1] = y + hash01(x, y, z, seed + 1)
        points[c * 3 + 2] = z + hash01(x, y, z, seed + 2)
      }
    }
  }

  const out = new Float32Array(size * size * size)
  const scale = cells / size
  for (let z = 0; z < size; z++) {
    yield
    const pz = (z + 0.5) * scale
    const cz = Math.floor(pz)
    for (let y = 0; y < size; y++) {
      const py = (y + 0.5) * scale
      const cy = Math.floor(py)
      for (let x = 0; x < size; x++) {
        const px = (x + 0.5) * scale
        const cx = Math.floor(px)
        let minDist2 = Infinity
        for (let dz = -1; dz <= 1; dz++) {
          const nz = cz + dz
          const wz = wrap(nz, cells)
          const oz = nz - wz
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy
            const wy = wrap(ny, cells)
            const oy = ny - wy
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx
              const wx = wrap(nx, cells)
              const ox = nx - wx
              const c = ((wz * cells + wy) * cells + wx) * 3
              // Wrapped neighbours keep their unwrapped position, so the
              // pattern tiles.
              const ddx = points[c] + ox - px
              const ddy = points[c + 1] + oy - py
              const ddz = points[c + 2] + oz - pz
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz
              if (d2 < minDist2) minDist2 = d2
            }
          }
        }
        // F1 in cell units peaks near √3/2; ×1.2 spreads it over [0, 1].
        out[(z * size + y) * size + x] = 1 - Math.min(1, Math.sqrt(minDist2) * 1.2)
      }
    }
  }
  return out
}

/** Tileable Perlin fBm, base `cells` per tile edge, remapped to [0, 1]. */
function* perlinFbmVolume(size: number, cells: number, octaves: number, seed: number): Generator<void, Float32Array> {
  const out = new Float32Array(size * size * size)
  let amplitude = 1
  let total = 0
  for (let o = 0; o < octaves; o++) {
    const period = cells << o
    const scale = period / size
    for (let z = 0; z < size; z++) {
      yield
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (z * size + y) * size + x
          out[i] += amplitude * perlin((x + 0.5) * scale, (y + 0.5) * scale, (z + 0.5) * scale, period, seed + o * 7)
        }
      }
    }
    total += amplitude
    amplitude *= 0.5
  }
  // Perlin is within about ±0.9 of 0; centre on 0.5.
  for (let i = 0; i < out.length; i++) {
    if ((i & 4095) === 0) yield
    out[i] = clamp01((out[i] / total) * 0.8 + 0.5)
  }
  return out
}

function perlin(x: number, y: number, z: number, period: number, seed: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const z0 = Math.floor(z)
  const fx = x - x0
  const fy = y - y0
  const fz = z - z0
  const u = fade(fx)
  const v = fade(fy)
  const w = fade(fz)
  const g = (ix: number, iy: number, iz: number, dx: number, dy: number, dz: number) => {
    const h = hashInt(wrap(ix, period), wrap(iy, period), wrap(iz, period), seed) % 12
    const [gx, gy, gz] = GRADIENTS[h]
    return gx * dx + gy * dy + gz * dz
  }
  const n000 = g(x0, y0, z0, fx, fy, fz)
  const n100 = g(x0 + 1, y0, z0, fx - 1, fy, fz)
  const n010 = g(x0, y0 + 1, z0, fx, fy - 1, fz)
  const n110 = g(x0 + 1, y0 + 1, z0, fx - 1, fy - 1, fz)
  const n001 = g(x0, y0, z0 + 1, fx, fy, fz - 1)
  const n101 = g(x0 + 1, y0, z0 + 1, fx - 1, fy, fz - 1)
  const n011 = g(x0, y0 + 1, z0 + 1, fx, fy - 1, fz - 1)
  const n111 = g(x0 + 1, y0 + 1, z0 + 1, fx - 1, fy - 1, fz - 1)
  return lerp(lerp(lerp(n000, n100, u), lerp(n010, n110, u), v), lerp(lerp(n001, n101, u), lerp(n011, n111, u), v), w)
}

const GRADIENTS: readonly (readonly [number, number, number])[] = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
]

function hashInt(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(seed, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return h >>> 0
}

function hash01(x: number, y: number, z: number, seed: number): number {
  return hashInt(x, y, z, seed) / 4294967296
}

const wrap = (i: number, n: number) => ((i % n) + n) % n
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const remap = (v: number, a: number, b: number, c: number, d: number) => c + ((v - a) / (b - a)) * (d - c)
const toByte = (v: number) => Math.round(clamp01(v) * 255)
