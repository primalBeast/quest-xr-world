import { describe, expect, it } from "vitest";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import {
  faceButtonAction,
  groundedRigY,
  snapTurn,
  stickAxes,
} from "../src/shared/xrControls.ts";

describe("xr rig grounding", () => {
  it("places the rig on terrain height at any x,z and never leaves it at y = 0", () => {
    const rules = defaultBiomeRules();
    const deltas = new Map();
    for (const [x, z] of [[0, 62], [6, 68], [6, 146], [6, 158]] as const) {
      const height = sampleHeight(x, z, rules, deltas);
      expect(height).toBeGreaterThan(rules.waterLevel);
      const rigY = groundedRigY(height, 0, true);
      expect(rigY).toBeCloseTo(height, 5);
      expect(rigY).toBeGreaterThan(1);
    }
    const start = sampleHeight(6, 68, rules, deltas);
    const moved = sampleHeight(6, 80, rules, deltas);
    expect(groundedRigY(moved, 0, true)).toBeCloseTo(moved, 5);
    expect(groundedRigY(start, 0, true)).not.toBe(0);
    expect(groundedRigY(start, 0, false)).toBeCloseTo(start + 1.6, 5);
    expect(groundedRigY(start, 0.8, true)).toBeCloseTo(start + 0.8, 5);
  });
});

describe("quest controller mapping", () => {
  it("reads thumbsticks with deadzone, snap turn, and face buttons", () => {
    expect(stickAxes([0.05, -0.04, 0.08, 0.02])).toEqual({ x: 0, y: 0 });
    expect(stickAxes([0, 0, 0.8, -0.6])).toEqual({ x: 0.8, y: -0.6 });
    expect(stickAxes([0.7, -0.5])).toEqual({ x: 0.7, y: -0.5 });
    const turned = snapTurn(0.9, true);
    expect(turned.yawDelta).toBeCloseTo(-Math.PI / 6, 5);
    expect(turned.armed).toBe(false);
    expect(snapTurn(0.9, false).yawDelta).toBe(0);
    expect(snapTurn(0.1, false).armed).toBe(true);
    const buttons = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }, { pressed: true }, { pressed: false }];
    expect(faceButtonAction("right", buttons)).toBe("jump");
    expect(faceButtonAction("left", buttons)).toBe("ignite");
    const alt = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }, { pressed: true }];
    expect(faceButtonAction("right", alt)).toBe("blast");
    expect(faceButtonAction("left", alt)).toBe("island");
  });
});
