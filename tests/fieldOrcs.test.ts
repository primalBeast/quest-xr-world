import { readFile } from "node:fs/promises";
import { beforeAll, expect, it } from "vitest";
import { createMemoryStore } from "../src/server/store.ts";
import { openWorld } from "../src/server/world.ts";
import { installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { seedFieldOrcs } from "../src/shared/middleEarthSeed.ts";
import { FIELD_ORC_COUNTS, FIELD_ORCS, isFieldOrcWalkable } from "../src/shared/fieldOrcs.ts";
import { DOOM_CAMP } from "../src/shared/mordor.ts";
import { MORDOR_ORCS, ORC_TEMPLATE_ID } from "../src/shared/mordorOrcs.ts";
import type { WorldState } from "../src/shared/schema.ts";
import { teleportDestinations, teleportSortKey } from "../src/shared/teleport.ts";

let state: WorldState;
let height: (x: number, z: number) => number;

beforeAll(async () => {
  const data = await loadIsland((name) => readFile("public/worlds/middle-earth/" + name));
  installIsland(data);
  height = (x, z) => data.grid.elevation(x, z);
  const world = openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  state = world.getState();
});

it("posts orcs only at existing hostile places and keeps the camp on Teleport", () => {
  expect(FIELD_ORC_COUNTS).toEqual({
    Isengard: 4,
    "Helm's Deep": 4,
    "Fangorn edge": 3,
    "Cirith Ungol": 4,
    "Minas Morgul": 3,
    Osgiliath: 4,
    "Black Gate": 4,
    "Barad-dûr": 3,
    Pelennor: 4,
  });
  const posted = state.objects.filter((object) => object.id.startsWith("field-orc-"));
  expect(posted).toHaveLength(FIELD_ORCS.length);
  for (const [index, profile] of FIELD_ORCS.entries()) {
    const object = posted.find((item) => item.id === "field-orc-" + index);
    expect(object?.templateId).toBe(ORC_TEMPLATE_ID);
    expect(object?.props.orcIndex).toBe(MORDOR_ORCS.length + index);
    expect(object?.position.x).toBeCloseTo(profile.camp.x);
    expect(object?.position.z).toBeCloseTo(profile.camp.z);
    expect(isFieldOrcWalkable(profile, profile.camp.x, profile.camp.z, height), profile.name).toBe(true);
  }
  const names = teleportDestinations(state).map((place) => place.name);
  expect(names).toContain("Orc Camp");
  expect(names).toEqual([...names].sort((a, b) => teleportSortKey(a).localeCompare(teleportSortKey(b)) || a.localeCompare(b)));
  const camp = teleportDestinations(state).find((place) => place.name === "Orc Camp");
  expect(camp?.x).toBeCloseTo(DOOM_CAMP.x);
  expect(camp?.z).toBeCloseTo(DOOM_CAMP.z);
  const forbidden = [
    { x: -6249, z: -2241 },
    { x: -1069, z: -2511 },
    { x: -5102, z: -2323 },
    { x: -300, z: 850 },
    { x: -3970, z: -2482 },
  ];
  for (const spot of forbidden) {
    expect(posted.some((object) => Math.hypot(object.position.x - spot.x, object.position.z - spot.z) < 180)).toBe(false);
  }
});

it("adds missing posted orcs once and leaves a moved orc where it stands", () => {
  const saved = structuredClone(state);
  const kept = saved.objects.find((object) => object.id === "field-orc-0")!;
  kept.position.x += 1.5;
  saved.objects = saved.objects.filter((object) => object.id !== "field-orc-1" && object.id !== "field-orc-2");
  saved.landmarks = saved.landmarks.filter((mark) => mark.id !== "orc-camp");
  saved.portalAway = ["field-orc-2"];
  expect(seedFieldOrcs(saved)).toBe(true);
  expect(saved.objects.find((object) => object.id === "field-orc-0")?.position.x).toBeCloseTo(kept.position.x);
  expect(saved.objects.some((object) => object.id === "field-orc-1")).toBe(true);
  expect(saved.objects.some((object) => object.id === "field-orc-2")).toBe(false);
  expect(saved.landmarks.some((mark) => mark.id === "orc-camp" && mark.name === "Orc Camp")).toBe(true);
  expect(seedFieldOrcs(saved)).toBe(false);
});
