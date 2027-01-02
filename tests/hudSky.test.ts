import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createAtmosphere, formatClock, randomizeSky, weatherLabel } from "../src/shared/atmosphere.ts";

it("labels the HUD time and weather controls for a random change", () => {
  const html = readFileSync("index.html", "utf8");
  expect(html).toContain('id="random-time"');
  expect(html).toContain('aria-label="Click for random time"');
  expect(html).toContain('id="random-weather"');
  expect(html).toContain('aria-label="Click for random weather"');
  expect(html).toContain('id="btn-hud"');
});

it("changes time and weather when the HUD controls are clicked", () => {
  const source = readFileSync("src/client/main.ts", "utf8");
  expect(source).toContain('$("random-time").onclick=()=>changeSky("time")');
  expect(source).toContain('$("random-weather").onclick=()=>changeSky("weather")');
  let atmosphere: ReturnType<typeof createAtmosphere> = { ...createAtmosphere(), timeOfDay: 10.5, weather: "clear", targetWeather: "clear", blend: 1 };
  const beforeTime = atmosphere.timeOfDay;
  atmosphere = randomizeSky(atmosphere, "time", () => 0);
  expect(atmosphere.timeOfDay).not.toBe(beforeTime);
  expect(formatClock(atmosphere.timeOfDay)).not.toBe(formatClock(beforeTime));
  const beforeWeather = atmosphere.weather;
  atmosphere = randomizeSky(atmosphere, "weather", () => 0);
  expect(atmosphere.weather).not.toBe(beforeWeather);
  expect(weatherLabel(atmosphere.weather)).not.toBe(weatherLabel(beforeWeather));
  expect(atmosphere.timeOfDay).not.toBe(beforeTime);
});
