import { fortressSite } from "./fortress.ts";
import { BRIDGE } from "./shire.ts";
import type { WorldObject } from "./schema.ts";

const GROUND_BAND = 2.4;
const STACK_RADIUS = 1.45;

export function followTerrain(
  objects: WorldObject[],
  previousGround: (x: number, z: number) => number,
  nextGround: (x: number, z: number) => number,
  held: ReadonlySet<string> = new Set(),
) {
  const live = objects.filter((object) => !fortressSite(object.templateId) && object.templateId!==BRIDGE && object.props.destroyed !== true && !held.has(object.id));
  const before = new Map(live.map((object) => [object.id, object.position.y]));
  const order = [...live].sort((a, b) => a.position.y - b.position.y);
  for (const object of order) {
    const y = before.get(object.id)!;
    const support = order.find((other) => {
      if (other.id === object.id) return false;
      const otherY = before.get(other.id)!;
      if (otherY >= y - 0.05) return false;
      if (Math.hypot(other.position.x - object.position.x, other.position.z - object.position.z) > STACK_RADIUS) return false;
      return y - otherY < 3.6;
    });
    if (support) {
      const gap = y - before.get(support.id)!;
      if (gap > 0.12) object.position.y = support.position.y + gap;
      continue;
    }
    const previous = previousGround(object.position.x, object.position.z);
    const next = nextGround(object.position.x, object.position.z);
    const standing = y >= previous - 0.35 && y <= previous + GROUND_BAND;
    if (standing) object.position.y = next;
    else if (y < next) object.position.y = next;
    else if (next < previous - 0.02 && y > next + 0.05 && y <= previous + GROUND_BAND) object.position.y = next;
  }
  return objects;
}
