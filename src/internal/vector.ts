import { Vector3 } from 'three/webgpu'
import type { Vector3Like } from '../types.js'

/** A fresh `Vector3` from a tuple, or a clone of a `Vector3`. */
export function toVector3(value: Vector3Like): Vector3 {
  return value instanceof Vector3 ? value.clone() : new Vector3(value[0], value[1], value[2])
}
