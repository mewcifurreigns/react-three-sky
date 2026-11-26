import type { SkySun } from '@pmndrs/sky'
import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Vector3 } from 'three/webgpu'
import type { CloudBuildOptions, CloudLayer } from './clouds/CloudLayer.js'
import type { SkyBaker, SkyInstance } from './types.js'

/** A value with change notification, for `useSyncExternalStore`. */
export class Store<T> {
  private value: T
  private readonly listeners = new Set<() => void>()

  constructor(initial: T) {
    this.value = initial
  }

  get = (): T => this.value

  set(value: T): void {
    if (Object.is(value, this.value)) return
    this.value = value
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}

/** The cloud layer `<SkyClouds>` publishes for `<SkyEffects>` to render. */
export interface CloudEntry {
  layer: CloudLayer
  build: Required<CloudBuildOptions>
}

/** Per-frame facts about the sky's frame of reference, kept current by `<Sky>`. */
export interface SkyFrame {
  /** World-space planet centre in planet mode, `null` on flat ground. */
  planetCenter: Vector3 | null
}

/**
 * Suns mounted under one `<Sky>`, most recent last. `<SkyEffects>` reads the
 * latest one for light shafts when no `light` is given.
 */
export class SunRegistry {
  private readonly suns: SkySun[] = []
  private readonly listeners = new Set<() => void>()

  add(sun: SkySun): () => void {
    this.suns.push(sun)
    this.emit()
    return () => {
      const index = this.suns.indexOf(sun)
      if (index !== -1) {
        this.suns.splice(index, 1)
        this.emit()
      }
    }
  }

  current = (): SkySun | null => this.suns[this.suns.length - 1] ?? null

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit() {
    for (const listener of this.listeners) listener()
  }
}

/** @internal What `<Sky>` publishes to its subtree. */
export interface SkyContextValue {
  sky: SkyInstance
  suns: SunRegistry
  clouds: Store<CloudEntry | null>
  frame: SkyFrame
}

/** @internal */
export const SkyContext = createContext<SkyContextValue | null>(null)

/** @internal */
export function useSkyContext(caller: string): SkyContextValue {
  const value = useContext(SkyContext)
  if (!value) throw new Error(`${caller} must be rendered inside <Sky>.`)
  return value
}

/**
 * The vanilla `Sky` instance owned by the nearest `<Sky>`. Throws outside one.
 *
 * Stable until a construction prop of `<Sky>` changes; the subtree then
 * remounts against the new instance, so a value captured in an effect never
 * outlives the instance it came from.
 */
export function useSky(): SkyInstance {
  return useSkyContext('useSky()').sky
}

/** Like `useSky()`, but returns `null` outside `<Sky>` instead of throwing. */
export function useSkyOptional(): SkyInstance | null {
  return useContext(SkyContext)?.sky ?? null
}

/** The `SkyAtmosphereBaker` of the nearest `<Sky>`, typed (`sky.baker` is untyped upstream). */
export function useSkyBaker(): SkyBaker {
  return bakerOf(useSky())
}

/** The most recently mounted `<SkySun>` under the nearest `<Sky>`, or `null`. */
export function useSkySun(): SkySun | null {
  const { suns } = useSkyContext('useSkySun()')
  return useSyncExternalStore(suns.subscribe, suns.current, suns.current)
}

/** Typed `sky.baker`. Throws once the sky is disposed, like the getter. */
export function bakerOf(sky: SkyInstance): SkyBaker {
  return sky.baker as SkyBaker
}
