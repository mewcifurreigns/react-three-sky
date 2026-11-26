// Stand-in for `@react-three/fiber`: the two hooks the bindings use.
import { useEffect, useRef } from 'react'
import { PerspectiveCamera, Scene } from 'three/webgpu'
import { vi } from 'vitest'

export interface FakeRootState {
  renderer: { logarithmicDepthBuffer: boolean }
  scene: Scene
  camera: PerspectiveCamera
  invalidate: ReturnType<typeof vi.fn>
}

export interface FrameOptions {
  phase?: string
  after?: string
  before?: string
}

type FrameCallback = (state: FakeRootState, delta: number) => void

interface Subscription {
  callback: { current: FrameCallback }
  options: FrameOptions | undefined
}

export const root = {
  state: createState(),
  frames: new Set<Subscription>(),
}

function createState(): FakeRootState {
  return {
    renderer: { logarithmicDepthBuffer: false },
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    invalidate: vi.fn(),
  }
}

/** Fresh state between tests. */
export function resetRoot(): void {
  root.state = createState()
  root.frames.clear()
}

/** Run every subscribed frame callback once, in subscription order. */
export function advance(delta = 1 / 60): void {
  for (const sub of [...root.frames]) sub.callback.current(root.state, delta)
}

/** The options each live `useFrame` subscription was registered with. */
export function frameOptions(): (FrameOptions | undefined)[] {
  return [...root.frames].map((s) => s.options)
}

export function useThree<T>(selector: (state: FakeRootState) => T): T {
  return selector(root.state)
}

export function useFrame(callback: FrameCallback, options?: FrameOptions): void {
  const ref = useRef(callback)
  ref.current = callback
  useEffect(() => {
    const sub: Subscription = { callback: ref, options }
    root.frames.add(sub)
    return () => {
      root.frames.delete(sub)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export type Vector3 = [number, number, number]
