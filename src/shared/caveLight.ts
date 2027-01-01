import { cave, cirithDeck } from "./cirithUngol.ts";

export const CAVE_WEST = 3520;
export const CAVE_EAST = 3760;
export const CAVE_BLEND = 28;
export const CAVE_AMBIENT = 0.045;

export function caveDepth(x: number) {
  return Math.min(x - CAVE_WEST, CAVE_EAST - x);
}

export function caveDarkness(x: number, y: number, z: number) {
  if (cirithDeck(cave, x, y, z) === undefined) return 0;
  const t = Math.max(0, Math.min(1, caveDepth(x) / CAVE_BLEND));
  return t * t * (3 - 2 * t);
}

export function blendCaveLight(outdoor: number, indoor: number, darkness: number) {
  return outdoor + (indoor - outdoor) * darkness;
}
