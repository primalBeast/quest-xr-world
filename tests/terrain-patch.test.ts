import { expect, it } from "vitest";
import * as THREE from "three";
import { buildChunkGeometry, patchChunkMesh } from "../src/client/terrainMesh.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { chunkKey, sculptAt } from "../src/shared/terrain.ts";

it("updates only the dirty chunk buffers in place and keeps finite bounds", () => {
  const rules = defaultBiomeRules();
  const deltas = new Map();
  const dirty = new THREE.Mesh(buildChunkGeometry(0, 1, rules, deltas, 8, 0, 0));
  const clean = new THREE.Mesh(buildChunkGeometry(2, 2, rules, deltas, 8, 0, 0));
  dirty.userData = { res: 8, chunkX: 0, chunkZ: 1 };
  clean.userData = { res: 8, chunkX: 2, chunkZ: 2 };
  const dirtyId = dirty.geometry.uuid;
  const cleanId = clean.geometry.uuid;
  const before = dirty.geometry.getAttribute("position").getY(0);
  sculptAt(deltas, 4, 36, 6, 1.2, "raise", rules);
  expect(patchChunkMesh(dirty, rules, deltas, 0, 0, { x: 4, z: 36, radius: 8 })).toBe(true);
  expect(dirty.geometry.uuid).toBe(dirtyId);
  expect(clean.geometry.uuid).toBe(cleanId);
  expect(dirty.geometry.getAttribute("position").getY(0)).not.toBe(before);
  const positions = dirty.geometry.getAttribute("position");
  const normals = dirty.geometry.getAttribute("normal");
  for (let i = 0; i < positions.count; i++) {
    expect(Number.isFinite(positions.getY(i))).toBe(true);
    expect(Number.isFinite(normals.getX(i)) && Number.isFinite(normals.getY(i)) && Number.isFinite(normals.getZ(i))).toBe(true);
  }
  expect(dirty.geometry.boundingSphere?.radius).toBeGreaterThan(0);
  expect(Number.isFinite(dirty.geometry.boundingSphere?.radius)).toBe(true);
  expect(chunkKey(0, 1)).toContain("0");
});
