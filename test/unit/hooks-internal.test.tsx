import { renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Vector3 } from 'three/webgpu'
import { useApply, useOwned } from '../../src/internal/useOwned.js'
import { useVersion } from '../../src/internal/useVersion.js'

describe('useVersion', () => {
  it('keeps its version across structurally equal re-renders', () => {
    const { result, rerender } = renderHook(({ value }) => useVersion(value), {
      initialProps: { value: { a: 1, list: [1, 2] } as unknown },
    })
    expect(result.current).toBe(0)
    rerender({ value: { a: 1, list: [1, 2] } })
    expect(result.current).toBe(0)
    rerender({ value: { a: 2, list: [1, 2] } })
    expect(result.current).toBe(1)
    rerender({ value: undefined })
    expect(result.current).toBe(2)
  })

  it('bumps on in-place mutation of a math value', () => {
    const v = new Vector3(1, 2, 3)
    const { result, rerender } = renderHook(({ value }) => useVersion(value), { initialProps: { value: v } })
    rerender({ value: v })
    expect(result.current).toBe(0)
    v.x = 5
    rerender({ value: v })
    expect(result.current).toBe(1)
  })

  it('tracks other objects by identity', () => {
    const a = new Map()
    const { result, rerender } = renderHook(({ value }) => useVersion(value), { initialProps: { value: a } })
    rerender({ value: a })
    expect(result.current).toBe(0)
    rerender({ value: new Map() })
    expect(result.current).toBe(1)
  })
})

describe('useOwned / useApply', () => {
  it('creates after mount, rebuilds on dep change and disposes on unmount', () => {
    const create = vi.fn((n: number) => ({ n }))
    const dispose = vi.fn()
    const { result, rerender, unmount } = renderHook(
      ({ n }) =>
        useOwned(
          () => create(n),
          (i) => dispose(i),
          [n],
        ),
      { initialProps: { n: 1 } },
    )
    expect(result.current).toEqual({ n: 1 })
    rerender({ n: 1 })
    expect(create).toHaveBeenCalledTimes(1)

    const first = result.current
    rerender({ n: 2 })
    expect(dispose).toHaveBeenCalledWith(first)
    expect(result.current).toEqual({ n: 2 })

    const second = result.current
    unmount()
    expect(dispose).toHaveBeenLastCalledWith(second)
  })

  it('returns only the live instance under StrictMode', () => {
    const dispose = vi.fn()
    const { result } = renderHook(() => useOwned(() => ({}), dispose, []), { wrapper: StrictMode })
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(result.current).not.toBe(dispose.mock.calls[0][0])
    expect(result.current).not.toBeNull()
  })

  it('applies to the live instance and skips disposed ones', () => {
    const apply = vi.fn()
    const { rerender } = renderHook(
      ({ n, k }) => {
        const instance = useOwned(
          () => ({ n }),
          () => {},
          [n],
        )
        useApply(instance, (i) => apply(i.n, k), [k])
      },
      { initialProps: { n: 1, k: 'a' } },
    )
    expect(apply.mock.calls).toEqual([[1, 'a']])
    rerender({ n: 1, k: 'b' })
    expect(apply.mock.calls.at(-1)).toEqual([1, 'b'])
    apply.mockClear()
    // The rebuilding commit still sees the old (now disposed) instance: skipped.
    rerender({ n: 2, k: 'c' })
    expect(apply.mock.calls).toEqual([[2, 'c']])
  })
})
