// Shared LOD contract. Character and foliage modules can plug in their own
// meshes without changing the distance, hysteresis, or crossfade rules.

export type LodLevel = 0 | 1 | 2 | 3;

export interface LodBand {
  /** Full detail while closer than this, in metres. */
  near: number;
  mid: number;
  far: number;
  /** Hide beyond this distance. */
  hide: number;
  /** Metres of overlap used for the crossfade into the next level. */
  crossfade: number;
  /** Extra metres before a level is allowed to step back up, to stop flicker. */
  hysteresis: number;
}

export interface LodChoice {
  level: LodLevel | -1;
  next: LodLevel | -1;
  /** 0 keeps `level`, 1 is fully `next`. */
  mix: number;
}

export const CHARACTER_LOD: LodBand = { near: 8, mid: 28, far: 70, hide: 120, crossfade: 4, hysteresis: 2 };
export const FOLIAGE_LOD: LodBand = { near: 28, mid: 70, far: 140, hide: 220, crossfade: 8, hysteresis: 3 };
export const SHIRE_PROP_LOD: LodBand = { near: 22, mid: 58, far: 120, hide: 180, crossfade: 6, hysteresis: 3 };
export const LANDMARK_LOD: LodBand = { near: 190, mid: 680, far: 4200, hide: 5200, crossfade: 40, hysteresis: 12 };

const edges = (band: LodBand) => [band.near, band.mid, band.far, band.hide] as const;

export function lodLevel(distance: number, band: LodBand, previous: number = -2): LodLevel | -1 {
  const limits = edges(band);
  let level = limits.findIndex((limit) => distance < limit);
  if (level < 0) level = -1;
  if (previous >= 0 && previous < limits.length && level > previous && distance < limits[previous]! + band.hysteresis) return previous as LodLevel;
  if (previous >= 0 && level >= 0 && level < previous && distance > limits[level]! - band.hysteresis) return previous as LodLevel;
  return level as LodLevel | -1;
}

export function lodChoice(distance: number, band: LodBand, previous: number = -2): LodChoice {
  const level = lodLevel(distance, band, previous);
  if (level === -1) return { level: -1, next: -1, mix: 0 };
  const limits = edges(band);
  const start = limits[level] - band.crossfade;
  if (distance <= start || level === 3) return { level, next: level, mix: 0 };
  const stepped = level + 1;
  const next: LodLevel | -1 = stepped > 3 ? -1 : stepped as LodLevel;
  const mix = Math.min(1, Math.max(0, (distance - start) / Math.max(0.001, band.crossfade)));
  return { level, next, mix };
}

/** Pick a range index with hysteresis so a boundary does not flicker. ranges are ascending max distances. */
export function stableRangeLod(distance: number, ranges: readonly number[], previous: number, hysteresis = 8): number {
  let level = ranges.findIndex((limit) => distance < limit);
  if (level < 0) level = -1;
  if (previous >= 0 && level > previous && previous < ranges.length && distance < ranges[previous] + hysteresis) return previous;
  if (previous > 0 && level >= 0 && level < previous && distance > ranges[level] - hysteresis) return previous;
  if (previous === -1 && level >= 0 && distance > ranges[ranges.length - 1] - hysteresis) return -1;
  return level;
}

/** Stable screen-door threshold in 0..1 from a world position. */
export function lodDither(x: number, z: number): number {
  const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return n - Math.floor(n);
}
