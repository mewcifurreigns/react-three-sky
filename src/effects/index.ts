// react-three-sky/effects: the sky's post-processing on R3F's WebGPU render
// pipeline. Requires `@react-three/tsl`.
export { SkyEffects } from './SkyEffects.js'
export type {
  SkyEffectsProps,
  SkyEffectsHandle,
  SkyEffectsState,
  SkyEffectsCompose,
  SkyColorNode,
  SkyHazeConfig,
  SkyHazeShadows,
  SkyFogConfig,
  HazeShadowLight,
} from './SkyEffects.js'

// Volumetric clouds, rendered by <SkyEffects>.
export { SkyClouds } from '../clouds/SkyClouds.js'
export type { SkyCloudsProps } from '../clouds/SkyClouds.js'
export { CloudLayer, CLOUD_DEFAULTS, CLOUD_BUILD_DEFAULTS, coverageToThreshold } from '../clouds/CloudLayer.js'
export type { CloudLayerOptions, CloudBuildOptions } from '../clouds/CloudLayer.js'
export { applyClouds } from '../clouds/CloudsNode.js'
export type { ApplyCloudsOptions } from '../clouds/CloudsNode.js'
