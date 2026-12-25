import { expect, it } from "vitest";
import { slotLabel, slotSave } from "../src/client/saves.ts";
import { home, onRoute, resumeHome } from "../src/shared/runner.ts";
import { playArrival } from "../src/client/arrivals.ts";

it("labels used save slots with the saved date and time", () => {
  const savedAt = "2026-12-25T17:59:00.000Z";
  const saves = [{ id: "snap-1", name: "Slot 1", createdAt: savedAt }];
  expect(slotSave(saves, "Slot 1")?.createdAt).toBe(savedAt);
  expect(slotLabel("Slot 1", slotSave(saves, "Slot 1"))).toMatch(/^Slot 1 · /);
  expect(slotLabel("Slot 1", slotSave(saves, "Slot 1"))).toContain(new Date(savedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }));
  expect(slotLabel("Slot 2", slotSave(saves, "Slot 2"))).toBe("Slot 2 · Empty");
});

it("returns the grey alien to the patrol anchor after a Gravity Gun release", () => {
  const dropped = resumeHome(4.2);
  expect(dropped).toEqual({ x: home.x, y: 4.2, z: home.z });
  expect(onRoute(dropped)).toBe(true);
  expect(onRoute({ x: 21, y: 4, z: 38 })).toBe(false);
});

it("skips the transporter cylinder when a Gravity Gun put-down promotes an object already in the scene", () => {
  expect(playArrival(true, false, false)).toBe(true);
  expect(playArrival(true, false, true)).toBe(false);
  expect(playArrival(true, true, false)).toBe(false);
  expect(playArrival(false, false, false)).toBe(false);
});
