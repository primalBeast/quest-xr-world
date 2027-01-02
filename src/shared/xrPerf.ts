export const XR_FOVEATION = 1;
export const XR_FRAMEBUFFER_SCALE = 0.85;
export const XR_FRAMEBUFFER_MIN = 0.7;
export const XR_SHADOW_MAP_SIZE = 512;
export const DESKTOP_SHADOW_MAP_SIZE = 2048;
export const XR_SHADOW_SPAN = 32;
export const DESKTOP_SHADOW_SPAN = 65;
export const ATMOSPHERE_INTERVAL_MS = 200;
export const HUD_INTERVAL_MS = 400;
export const XR_RAY_RANGE = 14;
export const DEBRIS_SLEEP_SPEED = 0.08;
export const DEBRIS_SLEEP_SECONDS = 0.4;

export type ShadowKind = "terrain" | "structure" | "foliage" | "decor" | "particle" | "cloud" | "debris";

export interface XrQuality {
  presenting: boolean;
  foveation: number;
  framebufferScale: number;
  shadowMapSize: number;
  shadowSpan: number;
  softShadows: boolean;
  pixelRatio: number;
}

export function due(now: number, last: number, intervalMs: number): boolean {
  return now - last >= intervalMs;
}

export function xrFarPlane(worldSizeMeters: number, presenting: boolean): number {
  const full = worldSizeMeters * 1.65;
  return presenting ? Math.min(full, 16000) : full;
}

export function nextFramebufferScale(current: number, frameMs: number): number {
  if (frameMs > 16.5) return Math.max(XR_FRAMEBUFFER_MIN, Math.round((current - 0.05) * 100) / 100);
  if (frameMs < 12.2) return Math.min(XR_FRAMEBUFFER_SCALE, Math.round((current + 0.05) * 100) / 100);
  return current;
}

export function xrQuality(presenting: boolean, desktopPixelRatio = 1.75): XrQuality {
  if (presenting) {
    return {
      presenting: true,
      foveation: XR_FOVEATION,
      framebufferScale: XR_FRAMEBUFFER_SCALE,
      shadowMapSize: XR_SHADOW_MAP_SIZE,
      shadowSpan: XR_SHADOW_SPAN,
      softShadows: false,
      pixelRatio: 1,
    };
  }
  return {
    presenting: false,
    foveation: 0,
    framebufferScale: XR_FRAMEBUFFER_SCALE,
    shadowMapSize: DESKTOP_SHADOW_MAP_SIZE,
    shadowSpan: DESKTOP_SHADOW_SPAN,
    softShadows: true,
    pixelRatio: desktopPixelRatio,
  };
}

export function shouldCastShadow(kind: ShadowKind, presenting: boolean): boolean {
  if (kind === "particle" || kind === "cloud" || kind === "decor" || kind === "debris" || kind === "terrain") return false;
  if (presenting && kind === "foliage") return false;
  return kind === "structure" || kind === "foliage";
}

export function bodyAsleep(speed: number, settledFor: number): boolean {
  return speed < DEBRIS_SLEEP_SPEED && settledFor >= DEBRIS_SLEEP_SECONDS;
}

export function withinRayRange(distance: number, range = XR_RAY_RANGE): boolean {
  return distance <= range;
}

export function quantizeHour(timeOfDay: number, stepsPerHour = 120): number {
  return Math.round(timeOfDay * stepsPerHour) / stepsPerHour;
}

// Single-eye main colour pass, square 90° reference frustum. Headset frame
// time (11.1–13.9 ms) needs separate on-device verification.
export const SHIRE_BUDGET={
  village:{triangles:140000,calls:132},
  landscapeAndVillage:{triangles:280000,calls:241}
};

// Per eye, including transparent back faces and the brightest strike.
export const MORDOR_STORM_BUDGET = { calls: 2, triangles: 312 };
export const MORDOR_ORC_BUDGET = { calls: 30, triangles: 45000 };
// Near skin, nameplate and all eleven effect sprites in one eye.
export const SHIRE_GANDALF_BUDGET = { calls: 13, triangles: 5624 };

// All five intact structures in one eye, including banners and night flames.
// Shared scene lights and glow batches are outside this geometry budget.
export const HELMS_DEEP_BUDGET = {
  near: { triangles: 80000, calls: 24 },
  mid: { triangles: 28000, calls: 23 },
  far: { triangles: 1800, calls: 10 }
};

// All four intact Isengard assemblies, including instanced supports, per eye.
export const ISENGARD_BUDGET = {
  near: { triangles: 90000, calls: 22 },
  mid: { triangles: 25000, calls: 20 },
  far: { triangles: 2500, calls: 8 }
};

// Three intact assemblies per eye, including the lens, lava and supports.
export const BARAD_DUR_BUDGET = {
  near: { triangles: 100000, calls: 16 },
  mid: { triangles: 30000, calls: 15 },
  far: { triangles: 3000, calls: 7 }
};

// Both wings, closed leaves and both cliff-mounted towers, including supports.
export const BLACK_GATE_BUDGET = {
  near: { triangles: 110000, calls: 18 },
  mid: { triangles: 31000, calls: 18 },
  far: { triangles: 3800, calls: 8 }
};

// Three intact assemblies plus the gorge, foliage, water and spray per eye.
export const RIVENDELL_BUDGET = {
  near: { triangles: 110000, calls: 23 },
  mid: { triangles: 31000, calls: 21 },
  far: { triangles: 3800, calls: 10 }
};

// All seven tiers, the prow, court water and intact supports per eye.
export const MINAS_TIRITH_BUDGET = {
  near: { triangles: 110000, calls: 24 },
  mid: { triangles: 31000, calls: 21 },
  far: { triangles: 3800, calls: 10 }
};
