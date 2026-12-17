/** Target edge length (m) of a default ground plane's tiles. */
export const GROUND_TILE = 40
/** Cap on the default plane's segments per side (2 × 256² triangles). */
export const GROUND_MAX_SEGMENTS = 256
/** Bounds of the default plane size (m). */
export const GROUND_MIN_SIZE = 2000
export const GROUND_MAX_SIZE = 200000

/**
 * Default plane edge length for a camera's `far`: four times it, so the edge
 * stays beyond the far plane while the camera roams up to ~`far` from the
 * origin, clamped to 2–200 km.
 */
export function groundSizeFor(far: number | undefined): number {
  if (far === undefined || !Number.isFinite(far) || far <= 0) return GROUND_MAX_SIZE
  return Math.min(GROUND_MAX_SIZE, Math.max(GROUND_MIN_SIZE, 4 * far))
}

/**
 * Default segments per side for a plane of `size`: ~40 m tiles, capped. A
 * single quad 100 km across is clipped by the GPU against a near plane a few
 * centimetres out, and its interpolated depth is unstable; small tiles are not.
 */
export function groundSegmentsFor(size: number): number {
  return Math.min(GROUND_MAX_SEGMENTS, Math.max(1, Math.ceil(size / GROUND_TILE)))
}
