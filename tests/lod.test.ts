import { describe, expect, it } from "vitest";
import { CHARACTER_LOD, FOLIAGE_LOD, lodChoice, lodLevel, stableRangeLod } from "../src/shared/lod.ts";

describe("LOD bands", () => {
  it("keeps full character detail inside 8 m and crossfades before the next band", () => {
    expect(lodLevel(4, CHARACTER_LOD)).toBe(0);
    expect(lodLevel(12, CHARACTER_LOD)).toBe(1);
    const fade = lodChoice(7, CHARACTER_LOD);
    expect(fade.level).toBe(0);
    expect(fade.next).toBe(1);
    expect(fade.mix).toBeGreaterThan(0);
    expect(fade.mix).toBeLessThan(1);
  });

  it("holds the previous foliage level through the hysteresis band", () => {
    expect(lodLevel(30, FOLIAGE_LOD, 0)).toBe(0);
    expect(lodLevel(32, FOLIAGE_LOD, 0)).toBe(1);
    expect(lodLevel(26, FOLIAGE_LOD, 1)).toBe(1);
  });

  it("keeps a landmark on its previous range until the hysteresis margin", () => {
    const ranges = [190, 680, 4200];
    expect(stableRangeLod(196, ranges, 0, 12)).toBe(0);
    expect(stableRangeLod(210, ranges, 0, 12)).toBe(1);
  });

  it("hides a character past the far band", () => {
    expect(lodLevel(140, CHARACTER_LOD)).toBe(-1);
    expect(lodChoice(140, CHARACTER_LOD).level).toBe(-1);
  });
});
