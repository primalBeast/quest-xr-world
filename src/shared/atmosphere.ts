import { celestialForHour, sceneLuminance, type CelestialFrame } from "./ephemeris.ts";
import { quantizeHour } from "./xrPerf.ts";

export const DAY_SECONDS = 2880;
export const HOURS_PER_SECOND = 24 / DAY_SECONDS;

export const WEATHER_STATES = [
  "clear",
  "partly_cloudy",
  "overcast",
  "misty_fog",
  "light_rain",
  "rainstorm",
  "snow_flurry",
] as const;

export type WeatherState = (typeof WEATHER_STATES)[number];

export interface AtmosphereState {
  timeOfDay: number;
  weather: WeatherState;
  targetWeather: WeatherState;
  blend: number;
  blendSeconds: number;
  untilChange: number;
  epoch: number;
}

const ADJACENT: Record<WeatherState, WeatherState[]> = {
  clear: ["partly_cloudy", "misty_fog"],
  partly_cloudy: ["clear", "overcast", "light_rain"],
  overcast: ["partly_cloudy", "light_rain", "misty_fog", "snow_flurry"],
  misty_fog: ["clear", "overcast", "light_rain"],
  light_rain: ["partly_cloudy", "overcast", "rainstorm", "misty_fog"],
  rainstorm: ["light_rain", "overcast"],
  snow_flurry: ["overcast", "misty_fog", "partly_cloudy"],
};

const WEIGHTS: Array<[WeatherState, number]> = [
  ["clear", 0.22],
  ["partly_cloudy", 0.24],
  ["overcast", 0.14],
  ["misty_fog", 0.1],
  ["light_rain", 0.12],
  ["rainstorm", 0.08],
  ["snow_flurry", 0.1],
];

export function wrapHour(hour: number): number {
  const wrapped = hour % 24;
  return wrapped < 0 ? wrapped + 24 : wrapped;
}

export function advanceTime(timeOfDay: number, dt: number): number {
  return wrapHour(timeOfDay + dt * HOURS_PER_SECOND);
}

export function skyFrame(timeOfDay: number, date = new Date()): CelestialFrame {
  return celestialForHour(date, wrapHour(timeOfDay));
}

export function sunElevation(timeOfDay: number, date = new Date()): number {
  return skyFrame(timeOfDay, date).sun.altitude;
}

export function moonElevation(timeOfDay: number, date = new Date()): number {
  return skyFrame(timeOfDay, date).moon.altitude;
}

export function starVisibility(timeOfDay: number, cloudCover: number, date = new Date()): number {
  const sunAlt = sunElevation(timeOfDay, date);
  const night = 1 - Math.max(0, Math.min(1, (sunAlt + 6) / 10));
  return night * (1 - cloudCover * 0.82);
}

export function cloudCoverFor(weather: WeatherState): number {
  switch (weather) {
    case "clear":
      return 0.12;
    case "partly_cloudy":
      return 0.38;
    case "overcast":
      return 0.82;
    case "misty_fog":
      return 0.55;
    case "light_rain":
      return 0.7;
    case "rainstorm":
      return 0.94;
    case "snow_flurry":
      return 0.66;
  }
}

export function normalizeWeather(value: unknown): WeatherState {
  if (value === "fog") return "misty_fog";
  if (value === "rain") return "light_rain";
  if (value === "snow") return "snow_flurry";
  if (typeof value === "string" && (WEATHER_STATES as readonly string[]).includes(value)) return value as WeatherState;
  return "clear";
}

export function pickWeather(random = Math.random): WeatherState {
  let roll = random();
  for (const [weather, weight] of WEIGHTS) {
    roll -= weight;
    if (roll <= 0) return weather;
  }
  return "partly_cloudy";
}

export function createAtmosphere(random = Math.random): AtmosphereState {
  const weather = pickWeather(random);
  return {
    timeOfDay: random() * 24,
    weather,
    targetWeather: weather,
    blend: 1,
    blendSeconds: 60,
    untilChange: 180 + random() * 180,
    epoch: 0,
  };
}

export function blendedCover(state: AtmosphereState): number {
  const from = cloudCoverFor(state.weather);
  const to = cloudCoverFor(state.targetWeather);
  return from + (to - from) * state.blend;
}

export function stepAtmosphere(state: AtmosphereState, dt: number, random = Math.random, out?:AtmosphereState): AtmosphereState {
  const next = out===state ? state : {...state};
  next.timeOfDay=advanceTime(state.timeOfDay,dt);
  if (next.blend < 1) {
    next.blend = Math.min(1, next.blend + dt / Math.max(45, next.blendSeconds));
    if (next.blend >= 1) next.weather = next.targetWeather;
    return next;
  }
  next.untilChange -= dt;
  if (next.untilChange > 0) return next;
  const options = ADJACENT[next.weather];
  next.targetWeather = options[Math.floor(random() * options.length)] ?? "partly_cloudy";
  next.blend = 0;
  next.blendSeconds = 45 + random() * 30;
  next.untilChange = 180 + random() * 180;
  return next;
}

export function formatClock(timeOfDay: number): string {
  const hour = wrapHour(timeOfDay);
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function weatherLabel(weather: WeatherState): string {
  return weather.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

let snapshotCache: { key: string; value: ReturnType<typeof buildAtmosphereSnapshot> } | null = null;

function buildAtmosphereSnapshot(state: AtmosphereState, date: Date) {
  const cover = blendedCover(state);
  const frame = skyFrame(quantizeHour(state.timeOfDay), date);
  const light = sceneLuminance(frame.sun.altitude, frame.moon.altitude, frame.moon.illumination, cover);
  return {
    timeOfDay: state.timeOfDay,
    clock: formatClock(state.timeOfDay),
    weather: state.blend < 1 ? state.targetWeather : state.weather,
    blendingFrom: state.weather,
    blend: state.blend,
    sunElevation: frame.sun.altitude,
    sunAltitude: frame.sun.altitude,
    sunAzimuth: frame.sun.azimuth,
    moonElevation: frame.moon.altitude,
    moonAltitude: frame.moon.altitude,
    moonAzimuth: frame.moon.azimuth,
    moonIllumination: frame.moon.illumination,
    moonPhase: frame.moon.phase,
    moonWaxing: frame.moon.waxing,
    starVisibility: starVisibility(quantizeHour(state.timeOfDay), cover, date),
    cloudCover: cover,
    daylight: light.day,
    environment: light.environment,
    ambient: light.ambient,
    exposure: light.exposure,
    sunlight: light.sunlight,
    moonlight: light.moonlight,
    directional: light.directional,
    daySeconds: DAY_SECONDS,
    observer: "London, Ontario",
  };
}

export function atmosphereSnapshot(state: AtmosphereState, date = new Date()) {
  const key = [
    quantizeHour(state.timeOfDay),
    formatClock(state.timeOfDay),
    state.weather,
    state.targetWeather,
    state.blend.toFixed(3),
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  ].join(":");
  if (snapshotCache?.key === key) return snapshotCache.value;
  const value = buildAtmosphereSnapshot(state, date);
  snapshotCache = { key, value };
  return value;
}

// Manual choices are local like the live clock. Leave the other control alone.
export function randomizeSky(state:AtmosphereState, field:"time"|"weather", random=Math.random):AtmosphereState {
  if (field==="time") {
    // Exclude the hour on either side of now so a click always visibly moves the sun.
    return {...state,timeOfDay:wrapHour(state.timeOfDay+1+random()*22)};
  }
  const displayed=state.blend<1 ? state.targetWeather : state.weather;
  const choices=WEATHER_STATES.filter(w=>w!==displayed);
  const weather=choices[Math.floor(random()*choices.length)];
  return {...state,weather,targetWeather:weather,blend:1,untilChange:180+random()*180};
}
