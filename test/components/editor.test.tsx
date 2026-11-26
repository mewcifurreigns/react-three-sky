import { createSkyEditor } from '@pmndrs/sky/editor'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SkyEditor } from '../../src/editor/index.js'
import { advance, frameOptions, root } from '../mocks/fiber.js'
import { renderInSky } from '../utils.js'

vi.mock('@pmndrs/sky/editor', () => ({
  createSkyEditor: vi.fn((options: { open?: boolean }) => {
    const editor = {
      options,
      isOpen: !!options.open,
      open: vi.fn(() => (editor.isOpen = true)),
      close: vi.fn(() => (editor.isOpen = false)),
      update: vi.fn(),
      render: vi.fn(),
      dispose: vi.fn(),
    }
    return editor
  }),
}))

type FakeEditor = ReturnType<typeof createSkyEditor> & {
  options: Record<string, any>
  open: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
  update: ReturnType<typeof vi.fn>
  render: ReturnType<typeof vi.fn>
  dispose: ReturnType<typeof vi.fn>
}
const lastEditor = () => vi.mocked(createSkyEditor).mock.results.at(-1)!.value as FakeEditor

describe('<SkyEditor>', () => {
  it('creates the editor over the live sky and renderer', () => {
    const ref = createRef<unknown>()
    const { sky } = renderInSky(<SkyEditor open layout="embedded" storageKey="k" ref={ref as never} />)
    const editor = lastEditor()
    expect(editor.options.sky).toBe(sky)
    expect(editor.options.renderer).toBe(root.state.renderer)
    expect(editor.options).toMatchObject({ open: true, layout: 'embedded', storageKey: 'k' })
    expect(ref.current).toBe(editor)
    editor.options.requestRender()
    expect(root.state.invalidate).toHaveBeenCalled()
  })

  it('opens and closes from the prop', () => {
    const { rerender } = renderInSky(<SkyEditor />)
    const editor = lastEditor()
    rerender(<SkyEditor open />)
    expect(editor.open).toHaveBeenCalledOnce()
    rerender(<SkyEditor open={false} />)
    expect(editor.close).toHaveBeenCalledOnce()
  })

  it('updates in the input phase, renders in the finish phase', () => {
    renderInSky(<SkyEditor />)
    expect(frameOptions()).toEqual([{ phase: 'input' }, { phase: 'finish' }])
    advance(0.5)
    expect(lastEditor().update).toHaveBeenCalledWith(0.5)
    expect(lastEditor().render).toHaveBeenCalled()
  })

  it('calls the latest callbacks and only takes sun control when asked', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderInSky(<SkyEditor onCommit={first} />)
    const editor = lastEditor()
    expect(editor.options.acquireSunControl).toBeUndefined()
    rerender(<SkyEditor onCommit={second} />)
    editor.options.onCommit('event')
    expect(second).toHaveBeenCalledWith('event')
    expect(first).not.toHaveBeenCalled()

    const release = () => {}
    rerender(<SkyEditor onCommit={second} acquireSunControl={() => release} />)
    expect(editor.dispose).toHaveBeenCalled()
    expect(lastEditor().options.acquireSunControl()).toBe(release)
  })
})
