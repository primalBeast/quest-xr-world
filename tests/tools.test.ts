import { expect, it } from "vitest";
import { terrainAim, toolHint } from "../src/client/toolHints.ts";
import { LocalBuild, terrainSignature } from "../src/client/localBuild.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import { chunkKey } from "../src/shared/terrain.ts";

it("names the control for every building tool on desktop and in VR", () => {
  for (const tool of ["select", "place", "raise", "lower", "carve", "paint", "water", "speak"]) {
    expect(toolHint(tool, "desktop").length).toBeGreaterThan(12);
    expect(toolHint(tool, "vr")).toMatch(/trigger/i);
  }
  expect(toolHint("place", "desktop")).toMatch(/click/i);
  expect(toolHint("raise", "vr")).toMatch(/hold trigger/i);
  expect(toolHint("raise", "vr")).toMatch(/right stick/i);
  expect(toolHint("raise", "desktop")).toMatch(/Raise\/Lower/);
  expect(toolHint("carve", "vr")).toMatch(/carve valleys/i);
  expect(toolHint("carve", "desktop")).toMatch(/valleys, canyons, or river beds/i);
  expect(toolHint("carve", "vr")).not.toMatch(/tunnel|cylinder|hill/i);
  expect(toolHint("carve", "desktop")).not.toMatch(/tunnel|cylinder|hill/i);
});

it("aims a building tool at the ground even when the ray hits an object first", () => {
  expect(terrainAim({ x: 1, y: 2, z: 3 }, { x: 9, y: 9, z: 9 })).toEqual({ x: 1, y: 2, z: 3 });
  expect(terrainAim(null, { x: 4, y: 5, z: 6 })).toEqual({ x: 4, y: 5, z: 6 });
});

it("raises local terrain height and changes the chunk signature used to rebuild the mesh", () => {
  const rules = defaultBiomeRules();
  const world = {
    terrainChunks: [],
    objects: [],
    waterSources: [],
    biomeRules: rules,
  } as unknown as import("../src/shared/schema.ts").WorldState;
  const before = sampleHeight(4, 8, rules, new Map());
  const build = new LocalBuild();
  build.sculpt(world, 4, 8, "raise", rules, 1.3);
  const merged = build.merge(world);
  const deltas = new Map(merged.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), chunk]));
  expect(sampleHeight(4, 8, rules, deltas)).toBeGreaterThan(before + 0.4);
  expect(terrainSignature(world.terrainChunks)).not.toBe(terrainSignature(merged.terrainChunks));
  build.sculpt(merged, 4, 8, "lower", rules, 0.4);
  const lowered = build.merge(world);
  const lowerDeltas = new Map(lowered.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), chunk]));
  expect(sampleHeight(4, 8, rules, lowerDeltas)).toBeLessThan(sampleHeight(4, 8, rules, deltas));
});
