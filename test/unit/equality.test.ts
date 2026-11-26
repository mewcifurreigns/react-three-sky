import { describe, expect, it } from 'vitest'
import { Color, Euler, MeshBasicMaterial, Quaternion, Vector2, Vector3 } from 'three/webgpu'
import { structuralEqual } from '../../src/internal/equality.js'

describe('structuralEqual', () => {
  it('compares primitives with Object.is', () => {
    expect(structuralEqual(1, 1)).toBe(true)
    expect(structuralEqual(NaN, NaN)).toBe(true)
    expect(structuralEqual(0, -0)).toBe(false)
    expect(structuralEqual('a', 'b')).toBe(false)
    expect(structuralEqual(null, undefined)).toBe(false)
  })

  it('compares plain objects and arrays by value, recursively', () => {
    expect(structuralEqual({ a: 1, b: { c: [1, 2] } }, { a: 1, b: { c: [1, 2] } })).toBe(true)
    expect(structuralEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(structuralEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true)
    expect(structuralEqual([1, 2], [1, 2, 3])).toBe(false)
    expect(structuralEqual([1], { 0: 1 })).toBe(false)
    expect(structuralEqual({ 0: 1 }, [1])).toBe(false)
    expect(structuralEqual(Object.assign(Object.create(null), { a: 1 }), { a: 1 })).toBe(true)
  })

  it('compares three math values with equals()', () => {
    expect(structuralEqual(new Vector3(1, 2, 3), new Vector3(1, 2, 3))).toBe(true)
    expect(structuralEqual(new Vector3(1, 2, 3), new Vector3(1, 2, 4))).toBe(false)
    expect(structuralEqual(new Color('#ff0000'), new Color(1, 0, 0))).toBe(true)
    expect(structuralEqual(new Euler(1, 0, 0), new Euler(1, 0, 0))).toBe(true)
    expect(structuralEqual(new Quaternion(), new Quaternion())).toBe(true)
    expect(structuralEqual({ v: [new Vector2(1, 1)] }, { v: [new Vector2(1, 1)] })).toBe(true)
  })

  it('never equates different math types', () => {
    expect(structuralEqual(new Vector3(), new Color(0, 0, 0))).toBe(false)
    expect(structuralEqual(new Vector3(1, 2, 3), { x: 1, y: 2, z: 3 })).toBe(false)
  })

  it('compares everything else by identity', () => {
    const material = new MeshBasicMaterial()
    expect(structuralEqual(material, material)).toBe(true)
    expect(structuralEqual(new MeshBasicMaterial(), new MeshBasicMaterial())).toBe(false)
    const fn = () => {}
    expect(structuralEqual(fn, fn)).toBe(true)
    expect(
      structuralEqual(
        () => {},
        () => {},
      ),
    ).toBe(false)
  })
})
