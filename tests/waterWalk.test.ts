import { BodyMotion } from "../src/client/bodyMotion.ts";
import { expect, it } from "vitest";
import { catalog } from "../src/shared/catalog.ts";
import {
  WADE_DEPTH,
  dockDeckTop,
  equilibriumY,
  seabedHeight,
  stepWalker,
  stepWaterBody,
  supportHeight,
} from "../src/shared/waterPhysics.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import type { WorldObject } from "../src/shared/schema.ts";

function dock(): WorldObject {
  return {
    id: "dock",
    templateId: "dock",
    name: "Shore Dock",
    position: { x: 0, y: 1.35, z: 84 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: {},
    createdAt: "",
    updatedAt: "",
  };
}

function body(templateId: string, name: string, y: number): WorldObject {
  return {
    id: name,
    templateId,
    name,
    position: { x: 2, y, z: 90 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: {},
    createdAt: "",
    updatedAt: "",
  };
}

it("puts feet on the dock deck and drops them under gravity off the edge", () => {
  const pier = dock();
  const deck = dockDeckTop(pier);
  const water = 1.15;
  const onDeck = supportHeight(0, 84, deck, 0.4, water, [pier]);
  expect(onDeck).toBeCloseTo(deck);
  const alien = supportHeight(0.2, 84.2, deck, 0.3, water, [pier]);
  expect(alien).toBeCloseTo(deck);
  const off = supportHeight(4, 84, deck, 0.2, water, [pier]);
  expect(off).toBeLessThan(deck - 0.4);
  let y = deck;
  let vy = 0;
  for (let i = 0; i < 8; i++) {
    const next = stepWalker(y, vy, off, 0.05, water);
    y = next.y;
    vy = next.vy;
  }
  expect(y).toBeLessThan(deck - 0.15);
  expect(y).toBeGreaterThan(off - 0.01);
  for (let i = 0; i < 40; i++) {
    const next = stepWalker(y, vy, off, 0.05, water);
    y = next.y;
    vy = next.vy;
  }
  expect(y).toBeCloseTo(off, 2);
});

it("drops wading feet to a floor at least 3 feet under the water", () => {
  const water = 1.15;
  const floor = seabedHeight(0.9, water);
  expect(water - floor).toBeGreaterThanOrEqual(WADE_DEPTH - 1e-6);
  expect(floor).toBeCloseTo(water - WADE_DEPTH);
  expect(seabedHeight(-1.4, water)).toBeCloseTo(-1.4);
  const support = supportHeight(6, 96, water, 0.8, water, []);
  expect(support).toBeLessThan(water - 0.9);
  expect(support).not.toBe(water);
});

it("sinks a boulder and floats a boat partly under the surface", () => {
  const water = 1.15;
  const floor = water - WADE_DEPTH;
  const rock = body("granite-rock", "Shore Rock", water + 1.2);
  for (let i = 0; i < 80; i++) rock.position.y = stepWaterBody(rock, water, floor, 0.05, i * 0.05).y;
  expect(rock.position.y).toBeCloseTo(floor, 1);
  expect(rock.position.y).toBeLessThan(water - 0.4);
  const boat = body("rowboat", "Cove Rowboat", water + 0.4);
  for (let i = 0; i < 90; i++) boat.position.y = stepWaterBody(boat, water, floor, 0.05, i * 0.05).y;
  const rest = equilibriumY(boat, water, floor);
  expect(boat.position.y).toBeGreaterThan(floor + 0.15);
  expect(boat.position.y).toBeLessThan(water);
  expect(boat.position.y + 0.55).toBeGreaterThan(water);
  expect(Math.abs(boat.position.y - rest)).toBeLessThan(0.12);
});

it("keeps the dock and boat as separate starter and catalog objects", () => {
  expect(catalog.some((item) => item.id === "dock")).toBe(true);
  expect(catalog.some((item) => item.id === "rowboat")).toBe(true);
  const db = openSqlite(":memory:");
  const world = openWorld(db);
  const objects = world.getState().objects;
  const pier = objects.find((object) => object.templateId === "dock");
  const boat = objects.find((object) => object.templateId === "rowboat");
  expect(pier).toBeTruthy();
  expect(boat).toBeTruthy();
  expect(boat?.id).not.toBe(pier?.id);
  expect(objects.some((object) => object.name === "Cove Rowboat" && object.templateId === "crate")).toBe(false);
  db.close();
});

it("splits a saved combined dock and crate boat into a dock and a floating boat", () => {
  const db = openSqlite(":memory:");
  const world = openWorld(db);
  const pier = [...world.objects.values()].find((object) => object.templateId === "dock")!;
  for (const object of [...world.objects.values()]) {
    if (object.templateId === "rowboat") world.objects.delete(object.id);
  }
  const crate = world.addObject({ templateId: "crate", name: "Cove Rowboat", position: { x: 4, y: 1.3, z: 92 } });
  expect(crate.templateId).toBe("crate");
  world.separateShoreCraft();
  const boat = [...world.objects.values()].find((object) => object.name === "Cove Rowboat");
  expect(boat?.templateId).toBe("rowboat");
  expect([...world.objects.values()].some((object) => object.id === pier.id && object.templateId === "dock")).toBe(true);
  db.close();
});

it("wakes a dry body entering range and finishes a high fall beyond the boundary", () => {
  const motion = new BodyMotion();
  const crate = body("crate", "Thrown crate", 8);
  const player = { x: 0, z: 0 };
  expect(motion.active(crate, player)).toBe(false);
  crate.position.z = 70;
  expect(motion.active(crate, player)).toBe(true);
  expect(motion.step(crate, 8, 0, [], .02, 0)).toBe(8);
  crate.position.y = motion.step(crate, 1, 0, [], .02, 0);
  expect(crate.position.y).toBeLessThan(8);
  player.z = -5;
  expect(motion.active(crate, player)).toBe(true);
  for (let i = 0; i < 100; i++) crate.position.y = motion.step(crate, 1, 0, [], .02, i*.02);
  expect(crate.position.y).toBe(1);
  expect(motion.active(crate, player)).toBe(false);
});

it("rechecks water after a dry landing, a distant throw and a terrain edit", () => {
  const motion = new BodyMotion();
  const crate = body("crate", "Wooden crate", 3);
  expect(motion.step(crate, 3, 1, [], .02, 0)).toBe(3);
  crate.position.z = 120;
  crate.position.y = -3;
  motion.wake(crate.id);
  expect(motion.active(crate, { x: 0, z: 0 })).toBe(true);
  for (let i = 0; i < 200; i++) crate.position.y = motion.step(crate, -3, 1, [], .02, i*.02);
  expect(crate.position.y).toBeGreaterThan(0);
  expect(crate.position.y).toBeLessThan(1);
  const walker = body("village-grey", "Grey alien", 1);
  expect(motion.step(walker, 1, 1, [], .02, 0)).toBe(1);
  walker.position.x += 1;
  for (let i = 0; i < 200; i++) walker.position.y = motion.step(walker, -1, 1, [], .02, i*.02);
  expect(walker.position.y).toBeCloseTo(-1);
});

it("preserves a rotated pivot offset and closes even small gaps after a dock disappears", () => {
  const motion = new BodyMotion();
  const pier = dock();
  const prop = body("crate", "Box", dockDeckTop(pier) + .52);
  prop.position.z = pier.position.z;
  prop.position.x = pier.position.x;
  prop.position.y = motion.step(prop, 1, 0, [pier], .02, 0, -.5);
  expect(prop.position.y).toBeCloseTo(dockDeckTop(pier) + .5);
  pier.props.destroyed = true;
  for (let i = 0; i < 60; i++) prop.position.y = motion.step(prop, 1, 0, [pier], .02, i*.02, -.5);
  expect(prop.position.y).toBeCloseTo(1.5);
});
