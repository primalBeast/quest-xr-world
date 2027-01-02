export const WATCH_POLL_MS = 40;
export const WATCH_SMOOTH = 14;

export type WatchPose = {
  clientId: string;
  name: string;
  device: string;
  worldId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fx: number;
  fy: number;
  fz: number;
  mode: string;
  updatedAt: number;
};

export function watchTarget(search: string): string | null {
  const value = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("watch");
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed || "1";
}

export function lookFromForward(fx: number, fy: number, fz: number): { yaw: number; pitch: number } {
  const horiz = Math.hypot(fx, fz) || 1e-4;
  return {
    yaw: Math.atan2(-fx, -fz),
    pitch: Math.asin(Math.max(-1, Math.min(1, fy))),
  };
}

export function smoothWatchPose(current: WatchPose, target: WatchPose, dt: number): WatchPose {
  const alpha = 1 - Math.exp(-WATCH_SMOOTH * Math.max(0, dt));
  const mix = (from: number, to: number) => from + (to - from) * alpha;
  let yawDelta = target.yaw - current.yaw;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  return {
    ...target,
    x: mix(current.x, target.x),
    y: mix(current.y, target.y),
    z: mix(current.z, target.z),
    yaw: current.yaw + yawDelta * alpha,
    pitch: mix(current.pitch, target.pitch),
    fx: mix(current.fx, target.fx),
    fy: mix(current.fy, target.fy),
    fz: mix(current.fz, target.fz),
  };
}
