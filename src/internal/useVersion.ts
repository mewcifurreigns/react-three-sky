import { useRef } from 'react'
import { structuralEqual } from './equality.js'

interface VersionState {
  snapshot: unknown
  version: number
}

/**
 * A counter that changes only when `value` changes structurally (see
 * `structuralEqual`). Use it as an effect dependency in place of the value:
 *
 * ```ts
 * const v = useVersion(atmosphere)
 * useEffect(() => sky.setAtmosphere(atmosphere), [sky, v])
 * ```
 *
 * An inline object re-created on every render keeps the same version. A
 * `Vector3` or `Color` mutated in place does bump it, because the comparison
 * runs against a snapshot taken when the version last changed.
 */
export function useVersion(value: unknown): number {
  const state = useRef<VersionState | null>(null)
  if (state.current === null) {
    state.current = { snapshot: snapshot(value), version: 0 }
  } else if (!structuralEqual(state.current.snapshot, value)) {
    state.current = { snapshot: snapshot(value), version: state.current.version + 1 }
  }
  return state.current.version
}

/** Copy of the comparable parts of `value`: plain data and three math values. */
function snapshot(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value
  if (Array.isArray(value)) return value.map(snapshot)
  const proto = Object.getPrototypeOf(value)
  if (proto === Object.prototype || proto === null) {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) out[key] = snapshot(entry)
    return out
  }
  const record = value as { clone?: () => unknown; equals?: unknown }
  if (typeof record.clone === 'function' && typeof record.equals === 'function' && isMath(value)) {
    return record.clone()
  }
  return value
}

function isMath(value: object): boolean {
  const r = value as Record<string, unknown>
  return !!(
    r.isVector2 ||
    r.isVector3 ||
    r.isVector4 ||
    r.isColor ||
    r.isEuler ||
    r.isQuaternion ||
    r.isMatrix3 ||
    r.isMatrix4 ||
    r.isBox3 ||
    r.isSphere
  )
}
