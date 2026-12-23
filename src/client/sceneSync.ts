import type { WorldObject } from "../shared/schema.ts";

export interface SceneObjectView {
  id: string;
  x: number;
  y: number;
  z: number;
}

export function diffWorldObjects(previous: SceneObjectView[], next: WorldObject[]): {
  added: WorldObject[];
  updated: WorldObject[];
  removed: string[];
} {
  const before = new Map(previous.map((item) => [item.id, item]));
  const after = new Set(next.map((item) => item.id));
  const added: WorldObject[] = [];
  const updated: WorldObject[] = [];
  for (const object of next) {
    const prior = before.get(object.id);
    if (!prior) added.push(object);
    else if (prior.x !== object.position.x || prior.y !== object.position.y || prior.z !== object.position.z) updated.push(object);
  }
  const removed = previous.filter((item) => !after.has(item.id)).map((item) => item.id);
  return { added, updated, removed };
}
