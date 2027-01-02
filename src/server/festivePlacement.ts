import type { WorldObject } from "../shared/schema.ts";
import { FESTIVE_TEMPLATES } from "../shared/templates.ts";
import { CHRISTMAS_ISLAND } from "../shared/terrain.ts";

type Point = { x: number; z: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

// Resolve saved MCP creations before adding any of our own models. One composite
// can contain both elves, while other saves have a separate object for each.
export function festivePlacements(
  objects: Map<string, WorldObject>,
  height: (x: number, z: number) => number,
  sea: number,
) {
  const existing = [...objects.values()];
  const originals = existing.filter(
    (o) =>
      !o.templateId?.startsWith("starlight-") &&
      o.position &&
      distance(o.position, CHRISTMAS_ISLAND) > CHRISTMAS_ISLAND.radius,
  );
  const matches = (pattern: RegExp) => originals.filter((o) => pattern.test(o.name + " " + o.templateId + " " + o.id));
  const deer = matches(/reindeer|rudol(?:ph|f)|\bcaribou\b/i)[0];
  const elves = matches(/(?:^|[^a-z])(?:elf|elves|elven)(?:[^a-z]|$)|christmaself|santaelf/i);
  const anchors = [deer ?? elves[0], elves[0] ?? deer, elves[1] ?? elves[0] ?? deer];
  const occupied: Point[] = existing.map((o) => o.position).filter(Boolean);
  const result = [];
  for (const village of [false, true]) {
    for (const [i, template] of FESTIVE_TEMPLATES.entries()) {
      if (template.id === "starlight-rowan-v2" || template.id === "starlight-rowan-v3" || template.id === "starlight-rowan-v4") continue;
      if (!village && template.id === "starlight-rowan") continue;
      const id = template.id + (village ? "-village" : "-shore");
      if (objects.has(id)) continue;
      const anchor = village ? undefined : anchors[i];
      const fallback = village
        ? { x: [9.8, 8.15, 11.4, 10.65][i], z: [155.6, 156.1, 156.2, 154.45][i] }
        : { x: [-2, -3.65, -0.4][i], z: [52, 52.5, 52.45][i] };
      const centre = anchor?.position ?? fallback;
      const candidates: Point[] = anchor ? [] : [fallback];
      for (const radius of [1.9, 2.55, 3.3, 4.1]) {
        for (let n = 0; n < 12; n++) {
          const angle = (n * Math.PI) / 6 + (i === 2 ? Math.PI : 0);
          candidates.push({ x: centre.x + radius * Math.cos(angle), z: centre.z + radius * Math.sin(angle) });
        }
      }
      const point = candidates.find((p) => {
        if (Math.abs(p.x) > 100000 || Math.abs(p.z) > 100000) return false;
        if (distance(p, CHRISTMAS_ISLAND) < 2.75) return false;
        if (occupied.some((q) => distance(p, q) < 1.35)) return false;
        if (existing.some((o) => o.templateId === "cabin" && o.position && distance(p, o.position) < 3.6)) return false;
        const y = height(p.x, p.z);
        return (
          y > sea + 0.25 &&
          Math.abs(height(p.x + 0.45, p.z) - height(p.x - 0.45, p.z)) < 0.32 &&
          Math.abs(height(p.x, p.z + 0.45) - height(p.x, p.z - 0.45)) < 0.32
        );
      });
      if (!point) continue;
      occupied.push(point);
      const yaw = village ? Math.PI + [0.72, -0.24, 0.28, 0.16][i] : [0.72, 0.24, -0.28][i];
      result.push({ id, template, position: { ...point, y: height(point.x, point.z) }, yaw });
    }
  }
  return result;
}
