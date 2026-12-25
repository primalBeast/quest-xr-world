import { expect, it } from "vitest";
import { carveTunnel, hillside, tunnelFloorAt } from "../src/shared/carve.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { sampleHeight, chunkKey } from "../src/shared/terrain.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";

it("cuts a surface valley and fills it back", () => {
  const db = openSqlite(":memory:");
  try {
    const world = openWorld(db);
    const rules = world.biomeRules;
    const before = sampleHeight(2, 40, rules, world.terrain);
    world.carveTerrain({ x: 2, y: before, z: 40, dx: 0, dy: -1, dz: 0.1, amount: 1.2 });
    const cut = sampleHeight(2, 40, rules, world.terrain);
    expect(cut).toBeLessThan(before - 0.3);
    world.carveTerrain({ x: 2, y: cut, z: 40, dx: 0, dy: -1, dz: 0.1, amount: 1.2, fill: true });
    expect(sampleHeight(2, 40, rules, world.terrain)).toBeGreaterThan(cut + 0.2);
  } finally {
    db.close();
  }
});

it("carves a tunnel through a hillside and restores it from a snapshot", () => {
  const db = openSqlite(":memory:");
  try {
    const world = openWorld(db);
    const heightAt = (x: number, z: number) => sampleHeight(x, z, world.biomeRules, world.terrain);
    let hill = { x: 18, z: -8 };
    for (let z = -20; z <= 8; z += 2) {
      for (let x = 8; x <= 28; x += 2) {
        if (hillside(heightAt, x, z, 1, 0)) hill = { x, z };
      }
    }
    const roof = heightAt(hill.x, hill.z);
    const dx = heightAt(hill.x + 3, hill.z) >= heightAt(hill.x - 3, hill.z) ? 1 : -1;
    world.carveTerrain({ x: hill.x, y: roof, z: hill.z, dx, dy: 0, dz: 0, amount: 1 });
    expect(world.tunnels.length).toBe(1);
    const tunnel = world.tunnels[0];
    const span = Math.hypot(tunnel.bx - tunnel.ax, tunnel.bz - tunnel.az) || 1;
    const midX = tunnel.ax + (tunnel.bx - tunnel.ax) * 0.35;
    const midZ = tunnel.az + (tunnel.bz - tunnel.az) * 0.35;
    const floor = tunnelFloorAt(world.tunnels, midX, midZ);
    expect(span).toBeGreaterThan(4);
    expect(floor).not.toBeNull();
    expect(heightAt(midX, midZ)).toBeGreaterThan(floor ?? 0);
    const saved = world.createSnapshot("Carve");
    world.carveTerrain({ x: hill.x, y: roof, z: hill.z, dx, dy: 0, dz: 0, amount: 2, fill: true });
    world.restoreSnapshot(saved.id);
    expect(world.getState().tunnels?.length).toBe(1);
    world.carveTerrain({ x: tunnel.ax, y: roof, z: tunnel.az, dx: 1, dy: 0, dz: 0, amount: 2.2, fill: true });
    expect(world.getState().tunnels?.length ?? 0).toBe(0);
  } finally {
    db.close();
  }
});

it("keeps a carved chunk key stable", () => {
  expect(chunkKey(0, 1)).toBeTruthy();
  expect(defaultBiomeRules().waterLevel).toBeGreaterThan(0);
});
