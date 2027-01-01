export const XR_DEADZONE = 0.15;
export const SNAP_TURN = Math.PI / 6;

export interface Stick {
  x: number;
  y: number;
}

export function applyDeadzone(value: number, deadzone = XR_DEADZONE): number {
  return Math.abs(value) < deadzone ? 0 : value;
}

export function stickAxes(axes: ArrayLike<number> | undefined): Stick {
  if (!axes || axes.length === 0) return { x: 0, y: 0 };
  const x = axes.length > 2 ? axes[2] : axes[0];
  const y = axes.length > 3 ? axes[3] : axes[1];
  return { x: applyDeadzone(x ?? 0), y: applyDeadzone(y ?? 0) };
}

export function snapTurn(axisX: number, armed: boolean, degrees = 30): { yawDelta: number; armed: boolean } {
  const step = (Math.abs(degrees) * Math.PI) / 180;
  if (Math.abs(axisX) > 0.7 && armed) return { yawDelta: axisX > 0 ? -step : step, armed: false };
  if (Math.abs(axisX) < 0.3) return { yawDelta: 0, armed: true };
  return { yawDelta: 0, armed };
}

export function groundedRigY(terrainHeight: number, jumpOffset: number, localFloor: boolean, cameraLocalY = 0): number {
  const eye = localFloor ? 0 : 1.6;
  const desktopLift = cameraLocalY > 3 ? cameraLocalY : 0;
  return terrainHeight + eye + Math.max(0, jumpOffset) - desktopLift;
}

export function stickMove(
  stickX: number,
  stickY: number,
  forwardX: number,
  forwardZ: number,
): { x: number; z: number } {
  const length = Math.hypot(forwardX, forwardZ) || 1;
  const fx = forwardX / length;
  const fz = forwardZ / length;
  const rx = -fz;
  const rz = fx;
  const moveForward = -stickY;
  const moveRight = stickX;
  return {
    x: fx * moveForward + rx * moveRight,
    z: fz * moveForward + rz * moveRight,
  };
}

export function teleportRigXZ(
  targetX: number,
  targetZ: number,
  headLocalX: number,
  headLocalZ: number,
  rigYaw: number,
): { x: number; z: number } {
  const cos = Math.cos(rigYaw);
  const sin = Math.sin(rigYaw);
  const worldHeadX = headLocalX * cos + headLocalZ * sin;
  const worldHeadZ = -headLocalX * sin + headLocalZ * cos;
  return { x: targetX - worldHeadX, z: targetZ - worldHeadZ };
}

export function buttonPressed(buttons: ArrayLike<{ pressed?: boolean } | undefined> | undefined, index: number): boolean {
  return Boolean(buttons?.[index]?.pressed);
}

export type QuestAction = "jump" | "blast" | "spawn" | "island" | null;

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

function rotateByQuat(vx: number, vy: number, vz: number, q: Quat): { x: number; y: number; z: number } {
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  return {
    x: vx + q.w * tx + (q.y * tz - q.z * ty),
    y: vy + q.w * ty + (q.z * tx - q.x * tz),
    z: vz + q.w * tz + (q.x * ty - q.y * tx),
  };
}

export function headsetWorldForward(camera: Quat, rig: Quat): { x: number; z: number } {
  const local = rotateByQuat(0, 0, -1, camera);
  const world = rotateByQuat(local.x, local.y, local.z, rig);
  const length = Math.hypot(world.x, world.z) || 1;
  return { x: world.x / length, z: world.z / length };
}

export function headsetWorldLook(camera: Quat, rig: Quat): { x: number; y: number; z: number } {
  const local = rotateByQuat(0, 0, -1, camera);
  const world = rotateByQuat(local.x, local.y, local.z, rig);
  const length = Math.hypot(world.x, world.y, world.z) || 1;
  return { x: world.x / length, y: world.y / length, z: world.z / length };
}

export function menuFaceAngles(dx: number, dy: number, dz: number): { yaw: number; pitch: number } {
  const horiz = Math.hypot(dx, dz) || 1e-4;
  return { yaw: Math.atan2(dx, dz), pitch: -Math.atan2(dy, horiz) };
}

export function faceButtonAction(hand: "left" | "right", buttons: ArrayLike<{ pressed?: boolean } | undefined> | undefined): QuestAction {
  if (hand === "right" && buttonPressed(buttons, 4)) return "jump";
  if (hand === "right" && buttonPressed(buttons, 5)) return "blast";
  if (hand === "left" && buttonPressed(buttons, 4)) return "spawn";
  if (hand === "left" && buttonPressed(buttons, 5)) return "island";
  return null;
}
