import { createSkyEditor } from '@pmndrs/sky/editor'
import type { SkyEditor as SkyEditorImpl, SkyEditorOptions } from '@pmndrs/sky/editor'
import { useFrame, useThree } from '@react-three/fiber'
import type { Ref, RefObject } from 'react'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useSky } from '../context.js'

export interface SkyEditorProps {
  /** Opens or closes the editor when it changes. The editor's own close button still works. Default `false`. */
  open?: boolean
  /** `'floating'` window over the canvas, or `'embedded'` in `container`. Default `'floating'`. */
  layout?: 'floating' | 'embedded'
  /** Element to mount into. Default `document.body`. Construction: a change rebuilds. */
  container?: HTMLElement | RefObject<HTMLElement | null>
  /** Opt-in local draft storage key. Construction. */
  storageKey?: string
  /** Effects your app has wired (informational). Construction. */
  capabilities?: SkyEditorOptions['capabilities']
  /** One completed grade gesture, import, preset change, rename or undo/redo. */
  onCommit?: SkyEditorOptions['onCommit']
  /** A committed physical settings control, with a detached settings snapshot. */
  onSettingsCommit?: SkyEditorOptions['onSettingsCommit']
  /** Suspend your own input handling while the editor has focus. */
  onFocusChange?: SkyEditorOptions['onFocusChange']
  /**
   * The editor wants to drive the sun (scrubbing, playback). Pause your own
   * time writes and return a release function, or `false` to refuse.
   * Without it the editor always gets control.
   */
  acquireSunControl?: SkyEditorOptions['acquireSunControl']
  ref?: Ref<SkyEditorImpl>
}

/**
 * The `@pmndrs/sky` grade and atmosphere editor over the live sky. Driven from
 * the frame loop: `update` before the sky updates, `render` after the scene.
 *
 * The editor writes the sky directly (`setGrade`, `setTimeOfDay`, ...). A
 * `<Sky>` prop re-applies its value when the prop changes, so author with the
 * editor and save its output (`onCommit`, `onSettingsCommit`) into your props.
 */
export function SkyEditor({
  open = false,
  layout,
  container,
  storageKey,
  capabilities,
  onCommit,
  onSettingsCommit,
  onFocusChange,
  acquireSunControl,
  ref,
}: SkyEditorProps) {
  const sky = useSky()
  const renderer = useThree((s) => s.renderer)
  const invalidate = useThree((s) => s.invalidate)
  const [editor, setEditor] = useState<SkyEditorImpl | null>(null)

  const callbacks = useRef({ onCommit, onSettingsCommit, onFocusChange, acquireSunControl })
  callbacks.current = { onCommit, onSettingsCommit, onFocusChange, acquireSunControl }
  const initialOpen = useRef(open)
  initialOpen.current = open
  const hasAcquire = acquireSunControl !== undefined

  useEffect(() => {
    const element = container && 'current' in container ? container.current : container
    const created = createSkyEditor({
      sky,
      renderer,
      container: element ?? undefined,
      open: initialOpen.current,
      layout,
      storageKey,
      capabilities,
      requestRender: () => invalidate(),
      onCommit: (event) => callbacks.current.onCommit?.(event),
      onSettingsCommit: (event) => callbacks.current.onSettingsCommit?.(event),
      onFocusChange: (focused) => callbacks.current.onFocusChange?.(focused),
      acquireSunControl: hasAcquire ? () => callbacks.current.acquireSunControl?.() ?? false : undefined,
    })
    setEditor(created)
    return () => {
      created.dispose()
      setEditor((current) => (current === created ? null : current))
    }
    // `capabilities` is informational and read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, renderer, container, layout, storageKey, hasAcquire, invalidate])

  useImperativeHandle(ref, () => editor as SkyEditorImpl, [editor])

  useEffect(() => {
    if (!editor || editor.isOpen === open) return
    if (open) editor.open()
    else editor.close()
    invalidate()
  }, [editor, open, invalidate])

  // Before the sky's own update (which runs after the `update` phase).
  useFrame(
    (_, delta) => {
      editor?.update(delta)
    },
    { phase: 'input' },
  )
  // After the scene (or render pipeline) has drawn.
  useFrame(
    () => {
      editor?.render()
    },
    { phase: 'finish' },
  )

  return null
}
