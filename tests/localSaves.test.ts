import { expect, it } from "vitest";
import { listLocalSaves, readLocalSave, resetLocalSavesForTests, writeLocalSave } from "../src/client/localSaves.ts";
import { defaultBiomeRules, defaultEnvironment } from "../src/shared/schema.ts";
import { SCHEMA_VERSION } from "../src/shared/version.ts";
import type { WorldState } from "../src/shared/schema.ts";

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
