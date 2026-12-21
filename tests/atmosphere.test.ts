import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DAY_SECONDS,
  advanceTime,
  createAtmosphere,
  moonElevation,
  starVisibility,
  stepAtmosphere,
  sunElevation,
} from "../src/shared/atmosphere.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";

describe("day night cycle", () => {
  it("wraps a full day after 1800 seconds and shows stars only at night", () => {
    expect(advanceTime(23.5, DAY_SECONDS)).toBeCloseTo(23.5, 5);
    expect(advanceTime(10, DAY_SECONDS)).toBeCloseTo(10, 5);
    expect(advanceTime(0, 900)).toBeCloseTo(12, 5);
    expect(sunElevation(12)).toBeGreaterThan(sunElevation(7));
    expect(sunElevation(12)).toBeGreaterThan(50);
    expect(moonElevation(0)).toBeGreaterThan(20);
    expect(starVisibility(23, 0.1)).toBeGreaterThan(0.7);
    expect(starVisibility(12, 0.1)).toBe(0);
  });

  it("starts at a random time and weather, then blends weather gradually", () => {
    const rolls = [0.1, 0.05, 0.9, 0.2];
    let index = 0;
    const random = () => rolls[index++ % rolls.length];
    const start = createAtmosphere(random);
    expect(start.timeOfDay).toBeGreaterThanOrEqual(0);
    expect(start.timeOfDay).toBeLessThan(24);
    expect(start.weather).toBeTruthy();
    const waiting = { ...start, untilChange: 0.01, blend: 1 };
    const changing = stepAtmosphere(waiting, 0.02, () => 0);
    expect(changing.blend).toBe(0);
    expect(changing.targetWeather).not.toBe(changing.weather);
    const mid = stepAtmosphere(changing, 20, () => 0);
    expect(mid.blend).toBeGreaterThan(0);
    expect(mid.blend).toBeLessThan(1);
    expect(mid.weather).toBe(changing.weather);
  });

  it("reads and sets atmosphere through MCP", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qxr-sky-"));
    const world = openWorld(openSqlite(join(dir, "world.sqlite")));
    expect(MCP_TOOLS.map((tool) => tool.name)).toEqual(expect.arrayContaining(["get_atmosphere", "set_atmosphere"]));
    await callTool(world, "set_atmosphere", { timeOfDay: 22.25, weather: "snow_flurry" });
    const got = await callTool(world, "get_atmosphere", {});
    expect(got.structuredContent).toMatchObject({ timeOfDay: 22.25, weather: "snow_flurry" });
    expect((got.structuredContent as { starVisibility: number }).starVisibility).toBeGreaterThan(0.3);
  });
});
