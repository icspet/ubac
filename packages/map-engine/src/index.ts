export {
  type CameraTarget,
  cameraForResult,
  clampHashZoom,
  MAP_MIN_ZOOM,
  type ViewName,
  views,
} from './camera'
export * from './geocode'
export { SLOPE_LAYER, SLOPE_SOURCE, setSlopeVisible } from './layers/slope-layer'
export {
  browserPointReader,
  type ProtocolOptions,
  registerProtocols,
  slopeClassSource,
  slopeViewCoverage,
} from './protocols'
export type { ClassTile, CoverageEvent, SlopeCoverage } from './slope/class-source'
export { type ViewCoverage, viewSamplePoints } from './slope/coverage'
export type { Risc } from './slope/palette'
export {
  createPointReader,
  formatSlope,
  type PointReading,
  READOUT_ZOOM,
} from './slope/point'
export { browserDemDeps } from './slope/protocol'
export { SLOPE_MIN_ZOOM, SLOPE_PYRAMID_ZOOM } from './slope/zooms'
export { DEM_ATTRIBUTION, demSource, MAPTERHORN_PLANET } from './sources'
export { baseStyle, HILLSHADE_SOURCE, type StyleOptions, TERRAIN_SOURCE } from './style'
