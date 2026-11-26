import { useEffect, useRef } from 'react'
import type { Vector3 } from 'three/webgpu'
import { useSky } from './context.js'
import { bakerOf } from './context.js'

/**
 * Calls `listener` with the Y-up world sun direction on every sun move
 * (`timeOfDay`, `latitude`, `dayOfYear`, `sunDirection`, `north`), and once on
 * mount with the current direction. The vector is the baker's own: copy it to
 * keep it. No React re-render is involved; the latest `listener` is used.
 */
export function useSunListener(listener: (sunDirection: Vector3) => void): void {
  const sky = useSky()
  const ref = useRef(listener)
  ref.current = listener
  useEffect(() => {
    const baker = bakerOf(sky)
    const fn = (v: Vector3) => ref.current(v)
    const unsubscribe = baker.addSunListener(fn)
    fn(baker._sunVec)
    return unsubscribe
  }, [sky])
}

/**
 * Calls `listener` after every cube bake (a sun, atmosphere, exposure, grade
 * or camera-altitude change that re-rendered the sky cube). The latest
 * `listener` is used.
 */
export function useBakeListener(listener: () => void): void {
  const sky = useSky()
  const ref = useRef(listener)
  ref.current = listener
  useEffect(() => bakerOf(sky).addBakeListener(() => ref.current()), [sky])
}
