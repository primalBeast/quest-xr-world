import { expect, it } from "vitest";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { sampleHeight, CHRISTMAS_ISLAND } from "../src/shared/terrain.ts";
import { collectObstacles, dropAlienBody, overlapsObstacle } from "../src/shared/alienAvoidance.ts";
import { patrolAlien, runnerId } from "../src/shared/runner.ts";

function seeded(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

it("lets the Christmas Island alien roam the interior as well as the shore", () => {
  const db = openSqlite(":memory:");
  try {
    const { objects, biomeRules } = openWorld(db).getState();
    const terrain = new Map();
    const height = (x: number, z: number) => sampleHeight(x, z, biomeRules, terrain) - biomeRules.waterLevel;
    const obstacles = collectObstacles(objects.filter((object) => object.id !== runnerId));
    const runner = { id: runnerId, position: { x: 6, y: height(6, 166.4) + biomeRules.waterLevel, z: 166.4 } };
    const random = seeded(7);
    let inland = 0, coast = 0, collisions = 0, wet = 0;
    const quadrants = new Set<string>();
    for (let frame = 0; frame < 10800; frame++) {
      const body = patrolAlien(runner, 1 / 60, obstacles, height, random);
      if (body.bounce || overlapsObstacle(body.x, body.z, obstacles)) collisions++;
      if (height(body.x, body.z) < 0.2) wet++;
      const dx = body.x - CHRISTMAS_ISLAND.x, dz = body.z - CHRISTMAS_ISLAND.z;
      const radius = Math.hypot(dx, dz);
      if (radius < 16) inland++;
      else coast++;
      quadrants.add(`${dx >= 0 ? "e" : "w"}${dz >= 0 ? "s" : "n"}`);
    }
    const total = inland + coast;
    expect(collisions).toBe(0);
    expect(wet).toBe(0);
    expect(inland / total).toBeGreaterThan(0.28);
    expect(coast / total).toBeGreaterThan(0.12);
    expect(quadrants.size).toBe(4);
  } finally {
    dropAlienBody(runnerId);
    db.close();
  }
});
