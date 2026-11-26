import {
  Break,
  Fn,
  If,
  Loop,
  PI,
  clamp,
  context,
  cubeTexture,
  dot,
  exp,
  float,
  interleavedGradientNoise,
  length,
  logarithmicDepthToViewZ,
  max,
  min,
  mix,
  nodeObject,
  normalize,
  perspectiveDepthToViewZ,
  reference,
  saturate,
  screenCoordinate,
  smoothstep,
  select,
  sqrt,
  texture,
  texture3D,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import {
  HalfFloatType,
  Matrix4,
  NodeMaterial,
  NodeUpdateType,
  QuadMesh,
  RenderTarget,
  RendererUtils,
  TempNode,
  Vector2,
  Vector3,
} from 'three/webgpu'
import type { Camera, Node, NodeBuilder, NodeFrame, PassNode, Texture, TextureNode } from 'three/webgpu'
import type { SkyBaker, SkyInstance } from '../types.js'
import type { CloudBuildOptions } from './CloudLayer.js'
import { CLOUD_BUILD_DEFAULTS, CloudLayer } from './CloudLayer.js'
import { acquireCloudNoise, releaseCloudNoise } from './noise.js'
import type { CloudNoiseTextures } from './noise.js'

// TSL values are dynamically typed graph nodes; the shader code below is
// written against this alias rather than three's per-type generics.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any

const _quad = /*@__PURE__*/ new QuadMesh(new NodeMaterial())
const _size = /*@__PURE__*/ new Vector2()
let _rendererState: RendererUtils.RendererState | undefined

/** Distance (km) at which the billows start fading to their mean, and over which. */
const LOD_START_KM = 25
const LOD_RANGE_KM = 100

/**
 * Diffuse multiple scattering: radiance per unit sun illuminance at
 * `multipleScattering = 1` and zero optical depth (≈ 0.63/π), and the
 * fraction of the optical depth it is attenuated by.
 */
const DIFFUSE_GAIN = 0.2
const DIFFUSE_EXTINCTION = 0.3

/** Temporal blend weight of the history (per frame). */
const HISTORY_WEIGHT = 0.9

export interface ApplyCloudsOptions extends CloudBuildOptions {
  sky: SkyInstance
  scenePass: PassNode
  layer: CloudLayer
  /** Must match the renderer's `logarithmicDepthBuffer`. Default `false`. */
  logarithmicDepthBuffer?: boolean
}

/**
 * Volumetric clouds composited over `color`, lit by the sky.
 *
 * Marches the layer's shell at reduced resolution into a half-float target
 * (in-scattered light premultiplied, transmittance in alpha), accumulates it
 * over frames with reprojection, then upsamples it over the scene at full
 * resolution behind geometry that stands in front of the cloud layer. Sky
 * pixels with clouds also receive the atmosphere between camera and cloud
 * (the sky's aerial-perspective volume), so put the result after
 * `applyHaze` / `applyFog` in the chain.
 */
export function applyClouds(color: Node, options: ApplyCloudsOptions): Node {
  return nodeObject(new CloudsNode(color, options)) as unknown as Node
}

class CloudsNode extends TempNode {
  static get type(): string {
    return 'CloudsNode'
  }

  private readonly colorNode: Node
  private readonly scenePass: PassNode
  private readonly camera: Camera
  private readonly baker: SkyBaker
  private readonly layer: CloudLayer
  private readonly options: Required<CloudBuildOptions>
  private readonly logDepth: boolean
  private readonly noise: CloudNoiseTextures

  private readonly marchTarget: RenderTarget
  private readonly history: [RenderTarget, RenderTarget]
  private historyIndex = 0
  private historyValid = false
  private readonly marchMaterial = new NodeMaterial()
  private readonly resolveMaterial = new NodeMaterial()

  // Per-frame uniforms.
  private readonly invProj = uniform(new Matrix4())
  private readonly cameraWorld = uniform(new Matrix4())
  private readonly prevViewProj = uniform(new Matrix4())
  private readonly lowResolution = uniform(new Vector2(1, 1))
  private readonly jitterOffset = uniform(0)
  private readonly planetMode = uniform(0)
  private readonly planetCenter = uniform(new Vector3())

  // The sky's haze uniforms, shared so clouds and geometry get the same atmosphere.
  private readonly hazeStrength: Node
  private readonly apDistanceScale: Node
  private readonly hazeAltitudeStart: Node
  private readonly hazeAltitudeEnd: Node

  /** The clouds the composite reads: the march target or the latest history. */
  private readonly cloudTexture: TextureNode
  /** History read by the resolve pass (swapped every frame). */
  private readonly historyTexture: TextureNode
  private lastTime = -1
  private frameIndex = 0

  constructor(colorNode: Node, options: ApplyCloudsOptions) {
    super('vec4')
    this.colorNode = colorNode
    this.scenePass = options.scenePass
    this.camera = options.scenePass.camera
    this.baker = options.sky.baker as SkyBaker
    this.layer = options.layer
    this.logDepth = options.logarithmicDepthBuffer ?? false
    this.options = {
      steps: options.steps ?? CLOUD_BUILD_DEFAULTS.steps,
      lightSteps: options.lightSteps ?? CLOUD_BUILD_DEFAULTS.lightSteps,
      resolution: options.resolution ?? CLOUD_BUILD_DEFAULTS.resolution,
      temporal: options.temporal ?? CLOUD_BUILD_DEFAULTS.temporal,
    }
    this.updateBeforeType = NodeUpdateType.FRAME
    this.noise = acquireCloudNoise()

    // Created at their defaults when nothing has set them yet; `<Sky>` sets
    // all four on mount.
    const sky = options.sky
    if (!sky._hazeStrength) sky.setHazeStrength(1)
    if (!sky._apDistanceScale) sky.setAerialPerspectiveDistanceScale(1)
    if (!sky._hazeAltStart) sky.setHazeAltitudeBlend({ startKm: 50 })
    if (!sky._hazeAltEnd) sky.setHazeAltitudeBlend({ endKm: 100 })
    this.hazeStrength = sky._hazeStrength
    this.apDistanceScale = sky._apDistanceScale
    this.hazeAltitudeStart = sky._hazeAltStart
    this.hazeAltitudeEnd = sky._hazeAltEnd

    const targetOptions = { type: HalfFloatType, depthBuffer: false }
    this.marchTarget = new RenderTarget(1, 1, targetOptions)
    this.marchTarget.texture.name = 'SkyClouds.march'
    this.history = [new RenderTarget(1, 1, targetOptions), new RenderTarget(1, 1, targetOptions)]
    this.history[0].texture.name = 'SkyClouds.history0'
    this.history[1].texture.name = 'SkyClouds.history1'

    this.cloudTexture = texture(this.options.temporal ? this.history[0].texture : this.marchTarget.texture)
    this.historyTexture = texture(this.history[1].texture)
    this.marchMaterial.name = 'SkyClouds.march'
    this.resolveMaterial.name = 'SkyClouds.resolve'
  }

  override updateBefore(frame: NodeFrame): boolean | undefined {
    const renderer = frame.renderer
    if (!renderer) return undefined
    _rendererState = RendererUtils.resetRendererState(renderer, _rendererState as RendererUtils.RendererState)

    // Size.
    const size = renderer.getDrawingBufferSize(_size)
    const width = Math.max(1, Math.round(size.x * this.options.resolution))
    const height = Math.max(1, Math.round(size.y * this.options.resolution))
    if (this.marchTarget.width !== width || this.marchTarget.height !== height) {
      this.marchTarget.setSize(width, height)
      this.history[0].setSize(width, height)
      this.history[1].setSize(width, height)
      this.historyValid = false
    }
    this.lowResolution.value.set(width, height)

    // Camera and planet frame.
    const camera = this.camera
    camera.updateMatrixWorld()
    this.invProj.value.copy(camera.projectionMatrixInverse)
    this.cameraWorld.value.copy(camera.matrixWorld)
    const center = this.layer.planetCenter
    this.planetMode.value = center ? 1 : 0
    if (center) this.planetCenter.value.copy(center)

    // Wind and jitter.
    const now = performance.now() * 0.001
    if (this.lastTime >= 0) this.layer.advance(Math.min(now - this.lastTime, 0.25))
    this.lastTime = now
    this.frameIndex = (this.frameIndex + 1) % 1024
    this.jitterOffset.value = this.frameIndex * 5.588238

    renderer.setClearColor(0x000000, 1)

    _quad.material = this.marchMaterial
    renderer.setRenderTarget(this.marchTarget)
    _quad.render(renderer)

    if (this.options.temporal) {
      const read = this.history[this.historyIndex]
      const write = this.history[1 - this.historyIndex]
      this.historyTexture.value = read.texture
      this.historyWeight.value = this.historyValid ? HISTORY_WEIGHT : 0
      _quad.material = this.resolveMaterial
      renderer.setRenderTarget(write)
      _quad.render(renderer)
      this.cloudTexture.value = write.texture
      this.historyIndex = 1 - this.historyIndex
      this.historyValid = true
      // This frame's view-projection, for the next frame's reprojection.
      this.prevViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    }

    RendererUtils.restoreRendererState(renderer, _rendererState)
    return undefined
  }

  private readonly historyWeight = uniform(0)

  override setup(builder: NodeBuilder): Node {
    const baker = this.baker
    const layer: N = this.layer
    const planetMode: N = this.planetMode
    const planetCenter: N = this.planetCenter
    const lowResolution: N = this.lowResolution
    const jitterOffset: N = this.jitterOffset
    const prevViewProj: N = this.prevViewProj
    const historyWeight: N = this.historyWeight
    const historyTexture: N = this.historyTexture
    const cloudTexture: N = this.cloudTexture
    const marchTexture: Texture = this.marchTarget.texture
    const atmosphere = baker.atmosphereUniforms as { bottomRadius: N; topRadius: N }
    const meshUniforms = baker.sky as unknown as {
      sunDirection: N
      luminanceScale: N
      sunColor: N
      upVector: N
      viewHeight: N
      skyLuminanceFactor: N
    }
    const transmittanceLut: Texture = baker.transmittanceLUT.texture
    // The camera-frustum aerial-perspective volume, when the sky builds one.
    const apLut = baker.aerialPerspectiveLUT
    const apTexture: Texture | null = apLut ? apLut.texture : null
    const apCoverageKm = apLut ? baker.apKmPerSlice * apLut.resolution.z : 1
    const hazeStrength: N = this.hazeStrength
    const apDistanceScale: N = this.apDistanceScale
    const hazeAltitudeStart: N = this.hazeAltitudeStart
    const hazeAltitudeEnd: N = this.hazeAltitudeEnd
    const skyCube = baker.cubeRenderTarget.texture
    const skyDepthEpsilon: N = baker.skyDepthEpsilon
    const steps = this.options.steps
    const lightSteps = this.options.lightSteps
    const depthNode: N = this.scenePass.getTextureNode('depth')
    const near: N = reference('near', 'float', this.camera)
    const far: N = reference('far', 'float', this.camera)
    const logDepth = this.logDepth
    const shapeTex = this.noise.shape
    const detailTex = this.noise.detail
    const invProj: N = this.invProj
    const cameraWorld: N = this.cameraWorld

    // --- geometry (planet frame: km, centred on the planet) ---------------

    const viewDirection = (u: N): N => {
      const ndc = vec2(u.x.mul(2).sub(1), float(1).sub(u.y.mul(2)))
      const mid = invProj.mul(vec4(ndc.x, ndc.y, 0.5, 1))
      return mid.xyz.div(mid.w)
    }
    const worldDirection = (rayView: N): N => normalize(cameraWorld.mul(vec4(rayView, 0)).xyz)
    const cameraPosition = (): N => cameraWorld.mul(vec4(0, 0, 0, 1)).xyz

    /** Distance (km) to the scene surface behind `u`; very large for sky. */
    const sceneDistanceKm = (rawDepth: N, rayView: N): N => {
      const viewZ: N = logDepth
        ? logarithmicDepthToViewZ(rawDepth, near, far)
        : perspectiveDepthToViewZ(rawDepth, near, far)
      const distance = viewZ.abs().div(max(rayView.normalize().z.abs(), 1e-6)).mul(0.001)
      return select(rawDepth.greaterThanEqual(float(1).sub(skyDepthEpsilon)), float(1e9), distance)
    }

    /** `vec3(near, far, discriminant)` of a ray (unit `rd`) against a sphere at the origin. */
    const sphere = (ro: N, rd: N, radius: N): N => {
      const b = dot(ro, rd)
      const c = dot(ro, ro).sub(radius.mul(radius))
      const disc = b.mul(b).sub(c)
      const s = sqrt(max(disc, 0))
      return vec3(b.negate().sub(s), b.negate().add(s), disc)
    }

    const planetRadius = (): N => atmosphere.bottomRadius
    const shellBottom = (): N => planetRadius().add(layer.bottom.mul(0.001))
    const shellTop = (): N => planetRadius().add(max(layer.top, layer.bottom.add(1)).mul(0.001))
    /** Camera in the planet frame: the sky's own convention (`upVector · viewHeight`). */
    const cameraPlanet = (): N =>
      normalize(meshUniforms.upVector).mul(max(meshUniforms.viewHeight, planetRadius().add(0.0001)))

    /** `vec3(start, end, valid)` of the part of the ray inside the cloud shell, km. */
    const segment = (ro: N, rd: N): N => {
      const camR = length(ro)
      const rB = shellBottom()
      const rT = shellTop()
      const inner = sphere(ro, rd, rB)
      const outer = sphere(ro, rd, rT)
      const ground = sphere(ro, rd, planetRadius())
      const hitsGround = ground.z.greaterThanEqual(0).and(ground.x.greaterThan(0))
      const innerAhead = inner.z.greaterThanEqual(0).and(inner.x.greaterThan(0))
      const below = camR.lessThan(rB)
      const above = camR.greaterThan(rT)
      const start = select(below, inner.y, select(above, outer.x, float(0)))
      const end = select(below, outer.y, select(innerAhead, inner.x, outer.y))
      const valid = select(
        below,
        hitsGround.not(),
        select(above, outer.z.greaterThanEqual(0).and(outer.x.greaterThan(0)), float(1).greaterThan(0)),
      )
      return vec3(start, end, select(valid.and(end.greaterThan(start)), float(1), float(0)))
    }

    // --- density -----------------------------------------------------------

    const remap = (v: N, a: N, b: N, c: N, d: N): N => v.sub(a).div(b.sub(a)).mul(d.sub(c)).add(c)

    /**
     * Density at world position `pw` (m), planet-frame position `pk` (km).
     * `withDetail: false` skips the erosion (light march, empty-space test).
     */
    const density = (pw: N, pk: N, lod: N, withDetail: boolean): N => {
      const h = saturate(length(pk).sub(shellBottom()).div(shellTop().sub(shellBottom())))
      // Rounded bases, tops tapering off.
      const profile = saturate(remap(h, float(0), float(0.1), float(0), float(1))).mul(
        saturate(remap(h, float(0.45), float(1), float(1), float(0))),
      )
      const moving = pw.add(layer.windOffset)

      // Coverage patches: anchored to world X/Z on flat ground, to the sphere in planet mode.
      const flatWeather = vec3(moving.x, 0, moving.z)
      const sphereWeather = normalize(pw.sub(planetCenter)).mul(planetRadius().mul(1000)).add(layer.windOffset)
      const weatherPos = select(planetMode.greaterThan(0.5), sphereWeather, flatWeather)
      // Two octaves: patches at `weatherScale`, and weather systems eight
      // times larger that matter from altitude and orbit.
      const weatherUvw = weatherPos.div(layer.weatherScale)
      const weather = texture3D(shapeTex, weatherUvw)
        .level(float(0))
        .g.mul(0.45)
        .add(texture3D(shapeTex, weatherUvw.mul(0.125).add(0.37)).level(float(0)).g.mul(0.55))
      // Zero coverage is clear sky everywhere, whatever the weather noise says.
      const localCoverage = saturate(layer.coverage.add(weather.sub(0.38).mul(layer.weatherContrast))).mul(
        saturate(layer.coverage.mul(20)),
      )

      // Far away the billows are smaller than a pixel and alias into a
      // grid: blend to the same noise eight times larger. Same statistics,
      // so coverage holds; distant cloud reads as larger masses.
      const shapeUvw = moving.div(layer.shapeScale)
      const shape = mix(
        texture3D(shapeTex, shapeUvw).level(float(0)),
        texture3D(shapeTex, shapeUvw.mul(0.125).add(0.21)).level(float(0)),
        lod,
      )
      const lowFbm = shape.g.mul(0.625).add(shape.b.mul(0.25)).add(shape.a.mul(0.125))
      const base = saturate(remap(shape.r, lowFbm.sub(1), float(1), float(0), float(1))).mul(profile)
      let cloud: N = saturate(remap(base, float(1).sub(localCoverage), float(1), float(0), float(1))).mul(localCoverage)

      if (withDetail) {
        const d = texture3D(detailTex, moving.div(layer.detailScale)).level(float(0))
        const highFbm = d.r.mul(0.625).add(d.g.mul(0.25)).add(d.b.mul(0.125))
        // Wispy at the base, billowy towards the tops.
        const modifier = mix(highFbm, float(1).sub(highFbm), saturate(h.mul(4)))
        // Far away, erode by the mean instead: same coverage, no aliasing.
        cloud = saturate(remap(cloud, mix(modifier, float(0.5), lod).mul(layer.detail), float(1), float(0), float(1)))
      }
      return cloud
    }

    // --- lighting ----------------------------------------------------------

    /** Transmittance from a point at radius `r` (km) to the top of the atmosphere, zenith cosine `mu`. */
    const transmittanceToTop = (r: N, mu: N): N => {
      const top = atmosphere.topRadius
      const bottom = atmosphere.bottomRadius
      const rr: N = clamp(r, bottom, top)
      const H: N = sqrt(max(top.mul(top).sub(bottom.mul(bottom)), 0))
      const rho: N = sqrt(max(rr.mul(rr).sub(bottom.mul(bottom)), 0))
      const disc: N = rr.mul(rr).mul(mu.mul(mu).sub(1)).add(top.mul(top))
      const d: N = max(
        rr
          .negate()
          .mul(mu)
          .add(sqrt(max(disc, 0))),
        0,
      )
      const dMin: N = top.sub(rr)
      const dMax: N = rho.add(H)
      const lutUv: N = vec2(d.sub(dMin).div(max(dMax.sub(dMin), 1e-20)), rho.div(max(H, 1e-20)))
      return texture(transmittanceLut, lutUv).level(float(0)).rgb
    }

    const henyeyGreenstein = (cosTheta: N, g: N): N => {
      const g2 = g.mul(g)
      const denom = float(1).add(g2).sub(g.mul(2).mul(cosTheta))
      return float(1)
        .sub(g2)
        .div(
          float(4)
            .mul(PI)
            .mul(denom.mul(sqrt(denom))),
        )
    }
    const phase = (cosTheta: N, scale: N): N =>
      mix(
        henyeyGreenstein(cosTheta, layer.forwardScattering.mul(scale)),
        henyeyGreenstein(cosTheta, layer.backScattering.mul(scale)),
        layer.backScatteringWeight,
      )

    // --- march (low resolution) -------------------------------------------

    const march = Fn(() => {
      const u = uv()
      const rayView = viewDirection(u)
      const dir = worldDirection(rayView).toVar()
      const camWorld = cameraPosition().toVar()
      const ro = cameraPlanet().toVar()
      const seg = segment(ro, dir).toVar()

      // Farthest scene depth under this low-res texel: clouds behind a
      // silhouette are still marched, the composite masks them per pixel.
      const texel = vec2(0.25).div(lowResolution)
      const d0 = depthNode.sample(u.add(texel.mul(vec2(-1, -1)))).x
      const d1 = depthNode.sample(u.add(texel.mul(vec2(1, -1)))).x
      const d2 = depthNode.sample(u.add(texel.mul(vec2(-1, 1)))).x
      const d3 = depthNode.sample(u.add(texel.mul(vec2(1, 1)))).x
      const sceneKm = sceneDistanceKm(max(max(d0, d1), max(d2, d3)), rayView)

      const start = seg.x.toVar()
      const end = min(min(seg.y, sceneKm), start.add(layer.maxDistance.mul(0.001))).toVar()

      const luminance = vec3(0).toVar()
      const transmittance = float(1).toVar()
      const weightedDistance = float(0).toVar()
      const weightSum = float(0).toVar()

      If(seg.z.greaterThan(0.5).and(end.greaterThan(start)), () => {
        const sun = normalize(meshUniforms.sunDirection)
        const sunRadiance = meshUniforms.sunColor.mul(meshUniforms.luminanceScale).mul(layer.sunIntensity)
        const cosTheta = dot(dir, sun)

        // Skylight: the sky cube around the entry point's local up, and the
        // ground below it. One set of samples per pixel.
        const entryUp: N = normalize(ro.add(dir.mul(start)))
        const reference: N = select(entryUp.y.abs().lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0))
        const side: N = normalize(reference.cross(entryUp))
        const side2: N = entryUp.cross(side)
        // Equal weights over the upper hemisphere's solid angle: zenith, two
        // at ~34° and two at ~10° elevation (the whiter horizon counts too).
        const sky = (d: N): N => cubeTexture(skyCube, normalize(d)).level(float(0)).rgb
        const skyAbove = sky(entryUp)
          .add(sky(entryUp.add(side.mul(1.5))))
          .add(sky(entryUp.sub(side2.mul(1.5))))
          .add(sky(entryUp.mul(0.18).sub(side)))
          .add(sky(entryUp.mul(0.18).add(side2)))
          .div(5)
        const skyBelow = cubeTexture(skyCube, entryUp.negate()).level(float(0)).rgb
        const ambientScale = layer.ambientIntensity

        const stepKm = end.sub(start).div(steps)
        const stepM = stepKm.mul(1000)
        const jitter = interleavedGradientNoise(screenCoordinate.xy.add(vec2(jitterOffset, 0)))
        const lightRange = min(float(1500), layer.top.sub(layer.bottom).max(100))

        Loop(steps, ({ i }: { i: N }) => {
          const t = start.add(float(i).add(jitter).mul(stepKm))
          const pk = ro.add(dir.mul(t))
          const pw = camWorld.add(dir.mul(t.mul(1000)))
          const lod = saturate(t.sub(LOD_START_KM).div(LOD_RANGE_KM))
          const sigma = density(pw, pk, lod, true).mul(layer.density)

          If(sigma.greaterThan(1e-5), () => {
            // Self-shadowing: optical depth towards the sun, steps growing quadratically.
            const opticalDepth = float(0).toVar()
            const previous = float(0).toVar()
            Loop(lightSteps, ({ i: j }: { i: N }) => {
              const f = float(j).add(1).div(lightSteps)
              const s = lightRange.mul(f.mul(f))
              const mid = previous.add(s).mul(0.5)
              const lpw = pw.add(sun.mul(mid))
              const lpk = pk.add(sun.mul(mid.mul(0.001)))
              opticalDepth.addAssign(density(lpw, lpk, lod, false).mul(s.sub(previous)))
              previous.assign(s)
            })
            opticalDepth.mulAssign(layer.density)

            // Sunlight reaching this point through the atmosphere; zero in the planet's shadow.
            const r = length(pk)
            const up = pk.div(r)
            const planet = sphere(pk, sun, planetRadius())
            const inShadow = planet.z.greaterThanEqual(0).and(planet.x.greaterThan(0))
            const sunAtPoint = select(inShadow, vec3(0), transmittanceToTop(r, dot(up, sun))).mul(sunRadiance)

            // Multiple scattering (Wrenninge 2013's decaying octaves, the
            // second softened), plus a diffuse term for the high orders that
            // make thick cloud reflect ~albedo/π from any side: without it
            // cloud tops seen from above are far too dark. It decays slowly
            // with depth, so bases stay grey.
            const ms = layer.multipleScattering
            const scatter = phase(cosTheta, float(1))
              .mul(exp(opticalDepth.negate()))
              .add(ms.mul(phase(cosTheta, ms)).mul(exp(opticalDepth.mul(ms).negate())))
              .add(ms.mul(DIFFUSE_GAIN).mul(exp(opticalDepth.mul(DIFFUSE_EXTINCTION).negate())))

            // Skylight, occluded towards the cloud bases (Schneider 2015's
            // height-based ambient): the sky above reaches the tops, the
            // ground bounce the bases.
            const h = saturate(r.sub(shellBottom()).div(shellTop().sub(shellBottom())))
            const ambient = mix(skyBelow.mul(0.3), skyAbove, h).mul(h.mul(0.65).add(0.35)).mul(ambientScale)

            // Powder: sunlit edges facing away from the viewer have had
            // little chance to scatter towards it, so they read darker.
            const powder = mix(
              float(1),
              float(1).sub(exp(opticalDepth.mul(2).negate())),
              float(0.5).sub(cosTheta.mul(0.5)).mul(0.6),
            )

            const source = sunAtPoint.mul(scatter).mul(powder).add(ambient).mul(sigma)
            const stepTransmittance = exp(sigma.mul(stepM).negate())
            // Energy-conserving integration over the step (Hillaire 2015).
            const integrated = source.sub(source.mul(stepTransmittance)).div(sigma)
            luminance.addAssign(transmittance.mul(integrated))
            const weight = transmittance.mul(float(1).sub(stepTransmittance))
            weightedDistance.addAssign(weight.mul(t))
            weightSum.addAssign(weight)
            transmittance.mulAssign(stepTransmittance)
          })

          If(transmittance.lessThan(0.01), () => {
            Break()
          })
        })

        // Aerial perspective between camera and cloud. Hillaire 2020 §5.4:
        // translucent media such as clouds take the same aerial perspective
        // as opaque geometry, from the camera-frustum AP volume (in-scatter
        // in RGB, 1 − mean transmittance in A). Read at the cloud's
        // opacity-weighted depth and scaled like the haze, so a cloud and a
        // mountain at the same distance get the same atmosphere.
        const front = select(weightSum.greaterThan(0), weightedDistance.div(max(weightSum, 1e-6)), start)
        const camR = length(ro)
        const strength = hazeStrength

        // Fallback outside the AP volume (past its depth range, or from high
        // altitude where the frustum volume loses accuracy, as the haze's
        // 'auto' policy also decides): camera→cloud transmittance from the
        // transmittance LUT (§5.2), in-scatter towards the sky behind.
        const pf = ro.add(dir.mul(front))
        const rf = length(pf)
        const muF = dot(pf.div(rf), dir)
        const forward = transmittanceToTop(camR, dot(ro.div(camR), dir)).div(
          max(transmittanceToTop(rf, muF), vec3(1e-4)),
        )
        const backward = transmittanceToTop(rf, muF.negate()).div(
          select(
            camR.greaterThanEqual(atmosphere.topRadius),
            vec3(1),
            max(transmittanceToTop(camR, dot(ro.div(camR), dir).negate()), vec3(1e-4)),
          ),
        )
        const useForward = muF.greaterThanEqual(0).and(camR.lessThan(atmosphere.topRadius))
        const lutTransmittance = mix(vec3(1), clamp(select(useForward, forward, backward), vec3(0), vec3(1)), strength)
        const skyAlong = cubeTexture(skyCube, dir).level(float(0)).rgb
        const attenuation: N = lutTransmittance.toVar()
        const inscatter: N = skyAlong.mul(vec3(1).sub(lutTransmittance)).toVar()

        if (apTexture) {
          const distKm = front.mul(apDistanceScale)
          const w: N = sqrt(saturate(distKm.div(apCoverageKm)))
          const apUvw: N = vec3(u.x, u.y, w)
          const ap = texture3D(apTexture, apUvw).level(float(0))
          const apInscatter = ap.rgb
            .mul(meshUniforms.luminanceScale)
            .mul(meshUniforms.sunColor)
            .mul(meshUniforms.skyLuminanceFactor)
            .mul(strength)
          const apOpacity = saturate(ap.a.mul(strength))
          const altitudeKm = camR.sub(planetRadius())
          const volumeWeight = float(1)
            .sub(smoothstep(hazeAltitudeStart, hazeAltitudeEnd, altitudeKm))
            .mul(float(1).sub(smoothstep(apCoverageKm * 0.85, apCoverageKm, distKm)))
          attenuation.assign(mix(attenuation, vec3(float(1).sub(apOpacity)), volumeWeight))
          inscatter.assign(mix(inscatter, apInscatter, volumeWeight))
        }

        // In-scatter only where the cloud covers: the sky behind already
        // carries its own atmosphere.
        luminance.assign(luminance.mul(attenuation).add(inscatter.mul(float(1).sub(transmittance))))
      })

      return vec4(luminance, transmittance)
    })

    // --- temporal resolve (low resolution) --------------------------------

    const resolve = Fn(() => {
      const u = uv()
      const current: N = texture(marchTexture, u).level(float(0))
      const texel = vec2(1).div(lowResolution)
      const low = current.toVar()
      const high = current.toVar()
      for (const [x, y] of NEIGHBOURS) {
        const s: N = texture(marchTexture, u.add(texel.mul(vec2(x, y)))).level(float(0))
        low.assign(min(low, s))
        high.assign(max(high, s))
      }

      // Reproject through the cloud layer's entry point (or 2 km inside it).
      const rayView = viewDirection(u)
      const dir = worldDirection(rayView)
      const ro = cameraPlanet()
      const seg = segment(ro, dir)
      const distanceKm = select(seg.x.greaterThan(0), seg.x, float(2))
      const point = cameraPosition().add(dir.mul(distanceKm.mul(1000)))
      const clip = prevViewProj.mul(vec4(point, 1))
      const prevUv = vec2(clip.x.div(clip.w).mul(0.5).add(0.5), float(0.5).sub(clip.y.div(clip.w).mul(0.5)))
      const inside = prevUv.x
        .greaterThanEqual(0)
        .and(prevUv.x.lessThanEqual(1))
        .and(prevUv.y.greaterThanEqual(0))
        .and(prevUv.y.lessThanEqual(1))
        .and(clip.w.greaterThan(0))
      const history: N = clamp(historyTexture.sample(prevUv).level(float(0)), low, high)
      return mix(current, history, select(inside, historyWeight, float(0)))
    })

    // --- composite (full resolution, main graph) --------------------------

    const composite = Fn(() => {
      const base: N = this.colorNode
      const u = uv()
      const clouds: N = cloudTexture.sample(u)
      const rayView = viewDirection(u)
      const dir = worldDirection(rayView)
      const seg = segment(cameraPlanet(), dir)
      const sceneKm = sceneDistanceKm(depthNode.sample(u).x, rayView)
      // Geometry in front of the layer hides the clouds; sky and geometry
      // inside or behind it show them.
      const visible = select(seg.z.greaterThan(0.5).and(sceneKm.greaterThan(seg.x)), float(1), float(0))
      const rgb = base.rgb.mul(mix(float(1), clouds.a, visible)).add(clouds.rgb.mul(visible))
      return vec4(rgb, base.a)
    })

    // `getSharedContext` (r185+) is missing from @types/three.
    const shared = context((builder as NodeBuilder & { getSharedContext(): object }).getSharedContext())
    this.marchMaterial.contextNode = shared
    this.marchMaterial.fragmentNode = march()
    this.marchMaterial.needsUpdate = true
    this.resolveMaterial.contextNode = shared
    this.resolveMaterial.fragmentNode = resolve()
    this.resolveMaterial.needsUpdate = true

    // The scene pass renders before the clouds read its depth.
    this.scenePass.build(builder)
    return composite()
  }

  override dispose(): void {
    super.dispose()
    this.marchTarget.dispose()
    this.history[0].dispose()
    this.history[1].dispose()
    this.marchMaterial.dispose()
    this.resolveMaterial.dispose()
    releaseCloudNoise()
  }
}

const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
]
