import { expect, it } from "vitest";
import { roofHeight } from "../src/shared/roofSupport.ts";
import { supportHeight, stepWalker } from "../src/shared/waterPhysics.ts";
import type { WorldObject } from "../src/shared/schema.ts";

function cottage(id: string, x: number, y: number, z: number): WorldObject {
  return {
    id, templateId: "cabin", name: "Village Cottage",
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: { decor: true },
    createdAt: "", updatedAt: "",
  };
}

it("keeps a body released on a cottage roof above the terrain", () => {
  const house = cottage("xmas-cottage-0", -2, 5, 152);
  const roof = roofHeight(house, -2, 152);
  expect(roof).toBeGreaterThan(8);
  const held = supportHeight(-2, 152, roof!, 5, 1.15, [house]);
  expect(held).toBeCloseTo(roof!, 5);
  let y = roof!;
  let vy = 0;
  for (let i = 0; i < 30; i++) {
    const next = stepWalker(y, vy, supportHeight(-2, 152, y, 5, 1.15, [house]), 1 / 60, 1.15);
    y = next.y;
    vy = next.vy;
  }
  expect(y).toBeCloseTo(roof!, 5);
  expect(y).toBeGreaterThan(7.5);
});

it("does not lift a walker on the ground beside the cottage onto the roof", () => {
  const house = cottage("xmas-cottage-0", -2, 5, 152);
  expect(supportHeight(-2, 152, 5, 5, 1.15, [house])).toBe(5);
  expect(supportHeight(2.5, 152, 5, 5, 1.15, [house])).toBe(5);
});

it("supports a cabin roof and a lodge roof", () => {
  const cabin: WorldObject = { ...cottage("hut", 0, 4, 0), props: {} };
  const lodge: WorldObject = { ...cottage("lodge", 10, 4, 0), id: "lodge-home", templateId: "lodge-2", props: {} };
  expect(roofHeight(cabin, 0, 0)).toBeGreaterThan(7);
  expect(supportHeight(0, 0, 7.6, 4, 1.15, [cabin])).toBeGreaterThan(7);
  expect(roofHeight(lodge, 10, 0)).toBeGreaterThan(7);
  expect(supportHeight(10, 0, 4, 4, 1.15, [lodge])).toBe(4);
});
