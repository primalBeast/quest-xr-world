import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { STARTER_WORLD_ID, WorldLibrary } from "../src/server/library.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { biomeAt, canGrowTrees, sampleHeight } from "../src/shared/terrain.ts";
import { parseCookies } from "../src/server/auth.ts";
import { downhillFlow, isDownhill } from "../src/shared/water.ts";
import { PGlite } from "@electric-sql/pglite";
import { dragonRecipe, validateCompositeParts } from "../src/shared/composite.ts";

function tempWorld() {
  const dir = mkdtempSync(join(tmpdir(), "qxr-"));
  const path = join(dir, "world.sqlite");
  const db = openSqlite(path);
  const world = openWorld(db);
  return { dir, path, db, world };
}

describe("cookie parsing", () => {
  it("ignores malformed cookie values instead of throwing", () => {
    const cookies = parseCookies({ headers: { cookie: "qxr_session=%E0%A4%A; other=ok" } } as never);
    expect(cookies.other).toBe("ok");
    expect(cookies.qxr_session).toBeUndefined();
  });
});

describe("MCP tools", () => {
  it("lists the required v0.1.0 tools", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    for (const name of [
      "get_version",
      "get_world_state",
      "list_objects",
      "add_object",
      "update_object",
      "move_object",
      "delete_object",
      "list_asset_templates",
      "register_or_upgrade_template",
      "set_environment",
      "sculpt_terrain",
      "paint_terrain",
      "set_biome_rules",
      "add_water_source",
      "create_snapshot",
      "list_snapshots",
      "restore_snapshot",
      "undo",
      "redo",
      "list_landmarks",
      "add_landmark",
      "teleport_user",
      "get_pending_build_requests",
      "resolve_build_request",
      "capture_viewpoint",
      "get_vr_controller_config",
      "list_vr_controller_actions",
      "set_vr_controller_binding",
      "update_vr_controller_config",
      "reset_vr_controller_config",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("adds an object through MCP and keeps coordinates", async () => {
    const { world } = tempWorld();
    const result = await callTool(world, "add_object", {
      templateId: "lantern",
      name: "MCP Lantern",
      position: { x: 12.5, y: 4, z: -3.25 },
    });
    const object = result.structuredContent as { id: string; position: { x: number; z: number } };
    expect(object.position.x).toBe(12.5);
    expect(object.position.z).toBe(-3.25);
    const listed = await callTool(world, "list_objects", {});
    expect((listed.structuredContent as { count: number }).count).toBeGreaterThan(1);
  });
});

describe("SQLite persistence", () => {
  it("keeps objects in the same place after restart", () => {
    const { path, db, world } = tempWorld();
    const placed = world.addObject({
      templateId: "crate",
      name: "Persistent Crate",
      position: { x: 21, y: 3.5, z: 9 },
    });
    db.close();
    const reopened = openWorld(openSqlite(path));
    const found = reopened.objects.get(placed.id);
    expect(found).toBeTruthy();
    expect(found?.position).toEqual({ x: 21, y: 3.5, z: 9 });
    expect(found?.name).toBe("Persistent Crate");
  });
});

describe("biome rules", () => {
  it("grows trees below the tree line and stops above it", () => {
    const rules = defaultBiomeRules();
    expect(canGrowTrees(rules.treeLine - 1, rules)).toBe(true);
    expect(canGrowTrees(rules.treeLine + 0.2, rules)).toBe(false);
    const deltas = new Map();
    let foundAlpine = false;
    let foundForestBand = false;
    for (let x = -160; x <= 160; x += 8) {
      for (let z = -160; z <= 160; z += 8) {
        const height = sampleHeight(x, z, rules, deltas);
        const biome = biomeAt(x, z, rules, deltas);
        if (height >= rules.treeLine && height < rules.snowLine) {
          expect(["alpine", "rock", "snow", "asphalt", "grass"]).toContain(biome.biome);
          if (biome.biome === "alpine") foundAlpine = true;
        }
        if (height < rules.treeLine && height > rules.waterLevel + 2) foundForestBand = true;
      }
    }
    expect(foundAlpine).toBe(true);
    expect(foundForestBand).toBe(true);
  });
});

describe("starter island", () => {
  it("raises land around the origin and drops to ocean beyond the shore", () => {
    const rules = defaultBiomeRules();
    const deltas = new Map();
    const center = sampleHeight(0, 0, rules, deltas);
    const shore = sampleHeight(-150, 0, rules, deltas);
    const east = sampleHeight(150, 0, rules, deltas);
    const christmas = sampleHeight(6, 158, rules, deltas);
    const channel = sampleHeight(6, 118, rules, deltas);
    expect(center).toBeGreaterThan(rules.waterLevel + 2);
    expect(shore).toBeLessThan(rules.waterLevel);
    expect(east).toBeLessThan(rules.waterLevel);
    expect(christmas).toBeGreaterThan(rules.waterLevel + 2);
    expect(channel).toBeLessThan(rules.waterLevel);
  });
});

describe("island migration", () => {
  it("upgrades an older saved world and keeps custom objects", () => {
    const { path, db, world } = tempWorld();
    world.addObject({ templateId: "lantern", name: "Bradley Lantern", position: { x: 3, y: 4, z: 5 } });
    db.prepare("delete from world_meta where key = ?").run("worldPreset");
    db.close();
    const migrated = openWorld(openSqlite(path));
    expect([...migrated.objects.values()].some((object) => object.name === "Bradley Lantern")).toBe(true);
    expect(migrated.landmarks.get("spawn")?.name).toBe("Island Overlook");
  });
});

describe("multi-world library", () => {
  it("migrates the single world and keeps worlds independent across restart", () => {
    const { path, db, world } = tempWorld();
    const library = new WorldLibrary(db, world);
    library.migrate();
    const starter = library.list()[0];
    expect(starter.name).toBe("Starter Island");
    world.addObject({ templateId: "lantern", name: "Island Lamp", position: { x: 1, y: 3, z: 2 } });
    library.saveActive();
    const created = library.create("North Atoll", "archipelago");
    world.addObject({ templateId: "crate", name: "Atoll Crate", position: { x: 4, y: 2, z: 4 } });
    library.saveActive();
    db.close();

    const reopened = openSqlite(path);
    const restored = openWorld(reopened);
    const again = new WorldLibrary(reopened, restored);
    again.migrate();
    expect(again.list().map((item) => item.name).sort()).toEqual(["North Atoll", "Starter Island"]);
    again.open(starter.id);
    expect([...restored.objects.values()].some((object) => object.name === "Island Lamp")).toBe(true);
    expect([...restored.objects.values()].some((object) => object.name === "Atoll Crate")).toBe(false);
    again.open(created.id);
    expect([...restored.objects.values()].some((object) => object.name === "Atoll Crate")).toBe(true);
  });
});

describe("starter island repair", () => {
  it("restores a submerged legacy starter world without dropping custom objects", () => {
    const { world } = tempWorld();
    world.addObject({ templateId: "lantern", name: "Keep Lamp", position: { x: 3, y: 4, z: 5 } });
    const legacy = world.getState();
    legacy.worldName = "Starter Island";
    legacy.startPreset = "starter-island";
    legacy.biomeRules = { ...legacy.biomeRules, preset: "calm-ocean", waterLevel: 40, seed: 1337 };
    legacy.landmarks = legacy.landmarks.map((mark) => mark.id === "spawn" ? { ...mark, position: { x: 0, y: 0, z: 0 } } : mark);
    world.restoreFromState(legacy);
    world.repairStarterIsland();
    expect(world.biomeRules.preset).toBe("starter-island");
    expect(world.biomeRules.waterLevel).toBe(1.15);
    expect(sampleHeight(0, 0, world.biomeRules, world.terrain)).toBeGreaterThan(world.biomeRules.waterLevel + 2);
    const spawn = world.landmarks.get("spawn")!;
    expect(sampleHeight(spawn.position.x, spawn.position.z, world.biomeRules, world.terrain)).toBeGreaterThanOrEqual(world.biomeRules.waterLevel + 2.5);
    expect([...world.objects.values()].some((object) => object.name === "Keep Lamp")).toBe(true);
  });

  it("migrates an old single-world PGlite blob into a dry Starter Island", async () => {
    const source = tempWorld();
    const legacy = source.world.getState();
    legacy.worldPreset = undefined;
    legacy.biomeRules = { seed: 1337, treeLine: 26, snowLine: 38, amplitude: 62, waterLevel: 18 };
    const db = new PGlite();
    await db.exec("create table if not exists world_blob (id text primary key, payload text not null)");
    await db.query("insert into world_blob(id, payload) values ($1, $2)", ["main", JSON.stringify(legacy)]);
    const rows = await db.query<{ payload: string }>("select payload from world_blob where id = $1", ["main"]);
    const restored = tempWorld();
    restored.world.restoreFromState(JSON.parse(rows.rows[0].payload));
    restored.world.ensureIslandPreset();
    expect(restored.world.biomeRules.waterLevel).toBe(1.15);
    expect(sampleHeight(0, 0, restored.world.biomeRules, restored.world.terrain)).toBeGreaterThan(3);
    restored.world.terrain.set("0,0", { chunkX: 0, chunkZ: 0, heights: new Array(33 * 33).fill(-40), paint: new Array(33 * 33).fill(0) });
    restored.world.repairStarterIsland();
    expect(sampleHeight(0, 0, restored.world.biomeRules, restored.world.terrain)).toBeGreaterThan(restored.world.biomeRules.waterLevel + 2);
    const spawn = restored.world.landmarks.get("spawn")!;
    expect(sampleHeight(spawn.position.x, spawn.position.z, restored.world.biomeRules, restored.world.terrain)).toBeGreaterThan(1.15 + 2.5);
    await db.close();
  });
});

describe("composite objects", () => {
  it("rejects oversized or invalid composite recipes and stores a dragon", () => {
    const { world } = tempWorld();
    expect(() => validateCompositeParts([{ shape: "box", color: "red", pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] }])).toThrow(/color/);
    expect(() => validateCompositeParts(Array.from({ length: 81 }, () => dragonRecipe()[0]))).toThrow(/80/);
    const object = world.addObject({
      templateId: "custom_composite",
      name: "Dragon",
      position: { x: 6, y: 8, z: 62 },
      props: { parts: dragonRecipe() },
    });
    expect(object.templateId).toBe("custom_composite");
    expect((object.props.parts as unknown[]).length).toBeGreaterThan(8);
  });
});

describe("object validation", () => {
  it("rejects objects without a finite position", () => {
    const { world } = tempWorld();
    expect(() => world.addObject({ templateId: "crate", position: { x: Number.NaN, y: 1, z: 1 } })).toThrow(/finite/);
  });

  it("rejects landmarks without a finite position", () => {
    const { world } = tempWorld();
    expect(() => world.addLandmark("Bad", { x: Number.POSITIVE_INFINITY, y: 1, z: 1 })).toThrow(/finite/);
  });

  it("keeps a visitor grant after the visitor cookie is gone", () => {
    const { world } = tempWorld();
    expect(world.resolveRole("visitor-1", null, true, false)).toBe("visitor");
    expect(world.ownerSub).toBe("");
    world.resolveRole("owner-1", null, true, true);
    expect(world.resolveRole("guest-1", "visitor")).toBe("visitor");
    expect(world.resolveRole("guest-1", null)).toBe("visitor");
    expect(world.resolveRole("owner-1", null, true, true)).toBe("builder");
    expect(world.resolveRole("intruder", null, false)).toBe("visitor");
  });

  it("does not spend an invite until it is consumed", () => {
    const { world } = tempWorld();
    const invite = world.createInvite("cobuilder");
    expect(world.peekInvite(invite.token)).toBe("cobuilder");
    expect(world.listInvites()[0]?.uses).toBe(0);
    expect(world.consumeInvite(invite.token)).toBe("cobuilder");
    expect(world.listInvites()[0]?.uses).toBe(1);
  });
});

describe("stable starter world", () => {
  it("reopens the same starter-island id after the store is loaded again", () => {
    const dir = mkdtempSync(join(tmpdir(), "qxr-stable-"));
    const path = join(dir, "world.sqlite");
    const firstDb = openSqlite(path);
    const firstWorld = openWorld(firstDb);
    const firstLibrary = new WorldLibrary(firstDb, firstWorld);
    firstLibrary.migrate();
    expect(firstLibrary.activeId).toBe(STARTER_WORLD_ID);
    firstWorld.addObject({ templateId: "crate", name: "Persist Crate", position: { x: 2, y: 3, z: 4 } });
    firstLibrary.saveActive();
    firstDb.close();

    const secondDb = openSqlite(path);
    const secondWorld = openWorld(secondDb);
    const secondLibrary = new WorldLibrary(secondDb, secondWorld);
    secondLibrary.migrate();
    expect(secondLibrary.activeId).toBe(STARTER_WORLD_ID);
    expect([...secondWorld.objects.values()].some((object) => object.name === "Persist Crate")).toBe(true);
    secondDb.close();
  });
});

describe("downhill water", () => {
  it("caps oversized sculpt radii instead of walking unbounded chunks", () => {
    const { world } = tempWorld();
    const chunks = world.sculptTerrain(0, 0, 10_000, 1, "raise");
    expect(chunks.length).toBeLessThan(20);
  });

  it("flows downhill and never climbs the heightfield", () => {
    const rules = defaultBiomeRules();
    const deltas = new Map();
    const path = downhillFlow({ id: "spring", x: -10, z: -12, flow: 1 }, rules, deltas);
    expect(path.points.length).toBeGreaterThan(1);
    expect(isDownhill(path)).toBe(true);
    for (let i = 1; i < path.points.length; i++) {
      expect(path.points[i].y).toBeLessThanOrEqual(path.points[i - 1].y + 0.05);
    }
  });
});

describe("save and load", () => {
  it("restores object positions, spawned objects, and damage from a snapshot", () => {
    const { world } = tempWorld();
    const cottage = [...world.objects.values()].find((object) => object.id === "xmas-cottage-0");
    expect(cottage).toBeTruthy();
    const crate = world.addObject({ templateId: "crate", name: "Save Crate", position: { x: 3, y: 4, z: 9 } });
    world.moveObject(crate.id, { x: 8, y: 4, z: 11 });
    const saved = world.createSnapshot("Slot 1");
    world.applyForce(cottage!.id, { kind: "blast", force: 200 });
    world.deleteObject(crate.id);
    expect(world.objects.get(cottage!.id)?.props.destroyed === true || Number(world.objects.get(cottage!.id)?.props.hp) < Number(cottage!.props.maxHp ?? 86)).toBe(true);
    const restored = world.restoreSnapshot(saved.id);
    const back = restored.objects.find((object) => object.id === "xmas-cottage-0");
    expect(back?.props.destroyed).not.toBe(true);
    expect(back?.position).toEqual(cottage!.position);
    expect(restored.objects.some((object) => object.id === crate.id && object.position.x === 8)).toBe(true);
  });

  it("restores the Christmas tree and terrain after Slot 1 is loaded", () => {
    const { world } = tempWorld();
    const tree = world.objects.get("xmas-tree");
    expect(tree).toBeTruthy();
    expect(tree?.props.destroyed).not.toBe(true);
    const crate = world.addObject({ templateId: "crate", name: "Slot Crate", position: { x: 2, y: 4, z: 8 } });
    world.sculptTerrain(4, 10, 4, 1.2, "raise");
    const savedTerrain = world.getState().terrainChunks.map((chunk) => ({ ...chunk, heights: chunk.heights ? [...chunk.heights] : null }));
    const saved = world.createSnapshot("Slot 1");
    world.applyForce("xmas-tree", { kind: "blast", force: 400 });
    world.deleteObject(crate.id);
    world.addObject({ templateId: "crate", name: "Later Crate", position: { x: 9, y: 4, z: 12 } });
    world.sculptTerrain(4, 10, 4, 1.2, "lower");
    expect(world.objects.get("xmas-tree")?.props.destroyed).toBe(true);
    const restored = world.restoreSnapshot(saved.id);
    const back = restored.objects.find((object) => object.id === "xmas-tree");
    expect(back?.props.destroyed).not.toBe(true);
    expect(Number(back?.props.hp ?? 1)).toBeGreaterThan(0);
    expect(restored.objects.some((object) => object.id === crate.id)).toBe(true);
    expect(restored.objects.some((object) => object.name === "Later Crate")).toBe(false);
    expect(restored.terrainChunks).toEqual(savedTerrain);
  });

  it("replaces a named save slot and lists newest saves first", () => {
    const { world } = tempWorld();
    world.createSnapshot("Slot 1");
    world.createSnapshot("Later");
    world.createSnapshot("Slot 1", true);
    const names = world.listSnapshots().map((save) => save.name);
    expect(names.filter((name) => name === "Slot 1")).toHaveLength(1);
    expect(names).toContain("Later");
  });

  it("keeps Christmas Island objects intact across a portal trip", () => {
    const dir = mkdtempSync(join(tmpdir(), "qxr-xmas-"));
    const db = openSqlite(join(dir, "world.sqlite"));
    const world = openWorld(db);
    const library = new WorldLibrary(db, world);
    library.migrate();
    const before = [...world.objects.values()].filter((object) => object.id.startsWith("xmas-"));
    expect(before.length).toBeGreaterThan(4);
    expect(before.every((object) => object.props.destroyed !== true)).toBe(true);
    library.travel("object-mall", library.activeId);
    library.travel("starter-island", library.activeId);
    const after = [...world.objects.values()].filter((object) => object.id.startsWith("xmas-"));
    expect(after).toHaveLength(before.length);
    expect(after.every((object) => object.props.destroyed !== true)).toBe(true);
  });
});
