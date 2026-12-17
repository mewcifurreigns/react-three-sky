import { ditherOutput } from '@pmndrs/sky'
import type { ApplyFogOptions, DitherOutputOptions, HazeShadowOptions, SkySun } from '@pmndrs/sky'
import { useThree } from '@react-three/fiber'
import { useRenderPipeline } from '@react-three/tsl'
import type { Ref, RefObject } from 'react'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Node } from 'three/webgpu'
import type { DirectionalLight, RenderPipeline } from 'three/webgpu'
import { applyClouds } from '../clouds/CloudsNode.js'
import { useSkyContext, useSkySun } from '../context.js'
import { useVersion } from '../internal/useVersion.js'
import type { ApplyHazeOptions, SkyInstance } from '../types.js'

/** A shadow-casting light for light shafts: a `DirectionalLight`, a vanilla `SkySun`, or a ref to either. */
export type HazeShadowLight = DirectionalLight | SkySun | RefObject<DirectionalLight | SkySun | null>

/** Light shafts: the in-scatter the light's shadow map hides is removed from the haze. */
export interface SkyHazeShadows {
  /** Default: the most recently mounted `<SkySun>`. Needs `castShadow`. A change rebuilds. */
  light?: HazeShadowLight
  /** March steps per pixel inside the shadow frustum. Live. Default `32`. */
  samples?: number
  /** Cap on the marched distance, metres. Live. Default `20000`. */
  maxDistance?: number
  /** Multiplier on the removed in-scatter; `0` skips the march. Live. Default `1`. */
  strength?: number
  /** March resolution relative to the drawing buffer. Live. Default `0.5`. */
  resolution?: number
}

/**
 * Build-time aerial-perspective options (a change rebuilds the pipeline).
 * Strength, policy, altitude window and distance scale are live props of `<Sky>`.
 */
export interface SkyHazeConfig extends Omit<
  ApplyHazeOptions,
  'sky' | 'scenePass' | 'policy' | 'strength' | 'altitudeBlend' | 'shadows'
> {
  /** Light shafts. `true` uses the latest `<SkySun>` with default knobs. */
  shadows?: boolean | SkyHazeShadows
}

/** Build-time height-fog options. The fog knobs themselves are `<Sky fog>`. */
export type SkyFogConfig = Pick<ApplyFogOptions, 'nightBlur' | 'logarithmicDepthBuffer' | 'debugMode'>

/** Extra state handed to the composition callbacks. */
export type SkyEffectsState = RenderPipelineCallbackState & { sky: SkyInstance }

/** An RGBA colour node: the scene pass, or the colour chain built on it. */
export type SkyColorNode = Node<'vec4'>

/** A step of the colour chain: takes the colour so far, returns the next one. */
export type SkyEffectsCompose = (color: SkyColorNode, state: SkyEffectsState) => SkyColorNode

export interface SkyEffectsHandle {
  /** Re-run the pipeline callbacks against a fresh scene pass. */
  rebuild(): void
  /** The pipeline, once built. */
  readonly renderPipeline: RenderPipeline | null
}

export interface SkyEffectsProps {
  /** Aerial-perspective haze (`sky.applyHaze`). Needs `<Sky enableAerialPerspective>`. Default `true`. */
  haze?: boolean | SkyHazeConfig
  /** Sky-coloured height fog (`sky.applyFog`), composited after haze. Default `false`. */
  fog?: boolean | SkyFogConfig
  /**
   * Tone-map, encode and dither the 8-bit output (`ditherOutput`), which
   * removes contour bands in dusk, night and stylised gradients. Turns the
   * pipeline's own output transform off while on. Default `true`.
   */
  dither?: boolean | DitherOutputOptions
  /**
   * Applied to the scene colour before haze: AO, bloom on the unhazed scene, ...
   * Adding or removing it rebuilds; a different function takes effect on the
   * next rebuild. Effect nodes it creates are disposed when a later build
   * stops using them.
   */
  before?: SkyEffectsCompose
  /** Applied after haze and fog, before dithering: bloom, grading, FXAA, ... As `before`. */
  after?: SkyEffectsCompose
  /** Runs first, to configure MRT on `passes.scenePass` or register passes. */
  setup?: RenderPipelineSetupCallback
  /** Keep the pipeline rendering after unmount, until another owner takes over. Default `false`. */
  persist?: boolean
  ref?: Ref<SkyEffectsHandle>
}

/**
 * The sky's post-processing on R3F's WebGPU render pipeline
 * (`useRenderPipeline` from `@react-three/tsl`): scene → `before` → haze →
 * fog → clouds (`<SkyClouds>`) → `after` → dither.
 *
 * It owns the canvas's pipeline, so compose other effects through `before` /
 * `after` rather than a second `useRenderPipeline`. Build-time options rebuild
 * the pipeline when they change (by value). The callbacks are read at build
 * time: adding or removing one rebuilds, but swapping one function for another
 * takes effect on the next rebuild (`ref.rebuild()`), so inline arrows don't
 * recompile on every render. Effect nodes they create (bloom, FXAA, AO, ...)
 * are disposed once a rebuild or unmount stops using them.
 * Must be rendered inside `<Sky>`.
 */
export function SkyEffects({
  haze = true,
  fog = false,
  dither = true,
  before,
  after,
  setup,
  persist = false,
  ref,
}: SkyEffectsProps) {
  const { sky, clouds: cloudStore } = useSkyContext('<SkyEffects>')
  const clouds = useSyncExternalStore(cloudStore.subscribe, cloudStore.get, cloudStore.get)
  const renderer = useThree((s) => s.renderer)
  const invalidate = useThree((s) => s.invalidate)
  const registeredSun = useSkySun()

  const hazeConfig: SkyHazeConfig | null = haze === false ? null : haze === true ? {} : haze
  const fogConfig: SkyFogConfig | null = fog === false ? null : fog === true ? {} : fog
  const ditherConfig: DitherOutputOptions | null = dither === false ? null : dither === true ? {} : dither
  const shadows: SkyHazeShadows | null = !hazeConfig?.shadows
    ? null
    : hazeConfig.shadows === true
      ? {}
      : hazeConfig.shadows

  // Resolve the shadow light after commit: a ref is filled during it.
  const light = useResolvedLight(shadows ? (shadows.light ?? registeredSun) : null)

  // A `<SkySun>` or a light ref is only there a commit or two after mount.
  // Haze compiles once, with the light: until it shows up the graph is built
  // without haze. If it never does, haze is built without shadows.
  const [lightTimedOut, setLightTimedOut] = useState(false)
  const waitingForLight = !!shadows && !light && !lightTimedOut
  useEffect(() => {
    if (!waitingForLight) return
    const timer = setTimeout(() => {
      console.warn('[SkyEffects] haze shadows: no shadow-casting light found; building haze without light shafts.')
      setLightTimedOut(true)
    }, LIGHT_WAIT_MS)
    return () => clearTimeout(timer)
  }, [waitingForLight])

  // Everything compiled into the graph. `shadows` contributes its light only;
  // its numeric knobs are live (below).
  const hazeBuild = hazeConfig ? withoutShadows(hazeConfig) : null
  const buildVersion = useVersion([hazeBuild, fogConfig, ditherConfig])
  const cloudKey = clouds
    ? `${objectId(clouds.layer)}/${clouds.build.steps}/${clouds.build.lightSteps}/${clouds.build.resolution}/${clouds.build.temporal}`
    : '-'
  // Which composition stages exist: toggling `after={on ? fx : undefined}` rebuilds.
  const stageKey = `${before ? 'b' : '-'}${after ? 'a' : '-'}${setup ? 's' : '-'}`
  const buildKey = `${buildVersion}:${objectId(light)}:${waitingForLight ? 1 : 0}:${cloudKey}:${stageKey}`

  const hazeOn = !!hazeConfig && !waitingForLight
  const shadowKnobs = shadows ? shadowOptions(shadows) : null
  const latest = useRef({
    sky,
    clouds,
    hazeBuild,
    hazeOn,
    fogConfig,
    ditherConfig,
    light,
    shadowKnobs,
    before,
    after,
    setup,
  })
  latest.current = { sky, clouds, hazeBuild, hazeOn, fogConfig, ditherConfig, light, shadowKnobs, before, after, setup }
  // The clouds node owns render targets: freed when replaced or unmounted.
  const cloudNode = useRef<SkyColorNode | null>(null)
  // Resource-owning nodes the `before` / `after` callbacks added to the graph.
  const composedNodes = useRef<Node[]>([])
  const builtKey = useRef<string | null>(null)

  const pipeline = useRenderPipeline(
    (state) => {
      const { sky, clouds, hazeBuild, hazeOn, fogConfig, ditherConfig, light, shadowKnobs, before, after } =
        latest.current
      builtKey.current = buildKey
      const composeState: SkyEffectsState = Object.assign(state, { sky })
      const scenePass = state.passes.scenePass
      const logarithmicDepthBuffer = renderer.logarithmicDepthBuffer

      const composed: Node[] = []
      const compose = (fn: SkyEffectsCompose, input: SkyColorNode): SkyColorNode => {
        const result = fn(input, composeState)
        composed.push(...addedResourceNodes(input, result))
        return result
      }

      let color: SkyColorNode = scenePass.getTextureNode()
      if (before) color = compose(before, color)

      if (hazeOn && !sky.aerialPerspectiveTexture) {
        console.error('[SkyEffects] haze needs <Sky enableAerialPerspective>; rendering without it.')
      } else if (hazeOn && hazeBuild) {
        color = sky.applyHaze(color, {
          logarithmicDepthBuffer,
          ...hazeBuild,
          scenePass,
          // Explicit `false` so a shadow state left on the sky is not adopted.
          shadows: light ? { ...shadowKnobs, light } : false,
        }) as SkyColorNode
      } else {
        // No haze consumer: stop the per-frame AP LUT refresh.
        sky._hazeApplied = false
      }

      if (fogConfig) {
        color = sky.applyFog(color, { logarithmicDepthBuffer, ...fogConfig, scenePass }) as SkyColorNode
      }

      // Clouds go over the hazed scene and carry their own aerial
      // perspective. Haze and fog leave sky pixels as they are, and treat
      // silhouette pixels with the cloudless sky cube, so composited before
      // them the clouds would show a sky-coloured fringe along silhouettes.
      disposeLater(cloudNode.current)
      cloudNode.current = null
      if (clouds) {
        color = applyClouds(color, {
          sky,
          scenePass,
          layer: clouds.layer,
          ...clouds.build,
          logarithmicDepthBuffer,
        }) as SkyColorNode
        cloudNode.current = color
      }

      if (after) color = compose(after, color)

      const output = ditherConfig ? (ditherOutput(color, ditherConfig) as SkyColorNode) : color
      state.renderPipeline.outputColorTransform = !ditherConfig
      state.renderPipeline.outputNode = output

      // Free what earlier builds composed in and this graph no longer uses
      // (a node the caller reuses across builds stays).
      const live = reachableIds(color)
      for (const node of composedNodes.current) if (!live.has(node.id)) disposeLater(node)
      composedNodes.current = composed
    },
    setup ? (state) => latest.current.setup?.(state) : undefined,
    { persist },
  )
  const { rebuild } = pipeline

  // Build-time inputs changed since the graph was built: rebuild it.
  useEffect(() => {
    if (builtKey.current !== null && builtKey.current !== buildKey) {
      rebuild()
      invalidate()
    }
  }, [buildKey, rebuild, invalidate])

  // Live light-shaft knobs. The light itself is compiled in (rebuild above).
  const shadowKnobsV = useVersion(shadowKnobs)
  useEffect(() => {
    if (!shadowKnobs || !light) return
    sky.setHazeShadows({ light, ...shadowKnobs })
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, light, shadowKnobsV, invalidate])

  // Leaving: nothing reads the AP LUT any more, so stop refreshing it, and
  // free the clouds once the pipeline has handed rendering over.
  useEffect(
    () => () => {
      if (persist) return
      sky._hazeApplied = false
      disposeLater(cloudNode.current)
      cloudNode.current = null
      for (const node of composedNodes.current) disposeLater(node)
      composedNodes.current = []
    },
    [sky, persist],
  )

  const pipelineRef = useRef<RenderPipeline | null>(null)
  pipelineRef.current = pipeline.renderPipeline
  useImperativeHandle(
    ref,
    () => ({
      rebuild,
      get renderPipeline() {
        return pipelineRef.current
      },
    }),
    [rebuild],
  )

  return null
}

/** `.current` of a ref (read after commit), or the value itself. Re-renders when it changes. */
function useResolvedLight(input: HazeShadowLight | null): DirectionalLight | SkySun | null {
  const read = (): DirectionalLight | SkySun | null => {
    if (!input) return null
    if ('current' in input) return input.current
    return input
  }
  const [resolved, setResolved] = useState<DirectionalLight | SkySun | null>(null)
  // No deps: a ref's content can change without a re-render of this component.
  // The state only changes when the light does, so this settles after one update.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const next = read()
    if (next !== resolved) setResolved(next)
  })
  return resolved
}

/** The build-time haze options: `shadows` goes in separately (light compiled in, knobs live). */
function withoutShadows(config: SkyHazeConfig): Omit<SkyHazeConfig, 'shadows'> {
  const rest: SkyHazeConfig = { ...config }
  delete rest.shadows
  return rest
}

/** The numeric shadow knobs that are set, without `light`. */
function shadowOptions({ samples, maxDistance, strength, resolution }: SkyHazeShadows): HazeShadowOptions {
  const options: HazeShadowOptions = {}
  if (samples !== undefined) options.samples = samples
  if (maxDistance !== undefined) options.maxDistance = maxDistance
  if (strength !== undefined) options.strength = strength
  if (resolution !== undefined) options.resolution = resolution
  return options
}

/**
 * Dispose a replaced effect node after the pipeline has stopped rendering it:
 * a rebuild swaps the graph synchronously, but an unmounting owner hands
 * rendering over a task later.
 */
function disposeLater(node: { dispose(): void } | null): void {
  if (node) setTimeout(() => node.dispose(), DISPOSE_DELAY_MS)
}

/** Ids of every node reachable from `root`. Non-node values count as leaves. */
function reachableIds(root: unknown): Set<number> {
  const seen = new Set<number>()
  walk(root, () => {}, seen)
  return seen
}

function walk(value: unknown, visit: (node: Node) => void, seen: Set<number>): void {
  const stack = [value]
  while (stack.length) {
    const node = stack.pop() as Node | undefined
    if (!node || !(node as { isNode?: boolean }).isNode || seen.has(node.id)) continue
    seen.add(node.id)
    visit(node)
    for (const child of node.getChildren()) stack.push(child)
  }
}

/**
 * Nodes reachable from `output` but not from `input` that free GPU resources
 * in their own `dispose()` (render targets, materials): what a compose
 * callback created, such as a `BloomNode`.
 */
function addedResourceNodes(input: unknown, output: unknown): Node[] {
  const before = reachableIds(input)
  const added: Node[] = []
  walk(
    output,
    (node) => {
      if (!before.has(node.id) && node.dispose !== Node.prototype.dispose) added.push(node)
    },
    new Set(before),
  )
  return added
}

/** Comfortably past the task in which an unmounting pipeline owner releases. */
const DISPOSE_DELAY_MS = 500

/** How long haze waits for its shadow light before building without one. */
const LIGHT_WAIT_MS = 1000

const ids = new WeakMap<object, number>()
let nextId = 1
function objectId(value: object | null): number {
  if (!value) return 0
  let id = ids.get(value)
  if (id === undefined) {
    id = nextId++
    ids.set(value, id)
  }
  return id
}
