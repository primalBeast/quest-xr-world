export const LONDON_ONTARIO = { lat: 42.9849, lon: -81.2453, timeZone: "America/Toronto" };

export interface SkyBody {
  altitude: number;
  azimuth: number;
}

export interface CelestialFrame {
  sun: SkyBody;
  moon: SkyBody & { illumination: number; phase: number; waxing: boolean };
}

const DEG = Math.PI / 180;

function wrap360(value: number): number {
  return ((value % 360) + 360) % 360;
}

function sinD(value: number): number {
  return Math.sin(value * DEG);
}

function cosD(value: number): number {
  return Math.cos(value * DEG);
}

export function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

function torontoOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LONDON_ONTARIO.timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const wall = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
  return Math.round((wall - date.getTime()) / 60000);
}

export function instantForLocalHour(playDate: Date, hour: number): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LONDON_ONTARIO.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(playDate);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const wrapped = ((hour % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const minutes = Math.floor((wrapped - h) * 60);
  const seconds = Math.floor((((wrapped - h) * 60) - minutes) * 60);
  const wall = Date.UTC(read("year"), read("month") - 1, read("day"), h, minutes, seconds);
  let instant = new Date(wall - torontoOffsetMinutes(new Date(wall)) * 60000);
  instant = new Date(wall - torontoOffsetMinutes(instant) * 60000);
  return instant;
}

function equatorial(lambda: number, beta: number, epsilon: number): { ra: number; dec: number } {
  const ra = Math.atan2(sinD(lambda) * cosD(epsilon) - Math.tan(beta * DEG) * sinD(epsilon), cosD(lambda));
  const dec = Math.asin(Math.sin(beta * DEG) * cosD(epsilon) + Math.cos(beta * DEG) * sinD(epsilon) * sinD(lambda));
  return { ra, dec };
}

function horizontal(ra: number, dec: number, lat: number, lon: number, jd: number): SkyBody {
  const days = jd - 2451545.0;
  const gmst = ((18.697374558 + 24.06570982441908 * days) % 24 + 24) % 24;
  const lst = (gmst * 15 + lon) * DEG;
  const ha = lst - ra;
  const latR = lat * DEG;
  const alt = Math.asin(Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.sin(dec) * Math.cos(latR) - Math.cos(ha) * Math.cos(dec) * Math.sin(latR));
  return { altitude: alt / DEG, azimuth: wrap360(az / DEG) };
}

function solarLambda(jd: number): { lambda: number; epsilon: number } {
  const n = jd - 2451545.0;
  const mean = wrap360(280.46 + 0.9856474 * n);
  const anomaly = wrap360(357.528 + 0.9856003 * n);
  const lambda = wrap360(mean + 1.915 * sinD(anomaly) + 0.02 * sinD(anomaly * 2));
  return { lambda, epsilon: 23.439 - 0.0000004 * n };
}

function lunarEcliptic(jd: number): { lambda: number; beta: number; elongation: number } {
  const d = jd - 2451545.0;
  const sun = solarLambda(jd).lambda;
  const L = wrap360(218.3164477 + 13.17639648 * d);
  const M = wrap360(134.9633964 + 13.06499295 * d);
  const Mm = wrap360(357.5291092 + 0.98560028 * d);
  const F = wrap360(93.272095 + 13.22935027 * d);
  const D = wrap360(297.8501921 + 12.19074912 * d);
  const lambda = wrap360(
    L
      + 6.289 * sinD(M)
      + 1.274 * sinD(2 * D - M)
      + 0.658 * sinD(2 * D)
      + 0.214 * sinD(2 * M)
      - 0.186 * sinD(Mm)
      - 0.114 * sinD(2 * F),
  );
  const beta = 5.128 * sinD(F) + 0.281 * sinD(M + F) + 0.278 * sinD(M - F) + 0.173 * sinD(2 * D - F);
  return { lambda, beta, elongation: wrap360(lambda - sun) };
}

export function celestialAt(date: Date, lat = LONDON_ONTARIO.lat, lon = LONDON_ONTARIO.lon): CelestialFrame {
  const jd = julianDay(date);
  const sunEcl = solarLambda(jd);
  const sunEq = equatorial(sunEcl.lambda, 0, sunEcl.epsilon);
  const sun = horizontal(sunEq.ra, sunEq.dec, lat, lon, jd);
  const moonEcl = lunarEcliptic(jd);
  const moonEq = equatorial(moonEcl.lambda, moonEcl.beta, sunEcl.epsilon);
  const moon = horizontal(moonEq.ra, moonEq.dec, lat, lon, jd);
  const illumination = (1 - Math.cos(moonEcl.elongation * DEG)) / 2;
  return {
    sun,
    moon: {
      ...moon,
      illumination,
      phase: moonEcl.elongation / 360,
      waxing: moonEcl.elongation < 180,
    },
  };
}

export function celestialForHour(playDate: Date, hour: number): CelestialFrame {
  return celestialAt(instantForLocalHour(playDate, hour));
}

export function bodyDirection(altitude: number, azimuth: number): { x: number; y: number; z: number } {
  const alt = altitude * DEG;
  const az = azimuth * DEG;
  const horiz = Math.cos(alt);
  return {
    x: horiz * Math.sin(az),
    y: Math.sin(alt),
    z: -horiz * Math.cos(az),
  };
}

export function shadowDirection(altitude: number, azimuth: number): { x: number; z: number } {
  const toward = bodyDirection(altitude, azimuth);
  const length = Math.hypot(toward.x, toward.z) || 1;
  return { x: -toward.x / length, z: -toward.z / length };
}

function fade(low:number,high:number,value:number){
  const t=Math.max(0,Math.min(1,(value-low)/(high-low)));
  return t*t*(3-2*t);
}

export function sceneLuminance(sunAltitude:number,moonAltitude:number,moonIllumination:number,cover:number){
  // Scattered skylight persists through twilight. The environment map is a
  // daytime capture, so fade its indirect contribution alongside the sky.
  const day=fade(-10,12,sunAltitude);
  const lunar=Math.max(0,sinD(moonAltitude))*moonIllumination*(1-.75*cover);
  const moon=fade(0,7,-sunAltitude)*lunar;
  const ambient=.055+day*(.405+.075*cover)+moon*.085;
  const environment=.012+day*(.168-.055*cover)+moon*.016;
  const exposure=.64+day*.36+moon*.045;
  // Diffuse overcast light softens contrast while the direct key recedes.
  const solar=fade(0,6,sunAltitude)*(.52+1.96*Math.max(0,sinD(sunAltitude)));
  const sunlight=solar*(1-.82*cover);
  const moonlight=(.22-.10*fade(1,6,sunAltitude))*lunar*fade(0,6,moonAltitude);
  return {day,moon,ambient,environment,exposure,sunlight,moonlight,directional:sunlight+moonlight};
}
