import { describe, expect, it } from "vitest";
import {
  ATMOSPHERE_INTERVAL_MS,
  XR_FOVEATION,
  XR_FRAMEBUFFER_SCALE,
  XR_SHADOW_MAP_SIZE,
  bodyAsleep,
  due,
  quantizeHour,
  shouldCastShadow,
  withinRayRange,
  xrQuality,
} from "../src/shared/xrPerf.ts";
import { atmosphereSnapshot, createAtmosphere } from "../src/shared/atmosphere.ts";

describe("quest xr performance helpers", () => {
  it("uses foveation, a reduced framebuffer, and a 1024 shadow map in VR", () => {
    const vr = xrQuality(true);
    expect(vr.foveation).toBe(XR_FOVEATION);
    expect(vr.framebufferScale).toBe(XR_FRAMEBUFFER_SCALE);
    expect(vr.shadowMapSize).toBe(XR_SHADOW_MAP_SIZE);
    expect(vr.shadowSpan).toBeLessThan(xrQuality(false).shadowSpan);
    expect(vr.softShadows).toBe(false);
    expect(xrQuality(false).shadowMapSize).toBe(2048);
  });

  it("keeps tiny decor, particles, clouds, and VR foliage out of the shadow pass", () => {
    expect(shouldCastShadow("structure", true)).toBe(true);
    expect(shouldCastShadow("foliage", false)).toBe(true);
    expect(shouldCastShadow("foliage", true)).toBe(false);
    expect(shouldCastShadow("decor", true)).toBe(false);
    expect(shouldCastShadow("particle", false)).toBe(false);
    expect(shouldCastShadow("cloud", false)).toBe(false);
    expect(shouldCastShadow("debris", true)).toBe(false);
  });

  it("throttles slow updates and sleeps settled debris", () => {
    expect(due(1000, 900, ATMOSPHERE_INTERVAL_MS)).toBe(false);
    expect(due(1200, 900, ATMOSPHERE_INTERVAL_MS)).toBe(true);
    expect(bodyAsleep(0.02, 0.5)).toBe(true);
    expect(bodyAsleep(1.4, 0.5)).toBe(false);
    expect(withinRayRange(8)).toBe(true);
    expect(withinRayRange(40)).toBe(false);
  });

  it("reuses a quantized atmosphere snapshot instead of recomputing every tiny time step", () => {
    const state = createAtmosphere(() => 0.2);
    const first = atmosphereSnapshot(state, new Date("2026-12-21T18:00:00Z"));
    const nudged = atmosphereSnapshot({ ...state, timeOfDay: state.timeOfDay + 0.0004 }, new Date("2026-12-21T18:00:00Z"));
    expect(quantizeHour(state.timeOfDay)).toBe(quantizeHour(state.timeOfDay + 0.0004));
    expect(nudged.sunAltitude).toBe(first.sunAltitude);
    expect(nudged.clock).toBe(first.clock);
  });
});
