import { describe, expect, it } from "vitest";
import { lookFromForward, smoothWatchPose, watchTarget, type WatchPose } from "../src/shared/watch.ts";
import { headsetWorldLook } from "../src/shared/xrControls.ts";

const pose = (partial: Partial<WatchPose> = {}): WatchPose => ({
  clientId: "quest",
  name: "Quest 3",
  device: "Quest 3",
  worldId: "middle-earth",
  x: 0,
  y: 1.6,
  z: 0,
  yaw: 0,
  pitch: 0,
  fx: 0,
  fy: 0,
  fz: -1,
  mode: "vr",
  updatedAt: 1,
  ...partial,
});

describe("spectator watch", () => {
  it("reads the watch query and treats a bare flag as the picker", () => {
    expect(watchTarget("")).toBeNull();
    expect(watchTarget("?watch=1")).toBe("1");
    expect(watchTarget("?watch=quest-session")).toBe("quest-session");
  });

  it("turns a headset forward into the same yaw the camera uses", () => {
    const look = lookFromForward(0, 0, -1);
    expect(look.yaw).toBeCloseTo(0);
    expect(look.pitch).toBeCloseTo(0);
    expect(lookFromForward(0, 1, 0).pitch).toBeCloseTo(Math.PI / 2);
  });

  it("smooths toward the latest VR pose without jumping", () => {
    const next = smoothWatchPose(pose(), pose({ x: 10, z: -4, pitch: 0.4 }), 1 / 25);
    expect(next.x).toBeGreaterThan(0);
    expect(next.x).toBeLessThan(10);
    expect(next.pitch).toBeGreaterThan(0);
    expect(next.pitch).toBeLessThan(0.4);
  });

  it("keeps a full headset look direction", () => {
    const look = headsetWorldLook({ x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0, w: 1 });
    expect(look.z).toBeCloseTo(-1);
    expect(look.y).toBeCloseTo(0);
  });
});
