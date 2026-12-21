import type { Quat, Vec3 } from "./schema.ts";

const COORD_LIMIT = 100_000;

export function finiteNumber(value: unknown, label: string): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new Error(`${label} must be a finite number`);
  return n;
}

export function validateVec3(value: unknown, label: string, limit = COORD_LIMIT): Vec3 {
  const v = value as Vec3;
  if (!v || typeof v !== "object") throw new Error(`${label} must be {x,y,z}`);
  const x = finiteNumber(v.x, `${label}.x`);
  const y = finiteNumber(v.y, `${label}.y`);
  const z = finiteNumber(v.z, `${label}.z`);
  if (Math.abs(x) > limit || Math.abs(y) > limit || Math.abs(z) > limit) {
    throw new Error(`${label} is outside the world bounds`);
  }
  return { x, y, z };
}

export function validateQuat(value: unknown, label = "rotation"): Quat {
  const q = value as Quat;
  if (!q || typeof q !== "object") throw new Error(`${label} must be a quaternion`);
  const x = finiteNumber(q.x, `${label}.x`);
  const y = finiteNumber(q.y, `${label}.y`);
  const z = finiteNumber(q.z, `${label}.z`);
  const w = finiteNumber(q.w, `${label}.w`);
  const len = Math.hypot(x, y, z, w);
  if (len < 1e-6) throw new Error(`${label} is degenerate`);
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

export function validateScale(value: unknown): Vec3 {
  const scale = validateVec3(value, "scale", 50);
  if (scale.x <= 0.01 || scale.y <= 0.01 || scale.z <= 0.01) throw new Error("scale must be positive");
  return scale;
}
