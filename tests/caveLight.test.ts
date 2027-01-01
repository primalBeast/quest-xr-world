import { expect, it } from "vitest";
import { CAVE_AMBIENT, CAVE_BLEND, blendCaveLight, caveDarkness } from "../src/shared/caveLight.ts";
import { tunnelSection } from "../src/shared/cirithUngol.ts";

function inside(x: number) {
  const section = tunnelSection(x);
  return caveDarkness(x, section.y + 1.6, section.z);
}

it("keeps the cave mouth on the outdoor light and the deep cave fixed and dark", () => {
  expect(inside(3520)).toBe(0);
  expect(inside(3760)).toBe(0);
  expect(inside(3520 + CAVE_BLEND / 2)).toBeGreaterThan(0.2);
  expect(inside(3520 + CAVE_BLEND / 2)).toBeLessThan(0.8);
  expect(inside(3620)).toBe(1);
  expect(caveDarkness(3620, 900, 3470)).toBe(0);
  expect(caveDarkness(3400, 525, 3460)).toBe(0);
});

it("fades sun and sky light to a fixed cave ambient that ignores the time of day", () => {
  const noon = blendCaveLight(2.4, 0, inside(3620));
  const night = blendCaveLight(0.2, 0, inside(3620));
  expect(noon).toBe(0);
  expect(night).toBe(0);
  expect(blendCaveLight(1.8, CAVE_AMBIENT, inside(3620))).toBeCloseTo(CAVE_AMBIENT);
  expect(blendCaveLight(1.8, CAVE_AMBIENT, inside(3520))).toBe(1.8);
  const mid = blendCaveLight(1.8, CAVE_AMBIENT, inside(3520 + 14));
  expect(mid).toBeGreaterThan(CAVE_AMBIENT);
  expect(mid).toBeLessThan(1.8);
});
