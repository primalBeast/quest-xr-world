import { expect, it } from "vitest";
import {
  ALIEN_RADIUS,
  collectObstacles,
  ensureAlienBody,
  overlapsObstacle,
  stepAlien,
  type Obstacle,
} from "../src/shared/alienAvoidance.ts";

it("steers a running alien around an obstacle before contact", () => {
  const body = ensureAlienBody("steer-alien", 0, 0, 0, 0, 0);
  const obstacles: Obstacle[] = [{ id: "rock", x: 0, z: 2.1, radius: 0.8 }];
  let closest = Infinity;
  for (let i = 0; i < 40; i++) {
    stepAlien(body, 0.05, 0, 3.15, obstacles);
    closest = Math.min(closest, Math.hypot(body.x - 0, body.z - 2.1));
    expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(false);
  }
  expect(Math.abs(body.x)).toBeGreaterThan(0.35);
  expect(closest).toBeGreaterThan(0.8 + ALIEN_RADIUS - 0.02);
  expect(body.z).toBeGreaterThan(1.2);
});

it("bounces a colliding alien off an obstacle and keeps it outside", () => {
  const body = ensureAlienBody("bounce-alien", 0, 0, 0, 0, 0);
  body.x = 0;
  body.z = 0.7;
  body.heading = 0;
  const obstacles: Obstacle[] = [{ id: "crate", x: 0, z: 1.15, radius: 0.55 }];
  expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(true);
  stepAlien(body, 0.05, 0, 3.15, obstacles);
  expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(false);
  expect(body.z).toBeLessThan(1.15 - 0.55 - ALIEN_RADIUS + 0.05);
  const away = Math.cos(body.heading);
  expect(away).toBeLessThan(0);
  const zAfter = body.z;
  for (let i = 0; i < 6; i++) stepAlien(body, 0.05, 0, 3.15, obstacles);
  expect(overlapsObstacle(body.x, body.z, obstacles, body.id)).toBe(false);
  expect(body.z).toBeLessThan(zAfter + 0.35);
});

it("treats buildings, trees and other aliens as solid footprints", () => {
  const obstacles = collectObstacles([
    { id: "xmas-cottage-0", templateId: "cabin", name: "Village Cottage", position: { x: -2, z: 152 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
    { id: "pine", templateId: "pine-tree", name: "Pine", position: { x: 4, z: 4 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
    { id: "gone", templateId: "crate", name: "Crate", position: { x: 1, z: 1 }, scale: { x: 1, y: 1, z: 1 }, props: { destroyed: true } },
    { id: "tuft", templateId: "tuft", name: "Tuft", position: { x: 2, z: 2 }, scale: { x: 1, y: 1, z: 1 }, props: {} },
  ], [{ id: "other-alien", x: 8, z: 8, radius: 0.4 }]);
  expect(obstacles.map((item) => item.id)).toEqual(["xmas-cottage-0", "pine", "other-alien"]);
  expect(obstacles[0].radius).toBeGreaterThan(1.8);
  expect(obstacles[1].radius).toBeGreaterThan(0.7);
});
