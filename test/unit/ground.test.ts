import { describe, expect, it } from 'vitest'
import { groundSegmentsFor, groundSizeFor } from '../../src/internal/ground.js'

describe('default ground plane', () => {
  it('is sized from the camera far, within 2–200 km', () => {
    expect(groundSizeFor(500)).toBe(2000)
    expect(groundSizeFor(5000)).toBe(20000)
    expect(groundSizeFor(200000)).toBe(200000)
    expect(groundSizeFor(undefined)).toBe(200000)
    expect(groundSizeFor(Infinity)).toBe(200000)
  })

  it('is tessellated into ~40 m tiles, at most 256 per side', () => {
    expect(groundSegmentsFor(2000)).toBe(50)
    expect(groundSegmentsFor(10)).toBe(1)
    expect(groundSegmentsFor(200000)).toBe(256)
  })
})
