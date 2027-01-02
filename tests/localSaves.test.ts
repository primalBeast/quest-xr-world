import { expect, it } from "vitest";
import { listLocalSaves, readLocalSave, resetLocalSavesForTests, writeLocalSave } from "../src/client/localSaves.ts";
import { LocalBuild } from "../src/client/localBuild.ts";
import { LocalPhysics } from "../src/client/localPhysics.ts";
import { defaultBiomeRules, defaultEnvironment } from "../src/shared/schema.ts";
import { SCHEMA_VERSION } from "../src/shared/version.ts";
import type { WorldObject, WorldState } from "../src/shared/schema.ts";

function world(name: string): WorldState {
  return {
    schemaVersion: SCHEMA_VERSION,
    worldId: "starter-island",
    worldName: name,
    revision: 1,
    environment: defaultEnvironment(),
    biomeRules: defaultBiomeRules(),
    templates: [],
    objects: [],
    landmarks: [],
    waterSources: [],
    terrainChunks: [],
    buildRequests: [],
  };
}

it("stores visitor save slots on the device and restores them", async () => {
  resetLocalSavesForTests();
  const saved = await writeLocalSave("Slot 1", world("Island"), true);
  expect(saved.name).toBe("Slot 1");
  expect((await listLocalSaves()).map((save) => save.name)).toEqual(["Slot 1"]);
  expect((await readLocalSave(saved.id)).worldName).toBe("Island");
  await writeLocalSave("Slot 1", world("Updated"), true);
  const slots = await listLocalSaves();
  expect(slots).toHaveLength(1);
  expect((await readLocalSave(slots[0].id)).worldName).toBe("Updated");
});

function tree(destroyed: boolean): WorldObject {
  return {
    id: "xmas-tree",
    templateId: "pine-tree",
    name: "Village Christmas Tree",
    position: { x: 6, y: 4, z: 158 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: { destroyed, hp: destroyed ? 0 : 42, maxHp: 42, decor: true },
    createdAt: "",
    updatedAt: "",
  };
}

it("loads Slot 1 without reapplying a Christmas tree destroyed after the save", async () => {
  resetLocalSavesForTests();
  const shared = { ...world("Island"), objects: [tree(false)], terrainChunks: [{ chunkX: 0, chunkZ: 0, heights: [1, 1], paint: null }] };
  const saved = { ...shared, objects: [tree(false)], terrainChunks: [{ chunkX: 0, chunkZ: 0, heights: [1, 1], paint: null }] };
  const slot = await writeLocalSave("Slot 1", saved, true);

  const physics = new LocalPhysics(true);
  physics.merge(shared);
  physics.hit(shared, "xmas-tree", { kind: "blast", force: 400, point: tree(false).position, direction: { x: 0, y: 1, z: 0 } });
  const destroyed = physics.merge(shared);
  expect(destroyed.objects.find((object) => object.id === "xmas-tree")?.props.destroyed).toBe(true);

  const loaded = await readLocalSave(slot.id);
  const build = new LocalBuild();
  const restoredPhysics = new LocalPhysics(true);
  restoredPhysics.clear(loaded.worldId);
  build.adopt(loaded, shared);
  restoredPhysics.adopt(loaded, shared);
  const restored = restoredPhysics.merge(build.merge(shared));
  expect(restored.objects.find((object) => object.id === "xmas-tree")?.props.destroyed).not.toBe(true);
  expect(restored.terrainChunks[0]?.heights).toEqual([1, 1]);

  const later = new LocalPhysics(true);
  const synced = later.merge(shared);
  expect(synced.objects.find((object) => object.id === "xmas-tree")?.props.destroyed).not.toBe(true);
});
