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

import { Lightning } from "../src/client/lightning.ts";
it("strikes from active clouds, fades, and cancels immediately when rain ends",()=>{
  const sky=new Lightning(()=>.5);
  const clouds=[{x:130,y:96,z:-60}];
  for (const weather of ["rainstorm","light_rain"] as const) {
    expect(sky.update(weather,.01,clouds,1)).toBe(0);
    expect(sky.update(weather,17,clouds,1)).toBeGreaterThan(0);
    expect(sky.bolt.visible).toBe(true);
    expect(sky.bolt.position.toArray()).toEqual([130,96,-60]);
    const geometry=sky.bolt.geometry;
    expect(geometry.drawRange.count).toBeGreaterThan(48*12);
    expect(geometry.drawRange.count).toBeLessThanOrEqual(geometry.attributes.position.count);
    expect(sky.update(weather,.5,clouds,1)).toBe(0);
    expect(sky.update(weather,20,clouds,1)>0).toBe(weather==="rainstorm");
    expect(sky.update("clear",.01,clouds,1)).toBe(0);
    expect(sky.bolt.visible).toBe(false);
    expect(sky.update("snow_flurry",120,clouds,1)).toBe(0);
  }
});
