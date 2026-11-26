import * as Vanilla from '@pmndrs/sky'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Box3, Mesh, MeshBasicMaterial, PerspectiveCamera, Texture, Vector3 } from 'three/webgpu'
import {
  GroundedSkybox,
  SkyAmbient,
  SkyGround,
  SkyHelper,
  SkyMesh,
  SkyMoon,
  SkyMoonlight,
  SkyStars,
  SkySun,
  useBakeListener,
  useSkyBaker,
  useSkySun,
  useSunListener,
} from '../../src/index.js'
import { argsOf, lastArgs, names } from '../fakes.js'
import { advance, root } from '../mocks/fiber.js'
import { createSkyContext, renderInSky } from '../utils.js'

describe('<SkySun>', () => {
  it('creates an attached sun from its props and registers it', () => {
    const seen: unknown[] = []
    function Probe() {
      seen.push(useSkySun())
      return null
    }
    const { sky } = renderInSky(
      <>
        <SkySun color="#ff0000" intensity={3} castShadow={false} distance={1000} />
        <Probe />
      </>,
    )
    const [sun] = sky.created.suns
    expect(sun.options).toMatchObject({ color: 0xff0000, intensity: 3, castShadow: false, distance: 1000 })
    expect(sun.light.parent).toBe(root.state.scene)
    expect(seen.at(-1)).toBe(sun)
  })

  it('applies physical before intensity and defaults intensity per mode', () => {
    const { sky, rerender } = renderInSky(<SkySun />)
    const sun = sky.created.suns[0]
    expect(names(sky.log, ['sun.setPhysical', 'sun.setIntensity'])).toEqual(['sun.setPhysical', 'sun.setIntensity'])
    expect(lastArgs(sky.log, 'sun.setIntensity')).toEqual([4])
    rerender(<SkySun physical />)
    expect(lastArgs(sky.log, 'sun.setIntensity')).toEqual([1])
    expect(sky.created.suns).toEqual([sun])
  })

  it('writes shadow settings and refits to shadowFit on every sun move', () => {
    const box = new Box3(new Vector3(-5, 0, -5), new Vector3(5, 2, 5))
    const { sky } = renderInSky(<SkySun shadow={{ mapSize: 1024, bias: -0.001 }} shadowFit={box} />)
    const sun = sky.created.suns[0]
    expect(sun.light.shadow.mapSize.x).toBe(1024)
    expect(sun.light.shadow.bias).toBe(-0.001)
    expect(argsOf(sky.log, 'sun.fitShadowToBox')).toHaveLength(1)
    sky.baker.emitSun()
    expect(argsOf(sky.log, 'sun.fitShadowToBox')).toHaveLength(2)
    expect((lastArgs(sky.log, 'sun.fitShadowToBox')![0] as Box3).equals(box)).toBe(true)
  })

  it('rebuilds on a new target and disposes on unmount', () => {
    const { sky, rerender, unmount } = renderInSky(<SkySun />)
    rerender(<SkySun target={new Mesh()} />)
    expect(sky.created.suns).toHaveLength(2)
    expect(argsOf(sky.log, 'sun.dispose')).toHaveLength(1)
    unmount()
    expect(argsOf(sky.log, 'sun.dispose')).toHaveLength(2)
    expect(sky.baker.sunListenerCount).toBe(0)
  })
})

describe('<SkyMoon> and <SkyMoonlight>', () => {
  it('follows the sun until a direction is given', () => {
    const { sky, rerender } = renderInSky(<SkyMoon phase={0.3} />)
    expect(sky.created.moons[0].options).toMatchObject({ phase: 0.3, intensity: 0.15, discColor: null })
    expect(names(sky.log, ['moon.setPhase', 'moon.setFollowSun'])).toEqual(['moon.setPhase', 'moon.setFollowSun'])
    rerender(<SkyMoon phase={0.3} direction={{ elevation: 30, azimuth: 90 }} />)
    expect(lastArgs(sky.log, 'moon.setDirection')).toEqual([{ elevation: 30, azimuth: 90 }])
    rerender(<SkyMoon phase={0.3} />)
    expect(names(sky.log).at(-1)).toBe('moon.setFollowSun')
  })

  it('rebuilds only on construction props', () => {
    const { sky, rerender } = renderInSky(<SkyMoon discColor="#ffffff" />)
    rerender(<SkyMoon discColor="#ffffff" intensity={1} />)
    expect(sky.created.moons).toHaveLength(1)
    rerender(<SkyMoon discColor="#ff0000" intensity={1} />)
    expect(sky.created.moons).toHaveLength(2)
  })

  it('routes moonlight disc and light props to its moon', () => {
    const { sky } = renderInSky(<SkyMoonlight moonIntensity={2} showDisc={false} color="#123456" />)
    expect(sky.created.moonlights[0].options).toMatchObject({ skyFill: true, moonIntensity: 2 })
    expect(lastArgs(sky.log, 'moonlight.setMoonIntensity')).toEqual([2])
    expect(lastArgs(sky.log, 'moonlight.moon.setDiscVisible')).toEqual([false])
    expect(lastArgs(sky.log, 'moonlight.moon.color.set')).toEqual(['#123456'])
  })
})

describe('<SkyAmbient>', () => {
  it('maps props onto night, day, fade and grade following', () => {
    const { sky, rerender } = renderInSky(<SkyAmbient intensity={2} dayIntensity={0.5} nightBelow={-10} />)
    expect(lastArgs(sky.log, 'ambient.setNight')).toEqual([{ color: '#7088c0', groundColor: '#121a2c', intensity: 2 }])
    expect(lastArgs(sky.log, 'ambient.setDay')).toEqual([{ color: '#ffffff', groundColor: '#6b6b6b', intensity: 0.5 }])
    expect(lastArgs(sky.log, 'ambient.setFade')).toEqual([-10, 3])
    sky.log.length = 0
    rerender(<SkyAmbient intensity={2} dayIntensity={0.5} nightBelow={-10} />)
    expect(names(sky.log)).toEqual([])
  })
})

describe('<SkyStars>', () => {
  it('enables stars on mount, updates in place and disables on unmount', () => {
    const ref = createRef<Vanilla.SkyNight>()
    const { sky, rerender, unmount } = renderInSky(<SkyStars count={100} ref={ref} />)
    expect(argsOf(sky.log, 'enableStars')[0]).toEqual([{ count: 100, seed: undefined, catalog: undefined }])
    expect(ref.current).toBe(sky.stars)
    rerender(<SkyStars count={100} twinkle={0} />)
    expect(lastArgs(sky.log, 'enableStars')![0]).toMatchObject({ count: 100, twinkle: 0, milkyWay: 0.25 })
    unmount()
    expect(argsOf(sky.log, 'disableStars')).toHaveLength(1)
  })

  it('binds a Milky Way texture only when it differs from the bound one', () => {
    const texture = new Texture()
    const { sky, rerender } = renderInSky(<SkyStars />)
    expect(argsOf(sky.log, 'stars.setMilkyWayTexture')).toEqual([])
    rerender(<SkyStars milkyWayTexture={texture} />)
    expect(argsOf(sky.log, 'stars.setMilkyWayTexture')).toEqual([[texture]])
  })
})

describe('<SkyGround>', () => {
  it('passes only the options that are set and keeps live props live', () => {
    const { sky, rerender } = renderInSky(<SkyGround size={100} color="red" />)
    const ground = sky.created.grounds[0]
    expect(ground.options).toEqual({ size: 100, color: 0xff0000, receiveShadow: true })
    rerender(<SkyGround size={100} color="red" visible={false} receiveShadow={false} />)
    expect(sky.created.grounds).toHaveLength(1)
    expect(lastArgs(sky.log, 'ground.setVisible')).toEqual([false])
    expect(ground.mesh.receiveShadow).toBe(false)
    rerender(<SkyGround size={200} color="red" />)
    expect(sky.created.grounds).toHaveLength(2)
  })

  it("never disposes a caller's material", () => {
    const material = new MeshBasicMaterial()
    const { sky, unmount } = renderInSky(<SkyGround material={material} />)
    const ground = sky.created.grounds[0]
    unmount()
    expect(argsOf(sky.log, 'ground.dispose')).toHaveLength(1)
    expect(ground.material).toBeUndefined()
  })
})

describe('<GroundedSkybox>', () => {
  it('follows the camera each frame and frees its own geometry and material', () => {
    const camera = new PerspectiveCamera()
    const { sky, unmount } = renderInSky(<GroundedSkybox height={2} camera={camera} />)
    const mesh = sky.created.skyboxes[0]
    expect(mesh.options).toEqual({ height: 2 })
    expect(mesh.parent).toBe(root.state.scene)
    advance()
    expect(mesh.followCamera).toHaveBeenCalledWith(camera)
    unmount()
    expect(mesh.parent).toBeNull()
    expect(mesh.geometry.dispose).toHaveBeenCalled()
    expect((mesh.material as MeshBasicMaterial).dispose).toHaveBeenCalled()
  })
})

describe('<SkyMesh>', () => {
  it('adds the live sky mesh, keeps it on the camera and releases its sun disc', () => {
    const { sky, rerender, unmount } = renderInSky(<SkyMesh scale={1000} />)
    const mesh = root.state.scene.children[0] as Mesh
    expect((mesh as Mesh & { options: unknown }).options).toEqual({ scale: 1000, showSunDisc: false })
    rerender(<SkyMesh scale={2000} visible={false} />)
    expect(mesh.scale.x).toBe(2000)
    expect(mesh.visible).toBe(false)
    root.state.camera.position.set(0, 400000, 0)
    advance()
    expect(mesh.position.toArray()).toEqual([0, 400000, 0])
    const [disc] = [...sky.baker._liveSunDiscs]
    unmount()
    expect(mesh.parent).toBeNull()
    expect(disc.dispose).toHaveBeenCalled()
    expect(sky.baker._liveSunDiscs.size).toBe(0)
    expect(argsOf(sky.log, '_syncSunDiscAttachment')).toHaveLength(1)
  })
})

describe('<SkyHelper>', () => {
  it('builds per size and disposes the replaced helper', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}) // <primitive> in a DOM test root
    const Helper = Vanilla.SkyHelper as unknown as { instances: (Mesh & { dispose: () => void })[] }
    const ref = createRef<Vanilla.SkyHelper>()
    const { rerender, unmount } = renderInSky(<SkyHelper size={5} ref={ref} />)
    const [first] = Helper.instances.slice(-1)
    expect(ref.current).toBe(first)
    rerender(<SkyHelper size={8} ref={ref} />)
    expect(first.dispose).toHaveBeenCalled()
    unmount()
    expect(Helper.instances.at(-1)!.dispose).toHaveBeenCalled()
  })
})

describe('listener hooks', () => {
  it('useSunListener fires on mount and on every sun move; useBakeListener on bakes', () => {
    const onSun = vi.fn()
    const onBake = vi.fn()
    let baker: unknown
    function Probe() {
      baker = useSkyBaker()
      useSunListener(onSun)
      useBakeListener(onBake)
      return null
    }
    const context = createSkyContext()
    const { sky, unmount } = renderInSky(<Probe />, context)
    expect(baker).toBe(sky.baker)
    expect(onSun).toHaveBeenCalledWith(sky.baker._sunVec)
    sky.baker.emitSun(new Vector3(1, 0, 0))
    expect(onSun.mock.calls.at(-1)![0].x).toBe(1)
    sky.baker.emitBake()
    expect(onBake).toHaveBeenCalledOnce()
    unmount()
    expect([sky.baker.sunListenerCount, sky.baker.bakeListenerCount]).toEqual([0, 0])
  })

  it('throws a named error outside <Sky>', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderInSky(<SkySun />, null as never)).toThrow('<SkySun> must be rendered inside <Sky>.')
  })
})
