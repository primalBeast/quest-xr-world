import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";
import { dragonRecipe } from "../src/shared/composite.ts";

function tempWorld() {
  const dir = mkdtempSync(join(tmpdir(), "qxr-phys-"));
  const db = openSqlite(join(dir, "world.sqlite"));
  return openWorld(db);
}

describe("physical destruction", () => {
  it("damages and destroys trees, cottages, and composites with spinning debris", () => {
    const world = tempWorld();
    const tree = [...world.objects.values()].find((object) => object.templateId === "oak-tree" || object.templateId === "pine-tree");
    const cottage = world.objects.get("xmas-cottage-0");
    expect(tree).toBeTruthy();
    expect(cottage).toBeTruthy();
    const composite = world.addObject({
      templateId: "custom_composite",
      name: "Test Dragon",
      position: { x: 4, y: 8, z: 20 },
      props: { parts: dragonRecipe() },
    });

    const hit = world.applyForce(tree!.id, { force: 12, kind: "punch", direction: { x: 1, y: 0.2, z: 0 } });
    expect(hit.damage).toBeGreaterThan(0);
    expect(hit.body.hp).toBeLessThan(hit.body.maxHp);
    expect(hit.debris.length).toBeGreaterThan(0);

    const brokenTree = world.applyForce(tree!.id, { force: 180, kind: "blast", direction: { x: 1, y: 0.4, z: 0 } });
    expect(brokenTree.destroyed).toBe(true);
    expect(world.objects.get(tree!.id)?.props.destroyed).toBe(true);
    expect(brokenTree.debris.some((piece) => Math.hypot(piece.velocity.x, piece.velocity.y, piece.velocity.z) > 1)).toBe(true);
    expect(brokenTree.debris.some((piece) => Math.hypot(piece.angular.x, piece.angular.y, piece.angular.z) > 0.5)).toBe(true);

    const brokenCottage = world.applyForce(cottage!.id, { force: 220, kind: "blast", direction: { x: 0, y: 0.3, z: 1 } });
    expect(brokenCottage.destroyed).toBe(true);
    const brokenComposite = world.applyForce(composite.id, { force: 160, kind: "slash", direction: { x: 0, y: 0.2, z: 1 } });
    expect(brokenComposite.destroyed).toBe(true);
    expect(world.objects.get(composite.id)?.props.destroyed).toBe(true);
  });

  it("transfers a chain-reaction crush to a nearby object", () => {
    const world = tempWorld();
    const a = world.addObject({ templateId: "crate", name: "Thrown Crate", position: { x: 1, y: 8, z: 12 } });
    const b = world.addObject({ templateId: "crate", name: "Neighbor Crate", position: { x: 2.2, y: 8, z: 12 } });
    const before = Number(world.objects.get(b.id)?.props.hp);
    const result = world.applyForce(a.id, { force: 160, kind: "throw", direction: { x: 1, y: 0.2, z: 0 } });
    expect(result.destroyed).toBe(true);
    expect(result.chained).toContain(b.id);
    expect(Number(world.objects.get(b.id)?.props.hp)).toBeLessThan(before);
  });

  it("restores destroyed objects through the MCP tool", async () => {
    const world = tempWorld();
    const names = MCP_TOOLS.map((tool) => tool.name);
    expect(names).toContain("apply_physical_force");
    expect(names).toContain("restore_destroyed_objects");
    const crate = world.addObject({ templateId: "crate", name: "Breakable Crate", position: { x: 0, y: 8, z: 10 } });
    await callTool(world, "apply_physical_force", { objectId: crate.id, force: 180, kind: "blast", direction: { x: 0, y: 1, z: 0 } });
    expect(world.objects.get(crate.id)?.props.destroyed).toBe(true);
    const restored = await callTool(world, "restore_destroyed_objects", {});
    expect(restored.structuredContent).toMatchObject({ restored: expect.any(Number) });
    expect(world.objects.get(crate.id)?.props.destroyed).toBe(false);
    expect(Number(world.objects.get(crate.id)?.props.hp)).toBeGreaterThan(0);
  });
});
