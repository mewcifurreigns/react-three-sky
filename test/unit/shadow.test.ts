import { describe, expect, it } from 'vitest'
import { Box3, BoxGeometry, DirectionalLight, Mesh, Vector3 } from 'three/webgpu'
import {
  applyShadow,
  fitShadowDepth,
  fitShadowToBox,
  hasAutoDepth,
  resolveFitBox,
  SHADOW_CAMERA_DEFAULTS,
} from '../../src/internal/shadow.js'

const DEFAULTS = { mapSize: 2048, bias: -0.0001, normalBias: 0.05, radius: 1, camera: SHADOW_CAMERA_DEFAULTS }

describe('applyShadow', () => {
  it('writes the defaults', () => {
    const light = new DirectionalLight()
    applyShadow(light, {}, DEFAULTS)
    const { shadow } = light
    expect(shadow.mapSize.toArray()).toEqual([2048, 2048])
    expect([shadow.bias, shadow.normalBias, shadow.radius]).toEqual([-0.0001, 0.05, 1])
    const cam = shadow.camera
    expect([cam.left, cam.right, cam.top, cam.bottom]).toEqual([-50, 50, 50, -50])
  })

  it('leaves near/far to fitShadowDepth unless they are given', () => {
    expect(hasAutoDepth(undefined)).toBe(true)
    expect(hasAutoDepth({ camera: { left: -10 } })).toBe(true)
    expect(hasAutoDepth({ camera: { far: 500 } })).toBe(false)
    const light = new DirectionalLight()
    applyShadow(light, { camera: { near: 2, far: 300 } }, DEFAULTS)
    expect([light.shadow.camera.near, light.shadow.camera.far]).toEqual([2, 300])
  })

  it('merges partial settings and camera bounds over the defaults', () => {
    const light = new DirectionalLight()
    applyShadow(light, { mapSize: 512, radius: 3, camera: { left: -10, far: 500 } }, DEFAULTS)
    expect(light.shadow.mapSize.x).toBe(512)
    expect(light.shadow.radius).toBe(3)
    expect(light.shadow.bias).toBe(-0.0001)
    expect(light.shadow.camera.left).toBe(-10)
    expect(light.shadow.camera.right).toBe(50)
    expect(light.shadow.camera.far).toBe(500)
  })
})

describe('resolveFitBox', () => {
  const mesh = new Mesh(new BoxGeometry(2, 2, 2))
  mesh.position.set(10, 0, 0)

  it('copies a box', () => {
    const box = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1))
    const out = new Box3()
    expect(resolveFitBox(box, out)).toBe(out)
    expect(out.equals(box)).toBe(true)
  })

  it('measures an object in world space', () => {
    const out = resolveFitBox(mesh, new Box3())!
    expect(out.min.toArray()).toEqual([9, -1, -1])
    expect(out.max.toArray()).toEqual([11, 1, 1])
  })

  it('follows a ref and returns null while it is empty', () => {
    expect(resolveFitBox({ current: null }, new Box3())).toBeNull()
    expect(resolveFitBox({ current: mesh }, new Box3())?.max.x).toBe(11)
  })
})

/** A sun light `distance` from the origin at `elevation` degrees, above +x. */
function sunAt(elevation: number, distance = 50000): DirectionalLight {
  const light = new DirectionalLight()
  const e = (elevation * Math.PI) / 180
  light.position.set(Math.cos(e), Math.sin(e), 0).multiplyScalar(distance)
  return light
}

/** Whether a world point lies inside the light's shadow frustum. */
function inFrustum(light: DirectionalLight, point: Vector3): boolean {
  light.shadow.updateMatrices(light)
  const cam = light.shadow.camera
  const p = point.clone().applyMatrix4(cam.matrixWorldInverse)
  const eps = 1e-6
  return (
    p.x >= cam.left - eps &&
    p.x <= cam.right + eps &&
    p.y >= cam.bottom - eps &&
    p.y <= cam.top + eps &&
    -p.z >= cam.near - eps &&
    -p.z <= cam.far + eps
  )
}

describe('fitShadowDepth', () => {
  it('centres the depth range on the target, so the bias is centimetres, not metres', () => {
    const light = sunAt(70)
    applyShadow(light, {}, DEFAULTS)
    fitShadowDepth(light)
    const cam = light.shadow.camera
    expect(cam.near).toBeCloseTo(49900)
    expect(cam.far).toBeCloseTo(50100)
    // Normalized-depth bias in world metres: 1e-4 × 200 m = 2 cm (was ~20 m over 1..200 000).
    expect(Math.abs(light.shadow.bias) * (cam.far - cam.near)).toBeLessThan(0.05)
    // A caster 1 m above the ground and the ground under it are both inside.
    expect(inFrustum(light, new Vector3(0, 1, 0))).toBe(true)
    expect(inFrustum(light, new Vector3(0, 0, 0))).toBe(true)
  })

  it('follows a light that moved, and a custom radius', () => {
    const light = sunAt(30, 1000)
    light.target.position.set(10, 0, 0)
    fitShadowDepth(light, 20)
    const d = light.position.distanceTo(light.target.position)
    expect(light.shadow.camera.near).toBeCloseTo(d - 20)
    expect(light.shadow.camera.far).toBeCloseTo(d + 20)
  })
})

describe('fitShadowToBox', () => {
  const box = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1))
  // The tip of the box's shadow at a 10° sun: 2 m / tan(10°) beyond its far edge.
  const tip = new Vector3(-1 - 2 / Math.tan((10 * Math.PI) / 180), 0, 0)

  it("keeps a low sun's shadow on the ground inside the frustum", () => {
    const light = sunAt(10)
    fitShadowToBox(light, box)
    expect(inFrustum(light, tip)).toBe(true)
    for (const x of [-1, 1]) for (const y of [0, 2]) expect(inFrustum(light, new Vector3(x, y, 1))).toBe(true)
  })

  it('fits the box alone with ground: null (the old behaviour, which loses the tip)', () => {
    const light = sunAt(10)
    fitShadowToBox(light, box, { ground: null })
    expect(inFrustum(light, tip)).toBe(false)
  })

  it('extends to a raised ground and stops growing as the light sets', () => {
    const light = sunAt(10)
    fitShadowToBox(light, box, { ground: 1 })
    expect(inFrustum(light, new Vector3(-1 - 1 / Math.tan((10 * Math.PI) / 180), 1, 0))).toBe(true)
    const setting = sunAt(0.01)
    fitShadowToBox(setting, box)
    const cam = setting.shadow.camera
    expect(Number.isFinite(cam.near) && Number.isFinite(cam.far)).toBe(true)
    expect(cam.far - cam.near).toBeLessThan(200)
  })
})
