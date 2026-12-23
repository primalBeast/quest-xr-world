import type { BiomeRules, TerrainChunkDelta, Vec3, WaterSource } from "./schema.ts";
import { sampleHeight } from "./terrain.ts";

export interface WaterPath {
  sourceId: string;
  points: Vec3[];
  pooled: boolean;
  basin: Vec3 | null;
}

const NEIGHBORS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function downhillFlow(
  source: WaterSource,
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
  step = 2,
  maxSteps = 180,
): WaterPath {
  const points: Vec3[] = [];
  let x = source.x;
  let z = source.z;
  let height = sampleHeight(x, z, rules, deltas);
  points.push({ x, y: height + 0.08, z });
  const visited = new Set<string>();
  let pooled = false;
  let basin: Vec3 | null = null;

  for (let i = 0; i < maxSteps; i++) {
    const key = `${x.toFixed(1)},${z.toFixed(1)}`;
    if (visited.has(key)) {
      pooled = true;
      basin = { x, y: height, z };
      break;
    }
    visited.add(key);

    let bestX = x;
    let bestZ = z;
    let bestH = height;
    for (const [dx, dz] of NEIGHBORS) {
      const nx = x + dx * step;
      const nz = z + dz * step;
      const nh = sampleHeight(nx, nz, rules, deltas);
      if (nh < bestH - 0.01) {
        bestH = nh;
        bestX = nx;
        bestZ = nz;
      }
    }

    if (bestX === x && bestZ === z) {
      pooled = true;
      basin = { x, y: height, z };
      break;
    }

    x = bestX;
    z = bestZ;
    height = bestH;
    points.push({ x, y: height + 0.08, z });

    if (height <= rules.waterLevel) {
      pooled = true;
      basin = { x, y: rules.waterLevel, z };
      break;
    }
  }

  return { sourceId: source.id, points, pooled, basin };
}

export function computeAllFlows(
  sources: WaterSource[],
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
): WaterPath[] {
  return sources.map((source) => downhillFlow(source, rules, deltas));
}

export function isDownhill(path: WaterPath): boolean {
  for (let i = 1; i < path.points.length; i++) {
    if (path.points[i].y > path.points[i - 1].y + 0.05) return false;
  }
  return path.points.length >= 1;
}
