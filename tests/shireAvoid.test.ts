import { expect, it } from "vitest";
import { blockedByObstacle, clearWalk } from "../src/shared/shireAvoid.ts";
import { SHIRE_X, SHIRE_Z } from "../src/shared/shire.ts";
import type { Obstacle } from "../src/shared/alienAvoidance.ts";

it("treats a bench as a solid obstacle on a Shire walk", () => {
  const bench: Obstacle = { id: "bench", x: SHIRE_X + 2, z: SHIRE_Z - 4, radius: 0.7 };
  expect(blockedByObstacle(2, -4, [bench])).toBe(true);
  expect(clearWalk(2, -6, 2, -2, [bench])).toBe(false);
  expect(clearWalk(4, -6, 4, -2, [bench])).toBe(true);
  expect(clearWalk(2, -6, 2, -2, [bench], "bench")).toBe(true);
});
