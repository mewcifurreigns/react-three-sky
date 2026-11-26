import { describe, expect, it } from 'vitest'
import { Box3, BoxGeometry, DirectionalLight, Mesh, Vector3 } from 'three/webgpu'
import { applyShadow, resolveFitBox, SHADOW_CAMERA_DEFAULTS } from '../../src/internal/shadow.js'

const DEFAULTS = { mapSize: 2048, bias: -0.0001, normalBias: 0.05, radius: 1, camera: SHADOW_CAMERA_DEFAULTS }

describe('applyShadow', () => {
  it('writes the defaults', () => {
    const light = new DirectionalLight()
    applyShadow(light, {}, DEFAULTS)
    const { shadow } = light
    expect(shadow.mapSize.toArray()).toEqual([2048, 2048])
    expect([shadow.bias, shadow.normalBias, shadow.radius]).toEqual([-0.0001, 0.05, 1])
    const cam = shadow.camera
    expect([cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far]).toEqual([-50, 50, 50, -50, 1, 200000])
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
