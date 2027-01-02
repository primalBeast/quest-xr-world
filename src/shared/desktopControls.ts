export const LOOK_DRAG = 0.005;
export const ARROW_TURN_RATE = 1.6;
export const PITCH_LIMIT = 1.2;

export type LookPose = { yaw: number; pitch: number };

export function dragLook(pose: LookPose, dx: number, dy: number): LookPose {
  const pitch = pose.pitch - dy * LOOK_DRAG;
  return {
    yaw: pose.yaw - dx * LOOK_DRAG,
    pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch)),
  };
}

export function selectionCapturesDrag(input: {
  mode: string;
  tool: string;
  selectedId: string | null;
  movable: boolean;
  buttons: number;
  altKey: boolean;
}): boolean {
  return input.mode === "building"
    && input.tool === "select"
    && Boolean(input.selectedId)
    && input.movable
    && input.buttons === 1
    && !input.altKey;
}

export function desktopKeyAxes(keys: { has(code: string): boolean }, presenting: boolean) {
  let forward = 0;
  let strafe = 0;
  let turn = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
  if (keys.has("KeyA")) strafe -= 1;
  if (keys.has("KeyD")) strafe += 1;
  if (presenting) {
    if (keys.has("ArrowLeft")) strafe -= 1;
    if (keys.has("ArrowRight")) strafe += 1;
  } else {
    if (keys.has("ArrowLeft")) turn += 1;
    if (keys.has("ArrowRight")) turn -= 1;
  }
  return { forward, strafe, turn };
}

export function applyDesktopTurn(yaw: number, turn: number, dt: number): number {
  return yaw + turn * ARROW_TURN_RATE * dt;
}
