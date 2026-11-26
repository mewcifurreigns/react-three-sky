// Stand-in for `@react-three/tsl`'s `useRenderPipeline`: records the
// callbacks and runs them against a fake pipeline on mount and on every
// `rebuild()`, the way the real hook does.
import { useEffect, useRef } from 'react'
import { vi } from 'vitest'

export interface FakeNode {
  label: string
  dispose: ReturnType<typeof vi.fn>
}

export const node = (label: string): FakeNode => ({ label, dispose: vi.fn() })

export interface FakePipelineState {
  passes: { scenePass: { getTextureNode(): FakeNode } }
  renderPipeline: { outputNode: FakeNode | null; outputColorTransform: boolean }
}

type Callback = (state: FakePipelineState) => void

export const pipeline = {
  builds: 0,
  rebuilds: 0,
  state: createState(),
  options: undefined as { persist?: boolean } | undefined,
}

function createState(): FakePipelineState {
  return {
    passes: { scenePass: { getTextureNode: () => node('scene') } },
    renderPipeline: { outputNode: null, outputColorTransform: true },
  }
}

export function resetPipeline(): void {
  pipeline.builds = 0
  pipeline.rebuilds = 0
  pipeline.state = createState()
  pipeline.options = undefined
}

export function useRenderPipeline(main: Callback, setup?: Callback, options?: { persist?: boolean }) {
  const callbacks = useRef({ main, setup })
  callbacks.current = { main, setup }
  pipeline.options = options

  const handle = useRef<{ rebuild: () => void; renderPipeline: object; build: () => void } | null>(null)
  if (!handle.current) {
    const build = () => {
      pipeline.builds++
      callbacks.current.setup?.(pipeline.state)
      callbacks.current.main(pipeline.state)
    }
    handle.current = {
      build,
      rebuild: () => {
        pipeline.rebuilds++
        build()
      },
      renderPipeline: pipeline.state.renderPipeline,
    }
  }

  useEffect(() => handle.current?.build(), [])

  return handle.current
}
