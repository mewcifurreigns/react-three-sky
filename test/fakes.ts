// A recording stand-in for the vanilla `Sky` and its helpers. Every method
// call is logged as `[name, ...args]`; methods without an explicit body are
// recorded no-ops. Shared state (scene slots, listeners, stars) behaves like
// the real thing where the bindings depend on it.
import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, Vector3 } from 'three/webgpu'
import type { Object3D, Scene } from 'three/webgpu'
import { vi } from 'vitest'
import { node } from './mocks/tsl.js'

export type Call = [string, ...unknown[]]

/** Names that read as vanilla setters/commands: missing ones become recorded no-ops. */
const COMMAND = /^(set|update|dispose|fit|enable|disable|_sync)/

/** Wrap `base` so that its methods are recorded, and missing command-like methods are recorded no-ops. */
export function recorder<T extends object>(base: T, log: Call[], prefix = ''): T & Record<string, any> {
  const proxy: any = new Proxy(base, {
    get(target, key, receiver) {
      const own = Reflect.get(target, key, receiver)
      if (typeof key === 'symbol') return own
      if (own !== undefined && typeof own !== 'function') return own
      if (own === undefined && !COMMAND.test(key)) return undefined
      if (key === 'constructor') return own
      const impl = own as ((...args: unknown[]) => unknown) | undefined
      return (...args: unknown[]) => {
        log.push([prefix + key, ...args])
        return impl?.apply(proxy, args)
      }
    },
  })
  return proxy
}

/** Method names called, in order, optionally filtered to a set. */
export function names(log: Call[], only?: readonly string[]): string[] {
  return log.map(([name]) => name).filter((name) => !only || only.includes(name))
}

/** Arguments of every call to `name`. */
export function argsOf(log: Call[], name: string): unknown[][] {
  return log.filter(([n]) => n === name).map(([, ...args]) => args)
}

/** Arguments of the latest call to `name`. */
export function lastArgs(log: Call[], name: string): unknown[] | undefined {
  return argsOf(log, name).at(-1)
}

function lightHelper(log: Call[], prefix: string, options: unknown) {
  const light = new DirectionalLight()
  const changeListeners = new Set<() => void>()
  return recorder(
    {
      options,
      light,
      castShadow: false,
      color: { set: (value: unknown) => log.push([prefix + 'color.set', value]) },
      attach(this: { light: DirectionalLight }, scene: Scene) {
        scene.add(this.light)
        return this
      },
      addChangeListener(fn: () => void) {
        changeListeners.add(fn)
        return () => changeListeners.delete(fn)
      },
      emitChange() {
        for (const fn of changeListeners) fn()
      },
      dispose(this: { light: DirectionalLight }) {
        this.light.removeFromParent()
      },
    },
    log,
    prefix,
  )
}

export type FakeHelper = ReturnType<typeof lightHelper>

export class FakeSky {
  static instances: FakeSky[] = []
  static reset(): void {
    FakeSky.instances = []
  }

  readonly log: Call[] = []
  readonly renderer: unknown
  readonly options: Record<string, unknown>
  readonly created = {
    suns: [] as FakeHelper[],
    moons: [] as FakeHelper[],
    moonlights: [] as any[],
    ambients: [] as any[],
    grounds: [] as any[],
    skyboxes: [] as any[],
  }

  _scene: Scene | null = null
  _ownsBackground = false
  _ownsEnvironment = false
  _hazeApplied = false
  needsUpdate = false
  state: 'ready' | 'disposed' = 'ready'
  aerialPerspectiveTexture: object | null = {}
  stars: any = null
  readonly gradeListeners = new Set<(grade: unknown) => void>()
  readonly compiled: Promise<void>
  readonly baker: any

  constructor(renderer?: unknown, options: Record<string, unknown> = {}) {
    this.renderer = renderer
    this.options = options
    this.compiled = Promise.resolve()
    this.baker = createBaker(this.log)
    const proxy = recorder(this, this.log)
    FakeSky.instances.push(proxy)
    return proxy
  }

  attach(scene: Scene, roles: { background: boolean; environment: boolean }) {
    this._scene = scene
    this._ownsBackground = roles.background
    this._ownsEnvironment = roles.environment
    return this
  }

  compileAsync() {
    return this.compiled
  }

  onGradeChange(fn: (grade: unknown) => void) {
    this.gradeListeners.add(fn)
    return () => this.gradeListeners.delete(fn)
  }

  enableStars() {
    this.stars ??= recorder({ milkyWayTexture: null as unknown, _ownsMilkyWayTexture: true }, this.log, 'stars.')
    return Promise.resolve()
  }

  disableStars() {
    this.stars = null
  }

  createSun(options: unknown) {
    const sun = lightHelper(this.log, 'sun.', options)
    this.created.suns.push(sun)
    return sun
  }

  createMoon(options: unknown) {
    const moon = lightHelper(this.log, 'moon.', options)
    this.created.moons.push(moon)
    return moon
  }

  createMoonlight(options: unknown) {
    const moonlight = recorder(
      {
        options,
        moon: lightHelper(this.log, 'moonlight.moon.', options),
        attach() {
          return this
        },
      },
      this.log,
      'moonlight.',
    )
    this.created.moonlights.push(moonlight)
    return moonlight
  }

  createAmbient(options: unknown) {
    const ambient = recorder(
      {
        options,
        attach() {
          return this
        },
      },
      this.log,
      'ambient.',
    )
    this.created.ambients.push(ambient)
    return ambient
  }

  createGround(options: { material?: unknown }) {
    const material = options.material ?? new MeshBasicMaterial()
    const ground = recorder(
      {
        options,
        material,
        mesh: { receiveShadow: false },
        attach() {
          return this
        },
      },
      this.log,
      'ground.',
    )
    this.created.grounds.push(ground)
    return ground
  }

  createGroundedSkybox(options: unknown) {
    const mesh = Object.assign(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), {
      options,
      followCamera: vi.fn(),
    })
    vi.spyOn(mesh.geometry, 'dispose')
    vi.spyOn(mesh.material as MeshBasicMaterial, 'dispose')
    this.created.skyboxes.push(mesh)
    return mesh
  }

  applyHaze(color: { label: string }) {
    this._hazeApplied = true
    return node(`haze(${color.label})`)
  }

  applyFog(color: { label: string }) {
    return node(`fog(${color.label})`)
  }

  dispose() {
    this.state = 'disposed'
  }
}

export type FakeSkyInstance = FakeSky & Record<string, any>

function createBaker(log: Call[]) {
  const sunListeners = new Set<(v: Vector3) => void>()
  const bakeListeners = new Set<() => void>()
  const sunVec = new Vector3(0, 1, 0)
  const liveSunDiscs = new Set<Object3D & { dispose(): void }>()
  const baker = {
    _sunVec: sunVec,
    _liveSunDiscs: liveSunDiscs,
    _compiled: true,
    addSunListener(fn: (v: Vector3) => void) {
      sunListeners.add(fn)
      return () => sunListeners.delete(fn)
    },
    addBakeListener(fn: () => void) {
      bakeListeners.add(fn)
      return () => bakeListeners.delete(fn)
    },
    emitSun(v: Vector3 = sunVec) {
      for (const fn of sunListeners) fn(v)
    },
    emitBake() {
      for (const fn of bakeListeners) fn()
    },
    get sunListenerCount() {
      return sunListeners.size
    },
    get bakeListenerCount() {
      return bakeListeners.size
    },
    createSkyMesh(options: unknown) {
      const mesh = Object.assign(new Mesh(new BoxGeometry(), new MeshBasicMaterial()), { options })
      // A live sun disc, parented to the mesh the way the baker does it.
      const disc = Object.assign(new Mesh(), { dispose: vi.fn() })
      mesh.add(disc)
      liveSunDiscs.add(disc)
      return mesh
    },
  }
  return recorder(baker, log, 'baker.')
}
