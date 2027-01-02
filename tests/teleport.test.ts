import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { dryTeleport, resolveTeleport, teleportDestinations, teleportSortKey, worldTeleportInput } from "../src/shared/teleport.ts";
import { openWorld } from "../src/server/world.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { callTool, MCP_TOOLS } from "../src/server/mcp.ts";

const read = (name: string) => readFile("public/worlds/middle-earth/" + name);

it("lists a destination for every world and keeps new landmarks", async () => {
  installIsland(await loadIsland(read));
  const starter = openWorld(createMemoryStore());
  const starterPlaces = teleportDestinations(worldTeleportInput(starter));
  expect(starterPlaces.length).toBeGreaterThan(0);

  starter.biomeRules = { ...defaultBiomeRules(), preset: "middle-earth" };
  starter.resetToPreset("middle-earth");
  const before = teleportDestinations(worldTeleportInput(starter));
  expect(before.some((place) => place.name === "The Shire")).toBe(true);
  expect(before.some((place) => place.name === "Bag End")).toBe(true);
  expect(before.some((place) => place.name.startsWith("Bagshot Row"))).toBe(false);
  expect(before.some((place) => place.name === "Hobbiton Stone Bridge")).toBe(true);
  expect(before.some((place) => place.name === "Hobbiton Watermill")).toBe(true);
  expect(before.some((place) => place.name === "The Green Dragon")).toBe(true);
  const names = before.map((place) => teleportSortKey(place.name));
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  const dragon = before.findIndex((place) => place.name === "The Green Dragon");
  expect(dragon).toBeGreaterThan(0);
  expect(teleportSortKey(before[dragon - 1].name).localeCompare("Green Dragon")).toBeLessThanOrEqual(0);
  expect(before.findIndex((place) => place.name === "The Shire")).toBeGreaterThan(dragon);
  expect(before.some((place) => /Rohan/.test(place.name))).toBe(true);
  starter.addLandmark("New Overlook", { x: -6240, y: 24, z: -2200 });
  const after = teleportDestinations(worldTeleportInput(starter));
  expect(after.some((place) => place.name === "New Overlook")).toBe(true);
  expect(after.length).toBe(before.length + 1);
});

it("lands every Middle-earth destination on safe dry ground", async () => {
  installIsland(await loadIsland(read));
  const world = openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  const input = worldTeleportInput(world);
  const places = teleportDestinations(input);
  expect(places.length).toBeGreaterThan(8);
  for (const place of places) {
    const pose = resolveTeleport(place, input);
    expect(dryTeleport(pose, input), place.name).toBe(true);
    expect(pose.y).toBeGreaterThan(world.biomeRules.waterLevel);
  }
  const doom = places.find((place) => /doom|caldera/i.test(place.name));
  expect(doom).toBeTruthy();
  const arrival = resolveTeleport(doom!, input);
  expect(Math.hypot(arrival.x - doom!.x, arrival.z - doom!.z)).toBeGreaterThanOrEqual(70);
});

it("exposes teleport tools and moves to a listed destination", async () => {
  installIsland(await loadIsland(read));
  const world = openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  expect(MCP_TOOLS.map((tool) => tool.name)).toEqual(expect.arrayContaining(["list_teleport_destinations", "teleport_player"]));
  const listed = await callTool(world, "list_teleport_destinations", {}) as { content: Array<{ text: string }> };
  const destinations = JSON.parse(listed.content[0].text).destinations as Array<{ id: string; name: string }>;
  expect(destinations.length).toBeGreaterThan(0);
  let moved: { x: number; z: number; yaw?: number } | undefined;
  const shire = destinations.find((place) => place.name === "The Shire")!;
  const result = await callTool(world, "teleport_player", { destinationId: shire.id }, {
    teleport: (position) => { moved = position; },
  }) as { content: Array<{ text: string }> };
  const body = JSON.parse(result.content[0].text);
  expect(body.teleported).toBe(true);
  expect(moved?.x).toBe(body.position.x);
  expect(moved?.z).toBe(body.position.z);
});
