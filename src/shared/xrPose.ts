export type WorldPose = { x: number; y: number; z: number };

export function stableWorldStep(previous: WorldPose, next: WorldPose, maxStep = 2.5): WorldPose & { rejected: boolean } {
  if (![next.x, next.y, next.z, previous.x, previous.y, previous.z].every(Number.isFinite)) {
    return { ...previous, rejected: true };
  }
  const step = Math.hypot(next.x - previous.x, next.z - previous.z);
  if (step > maxStep || Math.abs(next.y - previous.y) > 8) {
    return { ...previous, rejected: true };
  }
  return { x: next.x, y: next.y, z: next.z, rejected: false };
}
