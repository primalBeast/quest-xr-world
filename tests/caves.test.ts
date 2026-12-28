import { expect, it } from "vitest";
import { addCarve, caveMesh, caveSample, tunnelOpenings } from "../src/shared/caves.ts";
import { groundCrushability, impactDent } from "../src/shared/groundCrush.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import type { Tunnel } from "../src/shared/schema.ts";

it("dents the ground for a heavy fast boulder and ignores a light drop", () => {
  const rules = defaultBiomeRules();
  const soft = groundCrushability(0, 40, rules, new Map());
  const hard = 0.12;
  expect(soft).toBeGreaterThan(hard);
  expect(impactDent(800, 8, 0.7, soft)).toBeTruthy();
  expect(impactDent(800, 8, 0.7, soft)!.depth).toBeGreaterThan(impactDent(800, 8, 0.7, hard)?.depth ?? 0);
  expect(impactDent(14, 2, 0.4, soft)).toBeNull();
});

it("builds a cave with triangles, a floor under the roof, and an open entrance", () => {
  const tunnels: Tunnel[] = [];
  addCarve(tunnels, { x: 0, y: 8, z: 0 }, { x: 1, y: 0, z: 0 }, 1.4, 1);
  const mesh = caveMesh(tunnels[0]);
  expect(mesh.indices.length).toBeGreaterThan(30);
  expect(mesh.positions.length).toBeGreaterThan(30);
  const inside = caveSample(tunnels, tunnels[0].ax + 0.4, tunnels[0].az, 7.4, 12);
  expect(inside).toBeTruthy();
  expect(inside!.floor).toBeLessThan(inside!.roof);
  expect(inside!.roof).toBeLessThan(12);
  const roofWalker = caveSample(tunnels, tunnels[0].ax + 0.4, tunnels[0].az, 12, 12);
  expect(roofWalker).toBeNull();
  const openings = tunnelOpenings(tunnels[0], () => 8);
  expect(openings.startOpen).toBe(true);
});

it("opens both ends when the carve passes through the hill", () => {
  const tunnels: Tunnel[] = [];
  for (let i = 0; i < 8; i++) addCarve(tunnels, { x: i * 1.6, y: 6, z: 0 }, { x: 1, y: 0, z: 0 }, 1.5, 1);
  const tunnel = tunnels[0];
  expect(tunnel.bx - tunnel.ax).toBeGreaterThan(8);
  const mid = caveSample(tunnels, (tunnel.ax + tunnel.bx) / 2, 0, 5.4, 14);
  expect(mid?.floor).toBeLessThan(6);
  const openings = tunnelOpenings(tunnel, (x) => (x < tunnel.ax + 0.2 || x > tunnel.bx - 0.2 ? 6 : 14));
  expect(openings.startOpen && openings.endOpen).toBe(true);
  const floorStart = caveSample(tunnels, tunnel.ax, 0, 5.5, 6);
  const floorEnd = caveSample(tunnels, tunnel.bx, 0, 5.5, 6);
  expect(floorStart && floorEnd).toBeTruthy();
});
