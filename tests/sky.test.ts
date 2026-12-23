import { describe, expect, it } from "vitest";
import { skyPalette } from "../src/client/sky.ts";

describe("sky palette", () => {
  it("keeps a blue daytime zenith and a pale horizon", () => {
    const day = skyPalette(42, "clear", 0.12);
    expect(day.top).toBe("#6ea8d8");
    expect(day.bottom).toBe("#d7e6f2");
    expect(day.horizonStrength).toBeLessThan(0.4);
    expect(day.night).toBe(false);
  });

  it("limits sunset orange to the horizon instead of painting the whole dome", () => {
    const sunset = skyPalette(3, "partly_cloudy", 0.3);
    expect(sunset.top).not.toBe(sunset.horizon);
    expect(sunset.horizon).toBe("#f0a06a");
    expect(sunset.bottom).not.toBe("#c45a32");
    expect(sunset.horizonStrength).toBeGreaterThan(0.5);
  });

  it("keeps night skies dark", () => {
    const night = skyPalette(-20, "clear", 0.1);
    expect(night.night).toBe(true);
    expect(night.top).toBe("#02040a");
    expect(night.horizonStrength).toBeLessThan(0.3);
  });
});
