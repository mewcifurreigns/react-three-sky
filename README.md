# react-three-sky

React Three Fiber bindings for [`@pmndrs/sky`](https://github.com/pmndrs/sky): a physically based sky,
image-based lighting, aerial-perspective haze, height fog, volumetric clouds, stars, sun and moon,
declared as R3F components and fully typed.

**[Documentation](https://mewcifurreigns.github.io/react-three-sky/)** ·
**[Storybook](https://mewcifurreigns.github.io/react-three-sky/storybook/)** ·
**[Example](https://mewcifurreigns.github.io/react-three-sky/example/)** ·
[npm](https://www.npmjs.com/package/react-three-sky)

The Storybook and example need a browser with WebGPU.

```tsx
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Sky, SkySun, SkyStars } from 'react-three-sky'
import { SkyEffects } from 'react-three-sky/effects'

export function App() {
  return (
    <Canvas renderer={{ shadows: true }} camera={{ position: [8, 3, 10], far: 20000 }}>
      <Sky timeOfDay={17.5} latitude={37.7}>
        <SkySun castShadow />
        <SkyStars />
        <SkyEffects haze={{ shadows: true }} />
      </Sky>
      <Mountains />
      <OrbitControls />
    </Canvas>
  )
}
```

The sky itself (the Hillaire 2020 atmosphere, LUTs, cube bake, IBL prefilter, haze and fog shaders)
is the `@pmndrs/sky` core, used as a dependency rather than copied. This package is the R3F layer
over it: components that own each vanilla object's lifecycle, map props onto its setters, and hook
it into R3F's frame loop and render pipeline.

## Install

```bash
pnpm add react-three-sky @pmndrs/sky@~0.6.0 three@~0.186.1 \
  @react-three/fiber@10.0.0-alpha.6 @react-three/tsl@10.0.0-alpha.6 react react-dom
```

| Package              | Version            | Notes                                                                           |
| -------------------- | ------------------ | ------------------------------------------------------------------------------- |
| `@pmndrs/sky`        | `0.6.x`            | The sky core.                                                                   |
| `three`              | `0.186.x`          | See [three 0.187](#three-0187).                                                 |
| `@react-three/fiber` | `>=10.0.0-alpha.6` | v10: `<Canvas>` renders with `WebGPURenderer`. The sky is WebGPU/TSL only.      |
| `@react-three/tsl`   | `>=10.0.0-alpha.6` | Only for `react-three-sky/effects` (`useRenderPipeline` moved here in alpha.6). |
| `react`              | `>=19.0 <19.4`     | R3F v10's range.                                                                |

Entries:

| Entry                     | Exports                                                                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `react-three-sky`         | `Sky`, `SkySun`, `SkyMoon`, `SkyMoonlight`, `SkyAmbient`, `SkyStars`, `SkyGround`, `GroundedSkybox`, `SkyHelper`, `SkyMesh`, hooks, types |
| `react-three-sky/effects` | `SkyEffects` (haze, fog, dither, composition), `SkyClouds`, `applyClouds`, `CloudLayer`. Needs `@react-three/tsl`.                        |
| `react-three-sky/editor`  | `SkyEditor` (the `@pmndrs/sky` grade and atmosphere editor).                                                                              |

## `<Sky>`

Builds one vanilla `Sky` against the canvas renderer, attaches it to the scene
(`scene.background` + `scene.environment`), updates it every frame after R3F's `update` phase (so it
sees the camera after your controls moved it) and before `render`, and disposes it on unmount.
Children render once the instance exists, inside `<Suspense fallback={null}>`, so every component and
hook below works anywhere inside it.

Shader compilation happens off the frame (`compileAsync`); the sky appears once it is ready. On a
`frameloop="demand"` canvas every prop change and pending bake requests its own frame.

### Construction props

A change disposes the instance and builds a new one; children remount against it.

| Prop                      | Type                          | Default    |
| ------------------------- | ----------------------------- | ---------- |
| `quality`                 | `'low' \| 'medium' \| 'high'` | `'medium'` |
| `cubeSize`                | `number`                      | `256`      |
| `enableAerialPerspective` | `boolean`                     | `true`     |
| `apKmPerSlice`            | `number`                      | `8`        |
| `pmrem`                   | `SkyPmremOptions` (by value)  | —          |

### Live props

Applied through the matching setter. Object props (`sunDirection`, `atmosphere`, `groundAlbedo`,
`sunDisc`, `sunColor`, `skyLuminanceFactor`, `grade` definitions, `hazeAltitudeBlend`, `fog`,
`planetCenter`, `pmrem`) compare **by value**, so inline objects are fine. A `Vector3` or `Color`
mutated in place is detected too.

| Prop                    | Type                                                               | Default        | Cost        |
| ----------------------- | ------------------------------------------------------------------ | -------------- | ----------- |
| `background`            | `boolean`                                                          | `true`         | re-attach   |
| `environment`           | `boolean`                                                          | `true`         | re-attach   |
| `camera`                | `Camera`                                                           | default camera | —           |
| `planetCenter`          | `Vector3 \| [x, y, z]`                                             | flat ground    | —           |
| `timeOfDay`             | `number` (hours)                                                   | vanilla `12`   | sun rebake  |
| `latitude`              | `number` (deg)                                                     | vanilla `37.7` | sun rebake  |
| `dayOfYear`             | `number`                                                           | vanilla `172`  | sun rebake  |
| `sunDirection`          | `{ elevation, azimuth, raw? }` (deg)                               | —              | sun rebake  |
| `north`                 | `'+X' \| '-X' \| '+Z' \| '-Z' \| number`                           | `'+Z'`         | sun rebake  |
| `preset`                | `'earth' \| 'mars' \| 'titan' \| string`                           | `'earth'`      | full rebake |
| `atmosphere`            | partial `AtmosphereParams`                                         | —              | full rebake |
| `turbidity`             | `number`                                                           | `1`            | full rebake |
| `groundAlbedo`          | `number \| Vector3 \| { x, y, z }`                                 | preset         | full rebake |
| `multiScatteringFactor` | `number`                                                           | preset (`1`)   | full rebake |
| `exposure`              | `number`                                                           | `40`           | cube rebake |
| `sunDisc`               | `boolean \| { visible, angularDiameter, edgeSoftness, intensity }` | `true`         | uniform     |
| `sunColor`              | `'neutral' \| 'bruneton' \| hex \| Color \| Vector3 \| [r, g, b]`  | `'neutral'`    | cube rebake |
| `skyLuminanceFactor`    | `hex \| Color \| Vector3 \| [r, g, b]`                             | white          | cube rebake |
| `grade`                 | `SkyGrade \| name \| definition \| JSON \| null`                   | —              | cube rebake |
| `mirrorBelowHorizon`    | `boolean`                                                          | `false`        | cube rebake |
| `hazeStrength`          | `number`                                                           | `1`            | uniform     |
| `hazePolicy`            | `'auto' \| 'ap' \| 'raymarch'`                                     | `'auto'`       | uniform     |
| `hazeAltitudeBlend`     | `{ startKm?, endKm? }`                                             | `50` / `100`   | uniform     |
| `apDistanceScale`       | `number`                                                           | `1`            | uniform     |
| `fog`                   | `{ density, heightFalloff, baseHeight, maxOpacity }`               | `FOG_DEFAULTS` | uniform     |
| `ref`                   | `Ref<Sky>`                                                         |                |             |
| `onCreated`             | `(sky) => void`                                                    |                |             |
| `onGradeChange`         | `(grade \| null) => void`                                          |                |             |

Semantics worth knowing:

- **The atmosphere is one group.** `preset`, `atmosphere`, `groundAlbedo`, `multiScatteringFactor`
  and `turbidity` are re-applied together on top of the preset whenever any of them changes, so the
  result depends only on the current props: removing a key or a prop restores the preset's value.
  `preset` swaps live (`setPreset`), without a rebuild.
- **Sun placement:** `timeOfDay` / `latitude` / `dayOfYear` and `sunDirection` all move the sun;
  whichever changed last wins, and `sunDirection` wins on mount. Use one or the other.
- **Defaults restore.** Props with a default go back to it when removed. The solar inputs have no
  default here (the instance keeps its last value), so that `sunDirection` alone is not overridden.
- **`grade`:** a `SkyGrade` instance is kept by reference (edits apply live). Removing the prop
  clears a grade the prop set; a grade assigned through the instance is left alone.
- **`planetCenter`** enables planet-scale mode (`update(camera, { planetCenter })`): altitude and
  "up" are radial. For ground-to-orbit scenes also set a large `camera.far`.

## Components

All must be rendered inside `<Sky>`. Each owns its vanilla helper (created with the sky, attached to
the scene, disposed on unmount, rebuilt with a new sky), takes live props through setters, and
forwards the instance through `ref`. Props marked _construction_ rebuild the helper when they change.

### `<SkySun>`

A `DirectionalLight` tracking the sun (`sky.createSun`). With it in the scene, the sun disc rides on
the light. The most recent `<SkySun>` is the default light for light shafts.

| Prop              | Default                                                                             | Notes                                                                                                                                                                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `intensity`       | `4` (`1` when `physical`)                                                           | Requested daytime intensity, or a multiplier when `physical`.                                                                                                                                                                                                                                         |
| `color`           | white                                                                               | Multiplied by the sky's `sunColor`.                                                                                                                                                                                                                                                                   |
| `physical`        | `false`                                                                             | Intensity and tint from the sky: `exposure × T(sun)`.                                                                                                                                                                                                                                                 |
| `horizonFade`     | `true`                                                                              | Fade out as the disc sets.                                                                                                                                                                                                                                                                            |
| `distance`        | `50000`                                                                             |                                                                                                                                                                                                                                                                                                       |
| `castShadow`      | `true`                                                                              |                                                                                                                                                                                                                                                                                                       |
| `shadow`          | 2048 px, bias −0.0001, normal bias 0.05, radius 1, ±50 m across, target ±100 m deep | `{ mapSize, bias, normalBias, radius, camera, depthRadius }`. Without `camera.near`/`far` the depth range is kept centred on the target (`depthRadius`, default 100 m), so the bias stays centimetres.                                                                                                |
| `shadowFit`       | —                                                                                   | `Object3D`, `Box3` or ref: fit the shadow frustum, re-fitted on every sun move, and extended along the sun ray to the ground so long shadows stay whole. Pass your content group, not the scene (the scene holds the star dome). It should cover the casters and any receivers other than the ground. |
| `shadowFitGround` | `0`                                                                                 | Height of the ground `shadowFit` extends to; `null` fits the casters alone.                                                                                                                                                                                                                           |
| `target`          | —                                                                                   | _construction_                                                                                                                                                                                                                                                                                        |

### `<SkyMoon>`

Moonlight and disc placed from the sun and `phase` (`sky.createMoon`). Props: `intensity` (0.15),
`color`, `distance`, `phase` (0.5 = full), `phaseLighting`, `daylightFade`, `direction`
(`{ elevation, azimuth }`: manual placement; without it the moon follows the sun), `showDisc`,
`discIntensity`, `discAngularDiameter`, `castShadow` (false), `shadow`, `shadowFit`, `shadowFitGround` (as on `<SkySun>`); `discColor` and
`target` are _construction_.

### `<SkyMoonlight>`

Artistic night (`sky.createMoonlight`): phase-lit shadowed moon, hemisphere fill and a blue sky-fill
grade. Live: `intensity`, `moonIntensity`, `ambientIntensity`, `moonlessFloor`, `skyBrightness`,
`phase`, `direction`, `color`, `distance`, `daylightFade`, `showDisc`, `discIntensity`,
`discAngularDiameter`, `castShadow`, `shadow`, `shadowFit`, `shadowFitGround`. _Construction_: `skyFill`, `target`,
`discColor`. With `skyFill` (default) it installs its grade while mounted, so don't combine it with
`<Sky grade>`.

### `<SkyAmbient>`

Night fill: a hemisphere light fading in at dusk (`sky.createAmbient`). All live: `color`,
`groundColor`, `intensity`, `dayColor`, `dayGroundColor`, `dayIntensity`, `nightBelow`, `dayAbove`,
`followGrade`.

### `<SkyStars>`

Pixel-sharp star sprites and the baked Milky Way (`sky.enableStars`), oriented from the sky's time,
date, latitude and north. All live: `intensity`, `size`, `magnitudeContrast`, `contrast`, `twinkle`,
`milkyWay`, `milkyWayContrast`, `milkyWayTexture`; `count`, `seed` and `catalog` rebuild the star
buffers in place. Unmounting hides them. `ref` receives the `SkyNight` controller.

### `<SkyGround>`

Ground mesh (`sky.createGround`): `mode="plane"` (optionally `reflective` with `blur`) or
`mode="sphere"` for high-altitude views. `visible` and `receiveShadow` are live; everything else is
_construction_. A `material` you pass stays yours: it is not disposed with the ground.

The default plane is sized from the camera's `far` when it is built (4 × `far`, clamped to 2–200 km)
and tessellated into ~40 m tiles (`segments` = `size / 40`, at most 256). One huge untessellated quad
is clipped against a small `near` with unstable depth, so it flickers through objects just above
y = 0. Pass `size` to reach further (a bigger plane means bigger tiles past 10 km) and `segments` to
override the tessellation.

### `<GroundedSkybox>`

The sky cube projected onto a floor at y = 0 that follows the camera (`sky.createGroundedSkybox`).
`height`, `radius`, `resolution`, `reflective` are _construction_; `visible`, `camera` live.

### `<SkyHelper>`

Debug compass with the sun arrow and elevation arc. Placed where it is rendered (`position`,
`visible`); `size` rebuilds it.

### `<SkyMesh>`

The sky drawn live in the scene (`sky.baker.createSkyMesh`) rather than from the baked cube. Pair it
with `<Sky background={false}>`. The box follows the camera (`camera` prop, default the canvas
camera), so it works from the ground to orbit. Props: `scale`, `camera`, `visible`.

## Hooks

| Hook                  | Returns / does                                                                |
| --------------------- | ----------------------------------------------------------------------------- |
| `useSky()`            | The vanilla `Sky`. Throws outside `<Sky>`.                                    |
| `useSkyOptional()`    | The vanilla `Sky`, or `null` outside `<Sky>`.                                 |
| `useSkyBaker()`       | `sky.baker`, typed as `SkyAtmosphereBaker`.                                   |
| `useSkySun()`         | The most recent `<SkySun>`'s `SkySun`, or `null`. Re-renders when it changes. |
| `useSunListener(fn)`  | Calls `fn(sunDirection)` on mount and on every sun move. No re-render.        |
| `useBakeListener(fn)` | Calls `fn()` after every cube bake. No re-render.                             |

A setter called on the instance holds until the matching prop changes, which re-applies the prop.
Drive each setting from one place.

## Post-processing: `react-three-sky/effects`

`@pmndrs/sky` is a WebGPU/TSL library, and R3F v10's `<Canvas>` renders with `WebGPURenderer`.
`postprocessing` and `@react-three/postprocessing` are built on `WebGLRenderer` and GLSL, and R3F v10
documents them as needing the `/legacy` (WebGL) canvas, where the sky cannot run. The WebGPU
equivalent is three's `RenderPipeline` with TSL nodes, which R3F exposes as `useRenderPipeline` in
`@react-three/tsl`. `<SkyEffects>` is built on it.

```tsx
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { SkyEffects } from 'react-three-sky/effects'

;<Sky hazeStrength={1.2} hazePolicy="auto" fog={{ density: 0.8 }}>
  <SkySun castShadow />
  <SkyEffects
    haze={{ raymarchFallback: false, shadows: { samples: 32, maxDistance: 4000 } }}
    fog
    after={(color) => color.add(bloom(color, 0.15, 0.4, 0.9))}
  />
</Sky>
```

The chain is: scene pass → `before` → haze → fog → clouds (`<SkyClouds>`) → `after` → dither.

| Prop      | Default | Notes                                                                                                                                                                                                                     |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `haze`    | `true`  | `boolean \| SkyHazeConfig`: the build-time `applyHaze` options (`raymarchFallback`, `raymarchSampleCount`, `apRefineSteps`, `useCameraFar`, `logarithmicDepthBuffer`, `includeSkyCubeBlend`, `debugMode`) plus `shadows`. |
| `fog`     | `false` | `boolean \| { nightBlur, logarithmicDepthBuffer, debugMode }`.                                                                                                                                                            |
| `dither`  | `true`  | `boolean \| { bits, strength }`: tone-map, encode and dither the output; removes banding.                                                                                                                                 |
| `before`  | —       | `(color, state) => color` on the raw scene colour (AO, ...).                                                                                                                                                              |
| `after`   | —       | `(color, state) => color` on the hazed colour (bloom, FXAA, grading, ...).                                                                                                                                                |
| `setup`   | —       | `useRenderPipeline` setup callback, for MRT on `passes.scenePass`.                                                                                                                                                        |
| `persist` | `false` | Keep the pipeline after unmount.                                                                                                                                                                                          |
| `ref`     | —       | `{ rebuild(), renderPipeline }`.                                                                                                                                                                                          |

- **Who owns which knob.** Haze strength, policy, altitude window, distance scale and the fog knobs
  are live props of `<Sky>` (uniforms). `<SkyEffects>` takes only what is compiled into the graph;
  a change there rebuilds the pipeline (compared by value).
- **Light shafts** (`haze.shadows`): `true` or `{ light?, samples, maxDistance, strength, resolution }`.
  The light defaults to the latest `<SkySun>`; pass a `DirectionalLight`, a `SkySun` or a ref to
  either otherwise. It needs `castShadow`. Haze is compiled once the light exists (it waits up to a
  second, then builds without shafts and warns). The numeric knobs are live.
- **One pipeline per canvas.** `<SkyEffects>` owns it, so compose other effects through `before` /
  `after` rather than a second `useRenderPipeline`. The callbacks are read when the graph is built:
  adding or removing one rebuilds, otherwise call `ref.current.rebuild()` after changing what they
  do. Effect nodes they create (bloom, FXAA, ...) are disposed when a later build drops them.
- `logarithmicDepthBuffer` defaults to the renderer's own setting.
- Haze needs `<Sky enableAerialPerspective>` (the default); fog does not.

## Volumetric clouds: `<SkyClouds>`

```tsx
import { SkyClouds, SkyEffects } from 'react-three-sky/effects'

;<Sky timeOfDay={16}>
  <SkySun castShadow />
  <SkyClouds coverage={0.4} bottom={1500} top={4000} wind={[10, 2]} />
  <SkyEffects />
</Sky>
```

A layer of raymarched cumulus between `bottom` and `top`, lit by the same sun, sun colour, atmospheric
transmittance and skylight as the sky: clouds turn orange at sunset, go dark when the sun sets, and fade
into the sky with distance. `<SkyEffects>` renders them (after haze and fog, with their own aerial
perspective), so both go inside the same `<Sky>`.

The layer is a spherical shell around the planet, so it curves away at the horizon and works from every
view the sky supports: on the ground, inside the layer, above it, and from orbit in planet mode
(`<Sky planetCenter>`). On flat ground the coverage pattern is anchored to world X/Z; in planet mode to
the sphere.

| Prop                 | Default         | Notes                                                                        |
| -------------------- | --------------- | ---------------------------------------------------------------------------- |
| `coverage`           | `0.4`           | Approximate fraction of the sky covered by cloud, `0..1`.                    |
| `density`            | `0.04`          | Extinction per metre at full density: thicker, darker clouds.                |
| `bottom` / `top`     | `1500` / `4000` | Layer altitudes, metres above the ground.                                    |
| `shapeScale`         | `4500`          | Size of the billows (m per noise tile).                                      |
| `detailScale`        | `700`           | Size of the edge erosion (m per noise tile).                                 |
| `detail`             | `0.35`          | How much edges erode into wisps, `0..1`.                                     |
| `weatherScale`       | `30000`         | Size of the cloudy / clear patches (m per noise tile).                       |
| `weatherContrast`    | `1.2`           | How much coverage varies between patches.                                    |
| `wind`               | `[8, 3]`        | m/s along world X and Z.                                                     |
| `evolution`          | `0.8`           | Upward drift (m/s) that slowly changes the shapes.                           |
| `forwardScattering`  | `0.75`          | Silver lining towards the sun.                                               |
| `backScattering`     | `-0.25`         | Back-scattering lobe (negative), weighted by `backScatteringWeight` (`0.3`). |
| `multipleScattering` | `0.5`           | Brightens cores and shadowed sides.                                          |
| `sunIntensity`       | `1`             | Sunlight multiplier.                                                         |
| `ambientIntensity`   | `1`             | Skylight multiplier.                                                         |
| `maxDistance`        | `120000`        | Longest stretch of cloud marched along a ray (m).                            |
| `steps`              | `64`            | _Rebuilds._ Samples per view ray.                                            |
| `lightSteps`         | `6`             | _Rebuilds._ Samples towards the sun (self-shadowing).                        |
| `resolution`         | `0.5`           | _Rebuilds._ March resolution relative to the canvas.                         |
| `temporal`           | `true`          | _Rebuilds._ Accumulate jittered frames (smoother, fewer steps needed).       |
| `ref`                |                 | The `CloudLayer` (uniforms, `set()`).                                        |

How it renders: the layer is marched at `resolution` into a half-float target, accumulated over frames
with reprojection and neighbourhood clamping, then upsampled over the scene behind any geometry that
stands in front of the layer. The noise volumes (64³ shape, 32³ detail) are generated on the CPU in
small time slices when the first layer mounts, so the clouds fade in about a second after mounting
without blocking frames.

Current limits (stage 1): clouds don't cast shadows on the ground, don't darken the light shafts, and
are not in the sky's background cube or environment lighting, so reflections and IBL don't show them.
The sky's `grade` reaches clouds through the skylight, not through their aerial perspective. The AP
volume is built for the camera `<Sky>` updates from, so leave `<Sky camera>` unset (or set it to the
canvas camera) when using clouds. Clouds keep the canvas rendering every frame
(they move with the wind), also on a `frameloop="demand"` canvas.

For vanilla use, `applyClouds(color, { sky, scenePass, layer: new CloudLayer({ ... }) })` returns the
composited node; put it after `applyHaze` / `applyFog`, and call `sky.updateAerialPerspective()` every frame after
`sky.update()` (the clouds read the aerial-perspective volume).

### How the clouds follow the sky's model (Hillaire 2020)

`@pmndrs/sky` implements Hillaire's
["A Scalable and Production Ready Sky and Atmosphere Rendering Technique"](https://sebh.github.io/publications/egsr2020.pdf)
(EGSR 2020). The paper doesn't render clouds, but it says how other participating media must meet the
atmosphere, and the clouds follow it:

- **Aerial perspective (§5.4).** The paper requires aerial perspective on translucent elements "such as
  clouds" for consistency with opaque geometry, from the camera-frustum volume (in-scatter in RGB,
  transmittance in A). The clouds sample the sky's own AP volume at their opacity-weighted depth, with
  the haze's `hazeStrength` and `apDistanceScale`, so a cloud and a mountain at the same distance get
  the same atmosphere. Past the volume's depth range, or from high altitude (the haze's
  `hazeAltitudeBlend` window), they fall back to the transmittance LUT for the camera→cloud path.
- **Sun shadowing (§3, eq. 4).** Sunlight reaching each cloud sample is `Vis · T(x, x + t·l)`: the
  sky's transmittance LUT (same parameterisation, same texture) and the planet's shadow.
- **Units (§5.5.3).** Like the LUTs, cloud lighting is computed for unit illuminance and multiplied by
  the sky's illuminance (`exposure` × `sunColor`), so clouds and sky share one scale.
- **Planet model (§4).** The cloud layer is a shell of constant radii around the same planet sphere the
  atmosphere uses, which is what makes ground, high-altitude and orbit views one code path.
- **Multiple scattering in the atmosphere (§5.5).** Skylight on the clouds comes from the sky cube, which
  the sky renders with the multiple-scattering LUT, so higher-order atmospheric scattering reaches the
  clouds.
- **Energy-conserving integration.** Each march step integrates scattering analytically over the step,
  the Hillaire 2015 solution the paper also recommends for its own integrals (§5.5.2).
- **Low resolution, temporal reprojection (§7).** The paper's suggestion for ray-marched volumetrics;
  the clouds march at reduced resolution with jittered, reprojected accumulation.

Where the clouds go beyond the paper: in-cloud multiple scattering uses Wrenninge's decaying octaves plus
an isotropic diffuse term. That term is the same idea as the paper's Ψms (higher orders treated as
isotropic), but its strength is a tuned constant, not derived from the medium. The AP in-scatter on
clouds is not run through the sky's colour grade (the grade's shader function isn't public in
`@pmndrs/sky`); with no grade set, clouds and haze match exactly.

## Editor: `react-three-sky/editor`

```tsx
import { SkyEditor } from 'react-three-sky/editor'

;<Sky grade={savedGrade}>
  <SkyEditor open={editing} onCommit={({ grade }) => save(grade)} />
</Sky>
```

Mounts the `@pmndrs/sky` editor (grade timeline, dome preview, physical sun and atmosphere controls)
and drives it from the frame loop: `update` in the `input` phase, before the sky updates, and `render`
in the `finish` phase. Props: `open`, `layout`, `container` (element or ref), `storageKey`,
`capabilities`, `onCommit`, `onSettingsCommit`, `onFocusChange`, `acquireSunControl`. The editor
writes the sky directly; save its output into your props.

## Coming from `@pmndrs/sky/react`

| `@pmndrs/sky/react`                                                                    | `react-three-sky`                                                                                                        |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `<Sky preset>` rebuilds                                                                | `preset` swaps live; removing atmosphere props restores the preset                                                       |
| `<AutoHaze />` (`useRenderPipeline` from `@react-three/fiber/webgpu`, gone in alpha.6) | `<SkyEffects />` on `@react-three/tsl`                                                                                   |
| `<AutoHaze mode="fog" />`                                                              | `<SkyEffects haze={false} fog />`                                                                                        |
| `<AutoHaze shadows={{ light }} />`                                                     | `<SkyEffects haze={{ shadows: true }} />` with a `<SkySun castShadow />`                                                 |
| `sky.createSun()` etc. in your own effects                                             | `<SkySun>`, `<SkyMoon>`, `<SkyMoonlight>`, `<SkyAmbient>`, `<SkyGround>`, `<GroundedSkybox>`, `<SkyHelper>`, `<SkyMesh>` |
| `sky.enableStars()` in an effect                                                       | `<SkyStars>`                                                                                                             |
| `sunDisc` typed `boolean`                                                              | `boolean` or the object form                                                                                             |
| no planet-scale support                                                                | `planetCenter`                                                                                                           |
| `useSky()` → `SkyContextValue \| null` (mostly `any`)                                  | `useSky()` → the typed `Sky`                                                                                             |

## Example

`example/` is a Vite app (drei `OrbitControls`, leva panel) with haze, light shafts, bloom, stars,
moon and ambient light over a ridge of hills:

```bash
pnpm install
pnpm run dev
```

Open it in a browser with WebGPU (Chrome, Edge, Safari 26+). `?test=<parts>` renders the smaller
scenes the headless check uses (e.g. `?test=sun-ground-stars&t=21`).

## Documentation, Storybook and tests

- **Docs:** `docs/` is a [pmndrs/docs](https://github.com/pmndrs/docs) MDX site covering every
  feature: getting started, guides (haze, clouds, the physical model, night sky, planet scale,
  atmosphere tuning, grades, the editor, upgrading) and the API. `pnpm run docs` builds it into
  `out/` (preview with `npx serve out`); `.github/workflows/docs.yml` deploys it to GitHub Pages with the Storybook under
  `/storybook/` and the example under `/example/`.
- **Storybook:** a story with controls for every component (`pnpm run storybook`,
  `pnpm run build:storybook`).
- **Tests:** `pnpm test` runs Vitest in jsdom. R3F and `@react-three/tsl` are replaced by small
  stand-ins that run the same hooks and step the frame loop, and the vanilla `Sky` by a recording
  fake, so the tests cover what the bindings own: prop-to-setter mapping, rebuilds, ordering,
  lifecycles, the effects chain, clouds registration, the editor, and the cloud model's CPU side
  (coverage calibration, uniforms, noise tiling).
- **CI:** `.github/workflows/ci.yml` runs `pnpm run ci` (build, typecheck, lint, test, format) and
  the Storybook build.

## three 0.187

With three 0.187.0, `@pmndrs/sky` 0.6.0's shader warm-up fails (`_precompilationState is null`) and
every cube bake then fails WebGPU validation (the cube texture is bound for sampling and rendering in
the same pass). On 0.186.1 the same scenes run without errors. The peer range is `>=0.186.0 <0.187.0` until the core
supports 0.187.
