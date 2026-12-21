import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { biomeAt, canGrowTrees, sampleHeight } from "../src/shared/terrain.ts";
import { parseCookies } from "../src/server/auth.ts";
import { downhillFlow, isDownhill } from "../src/shared/water.ts";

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
    const shore = sampleHeight(0, 150, rules, deltas);
    const east = sampleHeight(150, 0, rules, deltas);
    expect(center).toBeGreaterThan(rules.waterLevel + 2);
    expect(shore).toBeLessThan(rules.waterLevel);
    expect(east).toBeLessThan(rules.waterLevel);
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
    world.resolveRole("owner-1", null);
    expect(world.resolveRole("guest-1", "visitor")).toBe("visitor");
    expect(world.resolveRole("guest-1", null)).toBe("visitor");
    expect(world.resolveRole("owner-1", null)).toBe("builder");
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
