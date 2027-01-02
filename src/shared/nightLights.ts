export const REAL_LIGHT_BUDGET = 8;
export const NIGHT_LIGHT_FADE = 96;

export type NightLight = {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  flame: boolean;
  green?: boolean;
};

export const NIGHT_LIGHT_PLACES = [
  "shire",
  "bree",
  "prancing-pony",
  "weathertop",
  "rivendell",
  "minas-tirith",
  "osgiliath",
  "minas-morgul",
  "helms-deep",
  "isengard",
  "erebor",
  "dale",
  "lake-town",
  "barad-dur",
  "mount-doom",
  "black-gate",
  "cirith-ungol",
  "shelob",
  "fangorn",
  "starter-island",
  "christmas",
] as const;

export function stepNightLight(current: number, target: number, dt: number) {
  const delta = target - current;
  const maxStep = NIGHT_LIGHT_FADE * Math.max(0, dt);
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}

export function activeRealLights(intensities: readonly number[]) {
  return intensities.filter((intensity) => intensity > 0.02).length;
}
