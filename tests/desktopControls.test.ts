import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { cirithTemplate, cirithUngolArrivals } from "../src/shared/cirithUngol.ts";
import {
  applyDesktopTurn,
  desktopKeyAxes,
  dragLook,
  selectionCapturesDrag,
} from "../src/shared/desktopControls.ts";
import { openWorld } from "../src/server/world.ts";
import { createMemoryStore } from "../src/server/store.ts";

const read = (name: string) => readFile("public/worlds/middle-earth/" + name);
const keys = (...codes: string[]) => ({ has: (code: string) => codes.includes(code) });

it("turns desktop yaw with the left and right arrows and leaves position alone", () => {
  const start = { x: 12, z: -4, yaw: 0.4 };
  const left = desktopKeyAxes(keys("ArrowLeft"), false);
  const right = desktopKeyAxes(keys("ArrowRight"), false);
  expect(left).toEqual({ forward: 0, strafe: 0, turn: 1 });
  expect(right).toEqual({ forward: 0, strafe: 0, turn: -1 });
  const turned = applyDesktopTurn(start.yaw, left.turn, 0.25);
  expect(turned).toBeGreaterThan(start.yaw);
  expect(applyDesktopTurn(start.yaw, right.turn, 0.25)).toBeLessThan(start.yaw);
  expect(start.x).toBe(12);
  expect(start.z).toBe(-4);

  const up = desktopKeyAxes(keys("ArrowUp"), false);
  const down = desktopKeyAxes(keys("ArrowDown"), false);
  expect(up.forward).toBe(1);
  expect(down.forward).toBe(-1);
  expect(up.turn).toBe(0);
  expect(desktopKeyAxes(keys("KeyA"), false).strafe).toBe(-1);
  expect(desktopKeyAxes(keys("KeyD"), false).strafe).toBe(1);
  expect(desktopKeyAxes(keys("ArrowLeft"), true).strafe).toBe(-1);
  expect(desktopKeyAxes(keys("ArrowLeft"), true).turn).toBe(0);
});

it("lets drag-look change yaw and pitch inside Shelob's Lair", async () => {
  installIsland(await loadIsland(read));
  const world = openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  const lair = cirithUngolArrivals.find((arrival) => arrival.id === "shelobs-lair");
  expect(lair).toBeTruthy();
  const tunnel = world.objects.get("cirith-tunnel");
  const template = world.templates.get(cirithTemplate);
  expect(tunnel).toBeTruthy();
  expect(template?.movable).toBe(false);

  const captured = selectionCapturesDrag({
    mode: "building",
    tool: "select",
    selectedId: tunnel!.id,
    movable: template!.movable,
    buttons: 1,
    altKey: false,
  });
  expect(captured).toBe(false);

  const player = { x: lair!.at.x, y: lair!.at.y, z: lair!.at.z, yaw: 0.2, pitch: -0.05 };
  const looked = dragLook(player, 160, -48);
  expect(looked.yaw).not.toBe(player.yaw);
  expect(looked.pitch).not.toBe(player.pitch);
  expect(player.x).toBe(lair!.at.x);
  expect(player.z).toBe(lair!.at.z);
  expect(tunnel!.position.x).toBe(3640);
  expect(tunnel!.position.y).toBe(685);
});
