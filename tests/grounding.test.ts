import { expect, it } from "vitest";
import { followTerrain } from "../src/shared/followTerrain.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import type { WorldObject } from "../src/shared/schema.ts";

function prop(id: string, x: number, y: number, z: number): WorldObject {
  return {
    id,
    templateId: "crate",
    name: id,
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: {},
    createdAt: "",
    updatedAt: "",
  };
}

it("lowers a grounded object and leaves a grabbed or airborne object in place", () => {
  const grounded = prop("grounded", 0, 4, 0);
  const airborne = prop("airborne", 2, 9, 0);
  const held = prop("held", 4, 4, 0);
  followTerrain([grounded, airborne, held], () => 4, () => 1.5, new Set(["held"]));
  expect(grounded.position.y).toBeCloseTo(1.5);
  expect(airborne.position.y).toBeCloseTo(9);
  expect(held.position.y).toBeCloseTo(4);
});

it("raises grounded and stacked objects together", () => {
  const base = prop("base", 0, 3, 0);
  const top = prop("top", 0.2, 4.4, 0);
  followTerrain([base, top], () => 3, () => 5.2);
  expect(base.position.y).toBeCloseTo(5.2);
  expect(top.position.y).toBeCloseTo(6.6);
});

it("settles stacked objects when the ground is carved down", () => {
  const base = prop("base", 0, 6, 0);
  const top = prop("top", 0, 7.3, 0);
  followTerrain([base, top], () => 6, () => 2);
  expect(base.position.y).toBeCloseTo(2);
  expect(top.position.y).toBeCloseTo(3.3);
});

it("pushes an airborne object up when rising terrain reaches it", () => {
  const flying = prop("flying", 0, 5, 0);
  followTerrain([flying], () => 2, () => 6.5);
  expect(flying.position.y).toBeCloseTo(6.5);
});

it("moves world objects with sculpt, carve, undo, and redo", () => {
  const db = openSqlite(":memory:");
  const world = openWorld(db);
  const state = world.getState();
  const deltas = new Map(state.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, chunk]));
  const x = 12;
  const z = 12;
  const ground = sampleHeight(x, z, state.biomeRules, deltas);
  const crate = world.addObject({ templateId: "crate", name: "ground crate", position: { x, y: ground, z } });
  const lid = world.addObject({ templateId: "crate", name: "stacked crate", position: { x, y: ground + 1.2, z } });
  world.sculptTerrain(x, z, 6, 2.2, "lower");
  const lowered = world.getState();
  const loweredGround = sampleHeight(x, z, lowered.biomeRules, new Map(lowered.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, chunk])));
  expect(loweredGround).toBeLessThan(ground - 0.4);
  expect(lowered.objects.find((object) => object.id === crate.id)?.position.y).toBeCloseTo(loweredGround, 2);
  expect(lowered.objects.find((object) => object.id === lid.id)?.position.y).toBeCloseTo(loweredGround + 1.2, 2);
  world.undo();
  const undone = world.getState();
  expect(undone.objects.find((object) => object.id === crate.id)?.position.y).toBeCloseTo(ground, 2);
  world.redo();
  const redone = world.getState();
  expect(redone.objects.find((object) => object.id === crate.id)?.position.y).toBeCloseTo(loweredGround, 2);
  world.sculptTerrain(x, z, 6, 1.6, "raise");
  const raised = world.getState();
  const raisedGround = sampleHeight(x, z, raised.biomeRules, new Map(raised.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, chunk])));
  expect(raised.objects.find((object) => object.id === crate.id)?.position.y).toBeCloseTo(raisedGround, 2);
  expect(raised.objects.find((object) => object.id === lid.id)?.position.y).toBeCloseTo(raisedGround + 1.2, 2);
  const sky = world.addObject({ templateId: "crate", name: "air crate", position: { x: x + 1, y: raisedGround + 8, z } });
  world.carveTerrain({ x: x + 1, z, amount: 1.4 });
  expect(world.getState().objects.find((object) => object.id === sky.id)?.position.y).toBeCloseTo(raisedGround + 8, 2);
  db.close();
});
