import type { DependencyList } from 'react'
import { useEffect, useRef, useState } from 'react'

/** Instances whose owner has disposed them. Setters skip these. */
const disposed = new WeakSet<object>()

/**
 * Create an object in an effect, dispose it in the cleanup. Returns `null`
 * until the first effect has run, then the live instance.
 *
 * `deps` are the construction inputs: when one changes the instance is
 * disposed and a new one built in the same commit. StrictMode's replayed
 * effect disposes the first instance and builds a second; only the live one
 * is ever returned after the commit.
 */
export function useOwned<T extends object>(
  create: () => T,
  dispose: (instance: T) => void,
  deps: DependencyList,
): T | null {
  const [instance, setInstance] = useState<T | null>(null)
  const createRef = useRef(create)
  const disposeRef = useRef(dispose)
  createRef.current = create
  disposeRef.current = dispose

  useEffect(() => {
    const value = createRef.current()
    setInstance(value)
    return () => {
      disposed.add(value)
      disposeRef.current(value)
      setInstance((current) => (current === value ? null : current))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return instance
}

/**
 * Run `apply` against the live instance whenever it or `deps` change. Skips a
 * disposed instance: in the commit that rebuilds it, effects of the same
 * render still see the old one.
 */
export function useApply<T extends object>(
  instance: T | null,
  apply: (instance: T) => void,
  deps: DependencyList,
): void {
  useEffect(() => {
    if (instance && !disposed.has(instance)) apply(instance)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instance, ...deps])
}
