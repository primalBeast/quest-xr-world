import { describe, expect, it } from "vitest";
import { stableWorldStep } from "../src/shared/xrPose.ts";
import { blockedByBody, blockedByObstacle, clearWalk } from "../src/shared/shireAvoid.ts";
import { SHIRE_X, SHIRE_Z, deckHeight, bridge } from "../src/shared/shire.ts";

describe("XR pose and Shire avoidance", () => {
  it("rejects non-finite and huge VR steps and keeps the last pose", () => {
    const previous = { x: -6249, y: 20, z: -2241 };
    expect(stableWorldStep(previous, { x: Number.NaN, y: 20, z: -2241 }).rejected).toBe(true);
    expect(stableWorldStep(previous, { x: -6100, y: 20, z: -2241 })).toMatchObject({ x: -6249, rejected: true });
    expect(stableWorldStep(previous, { x: -6248.4, y: 21.2, z: -2240.6 })).toMatchObject({ rejected: false, x: -6248.4 });
  });

  it("keeps wander segments out of benches, walls and other bodies", () => {
    const bench = { id: "shire-bench", x: SHIRE_X + 4, z: SHIRE_Z - 10, radius: 0.7 };
    expect(blockedByObstacle(4, -10, [bench])).toBe(true);
    expect(clearWalk(0, -10, 8, -10, [bench])).toBe(false);
    expect(clearWalk(0, -10, 8, -10, [bench], "shire-bench")).toBe(true);
    expect(blockedByBody(0, 0, [{ x: 0.3, z: 0 }])).toBe(true);
    expect(blockedByBody(0, 0, [{ x: 1.4, z: 0 }])).toBe(false);
  });

  it("seats the bridge deck on the banks just above the water", () => {
    expect(bridge.y + deckHeight(8)).toBeCloseTo(15.4, 5);
    expect(bridge.y + deckHeight(0)).toBeGreaterThan(15.4);
    expect(bridge.y + deckHeight(0)).toBeLessThan(15.7);
  });
});
