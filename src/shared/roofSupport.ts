import { cottageYaw } from "./structure.ts";
import type { WorldObject } from "./schema.ts";

// Chalet pitches match the five Christmas village houses and lodge templates.
const CHALET_PITCH = [0.85, 0.71, 0.94, 0.6, 0.78];

function yawOf(object: WorldObject) {
  const q = object.rotation;
  const saved = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  if (object.id.startsWith("xmas-cottage-")) return (cottageYaw[Number(object.id.slice(13))] ?? 0) + saved;
  const lodge = /^lodge-(\d)$/.exec(object.templateId);
  if (lodge) return saved;
  return saved;
}

function localPoint(object: WorldObject, x: number, z: number) {
  const yaw = yawOf(object);
  const dx = (x - object.position.x) / object.scale.x;
  const dz = (z - object.position.z) / object.scale.z;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

function chaletIndex(object: WorldObject) {
  if (object.id.startsWith("xmas-cottage-")) return Number(object.id.slice(13));
  const lodge = /^lodge-(\d)$/.exec(object.templateId);
  return lodge ? Number(lodge[1]) : -1;
}

// Roof height in world metres, or undefined when the point is outside the roof.
export function roofHeight(object: WorldObject, x: number, z: number): number | undefined {
  if (object.props.destroyed === true) return undefined;
  const local = localPoint(object, x, z);
  const index = chaletIndex(object);
  if (index >= 0 && index < CHALET_PITCH.length) {
    if (Math.abs(local.x) > 2.55 || Math.abs(local.z) > 2.28) return undefined;
    const pitch = CHALET_PITCH[index];
    const peak = 2.44 + 2.1 * pitch;
    // Snow sits a little above the pitched boards.
    return object.position.y + (peak - Math.abs(local.x) * pitch + 0.18) * object.scale.y;
  }
  if (object.templateId !== "cabin" || object.props.decor === true) return undefined;
  if (Math.abs(local.x) > 2.4 || Math.abs(local.z) > 2.05) return undefined;
  const ridge = 3.72 - Math.abs(local.z) * 0.62;
  return object.position.y + ridge * object.scale.y;
}

export function isRoofBuilding(object: WorldObject) {
  return chaletIndex(object) >= 0 || (object.templateId === "cabin" && object.props.decor !== true);
}
