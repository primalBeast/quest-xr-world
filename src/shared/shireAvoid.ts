import type { Obstacle } from "./alienAvoidance.ts";
import { SHIRE_X, SHIRE_Z } from "./shire.ts";

export const HOBBIT_RADIUS = 0.34;

export function blockedByObstacle(x: number, z: number, obstacles: Obstacle[], ignoreId = ""): boolean {
  const wx = x + SHIRE_X;
  const wz = z + SHIRE_Z;
  return obstacles.some((obstacle) => obstacle.id !== ignoreId && Math.hypot(obstacle.x - wx, obstacle.z - wz) < obstacle.radius + HOBBIT_RADIUS);
}

export function bodyGap(x: number, z: number, others: Array<{ x: number; z: number }>): number {
  let gap = Infinity;
  for (const other of others) gap = Math.min(gap, Math.hypot(other.x - x, other.z - z));
  return gap;
}

export function blockedByBody(x: number, z: number, others: Array<{ x: number; z: number }>, radius = 0.62): boolean {
  return bodyGap(x, z, others) < radius;
}

// A step is blocked only when it closes the gap under the personal radius.
// Sliding past an occupied spot stays legal, so a gathering does not freeze the lane.
export function closesBodyGap(fromX: number, fromZ: number, x: number, z: number, others: Array<{ x: number; z: number }>, radius = 0.46): boolean {
  const next = bodyGap(x, z, others);
  return next < radius && next < bodyGap(fromX, fromZ, others) - 1e-4;
}

export function clearWalk(ax: number, az: number, bx: number, bz: number, obstacles: Obstacle[], ignoreId = ""): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (blockedByObstacle(ax + (bx - ax) * t, az + (bz - az) * t, obstacles, ignoreId)) return false;
  }
  return true;
}
