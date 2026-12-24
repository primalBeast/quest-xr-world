import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DAY_SECONDS, randomizeSky, WEATHER_STATES,
  advanceTime,
  createAtmosphere,
  starVisibility,
  stepAtmosphere,
} from "../src/shared/atmosphere.ts";
import { celestialForHour, sceneLuminance, shadowDirection } from "../src/shared/ephemeris.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { openWorld } from "../src/server/world.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";

describe("day night cycle", () => {
  it("wraps a 48 minute day and keeps nights darker than daylight", () => {
    expect(DAY_SECONDS).toBe(2880);
    expect(advanceTime(23.5, DAY_SECONDS)).toBeCloseTo(23.5, 5);
    expect(advanceTime(0, 1440)).toBeCloseTo(12, 5);
    const winter = new Date("2026-12-21T18:00:00Z");
    const summer = new Date("2026-06-21T16:00:00Z");
    const winterNoon = celestialForHour(winter, 12.4).sun;
    const summerNoon = celestialForHour(summer, 13.4).sun;
    expect(summerNoon.altitude).toBeGreaterThan(winterNoon.altitude + 30);
    expect(winterNoon.azimuth).toBeGreaterThan(160);
    expect(winterNoon.azimuth).toBeLessThan(200);
    const moon = celestialForHour(winter, 0).moon;
    expect(moon.illumination).toBeGreaterThanOrEqual(0);
    expect(moon.illumination).toBeLessThanOrEqual(1);
    expect(sceneLuminance(-40, -40, 0, 0).ambient).toBeLessThan(0.08);
    expect(sceneLuminance(40, 0, 0, 0).ambient).toBeGreaterThan(0.7);
    expect(sceneLuminance(-30, 50, 1, 0).ambient).toBeGreaterThan(sceneLuminance(-30, -20, 0, 0).ambient);
    const eastShadow = shadowDirection(30, 90);
    expect(eastShadow.x).toBeLessThan(-0.9);
    expect(Math.abs(eastShadow.z)).toBeLessThan(0.1);
    expect(starVisibility(23, 0.1, winter)).toBeGreaterThan(0.7);
    expect(starVisibility(12.4, 0.1, winter)).toBe(0);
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

it("randomizes the selected sky value independently, even mid-transition",()=>{
  const start={...createAtmosphere(),timeOfDay:23.75,blend:.35};
  expect(randomizeSky(start,"time",()=>0)).toEqual({...start,timeOfDay:.75});
  for (const targetWeather of WEATHER_STATES) {
    const choices=new Set<string>();
    for(let i=0;i<6;i++) {
      const next=randomizeSky({...start,targetWeather},"weather",()=>i/6);
      expect(next.timeOfDay).toBe(start.timeOfDay);
      expect(next.weather).not.toBe(targetWeather);
      expect(next.weather).toBe(next.targetWeather);
      expect(next.blend).toBe(1);
      expect(next.untilChange).toBeGreaterThanOrEqual(180);
      choices.add(next.weather);
    }
    expect(choices.size).toBe(6);
  }
});
