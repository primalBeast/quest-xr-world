import type { BiomeRules, TerrainChunkDelta } from "./schema.ts";
import { biomeAt, sampleHeight } from "./terrain.ts";

export function groundCrushability(x: number, z: number, rules: BiomeRules, deltas: Map<string, TerrainChunkDelta>) {
  const biome = biomeAt(x, z, rules, deltas);
  if (biome.biome === "rock") return 0.12;
  if (biome.biome === "snow") return 0.86;
  if (biome.biome === "sand") return 0.78;
  if (biome.biome === "forest") return 0.62;
  return 0.7;
}

export function impactDent(mass: number, speed: number, footprint: number, crushability: number) {
  if (mass < 120 || speed < 3.2 || crushability < 0.2) return null;
  const energy = mass * speed * speed * crushability;
  if (energy < 1800) return null;
  const depth = Math.min(0.55, 0.04 + energy / 90000);
  const radius = Math.max(0.18, footprint);
  return { depth, radius, rim: Math.min(0.06, depth * 0.12) };
}

export function dentHeights(
  x: number,
  z: number,
  dent: { depth: number; radius: number; rim: number },
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
) {
  return sampleHeight(x, z, rules, deltas) - dent.depth;
}
