import { expect, it } from "vitest";
import { terrainAim, toolHint } from "../src/client/toolHints.ts";

it("names the control for every building tool on desktop and in VR", () => {
  for (const tool of ["select", "place", "raise", "lower", "smooth", "paint", "water", "speak"]) {
    expect(toolHint(tool, "desktop").length).toBeGreaterThan(12);
    expect(toolHint(tool, "vr")).toMatch(/trigger/i);
  }
  expect(toolHint("place", "desktop")).toMatch(/click/i);
  expect(toolHint("raise", "vr")).toMatch(/ground/i);
});

it("aims a building tool at the ground even when the ray hits an object first", () => {
  expect(terrainAim({ x: 1, y: 2, z: 3 }, { x: 9, y: 9, z: 9 })).toEqual({ x: 1, y: 2, z: 3 });
  expect(terrainAim(null, { x: 4, y: 5, z: 6 })).toEqual({ x: 4, y: 5, z: 6 });
});
