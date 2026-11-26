/**
 * Structural equality for prop values that are rebuilt on every render
 * (`atmosphere={{ miePhaseG: 0.7 }}`, `sunDirection={{ ... }}`, `[r, g, b]`).
 *
 * - Plain objects (prototype `Object.prototype` or `null`) and arrays are
 *   compared key by key, recursively.
 * - three.js math values (`Vector2/3/4`, `Color`, `Euler`, `Quaternion`,
 *   `Matrix3/4`, `Box3`, `Sphere`) are compared with their own `equals`.
 * - Everything else (materials, textures, objects, `SkyGrade` instances,
 *   functions, refs) compares by identity. Comparing those structurally would
 *   treat two different materials with equal parameters as the same one, and
 *   a `SkyGrade` is meant to be shared by reference so edits apply live.
 */
export function structuralEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false

  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!structuralEqual(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(b)) return false

  if (isThreeMath(a)) {
    return isThreeMath(b) && a.constructor === b.constructor && a.equals(b)
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)
    if (keysA.length !== keysB.length) return false
    for (const key of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, key)) return false
      if (!structuralEqual(a[key], b[key])) return false
    }
    return true
  }

  return false
}

interface ThreeMathValue {
  equals(other: unknown): boolean
}

const MATH_FLAGS = [
  'isVector2',
  'isVector3',
  'isVector4',
  'isColor',
  'isEuler',
  'isQuaternion',
  'isMatrix3',
  'isMatrix4',
  'isBox3',
  'isSphere',
] as const

function isThreeMath(value: object): value is ThreeMathValue & object {
  const record = value as Record<string, unknown>
  if (typeof record.equals !== 'function') return false
  for (const flag of MATH_FLAGS) if (record[flag] === true) return true
  return false
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}
