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

export function snapTurn(axisX: number, armed: boolean): { yawDelta: number; armed: boolean } {
  if (Math.abs(axisX) > 0.7 && armed) return { yawDelta: axisX > 0 ? -SNAP_TURN : SNAP_TURN, armed: false };
  if (Math.abs(axisX) < 0.3) return { yawDelta: 0, armed: true };
  return { yawDelta: 0, armed };
}

export function groundedRigY(terrainHeight: number, jumpOffset: number, localFloor: boolean): number {
  const eye = localFloor ? 0 : 1.6;
  return terrainHeight + eye + Math.max(0, jumpOffset);
}

export function buttonPressed(buttons: ArrayLike<{ pressed?: boolean } | undefined> | undefined, index: number): boolean {
  return Boolean(buttons?.[index]?.pressed);
}

export type QuestAction = "jump" | "blast" | "ignite" | "island" | null;

export function faceButtonAction(hand: "left" | "right", buttons: ArrayLike<{ pressed?: boolean } | undefined> | undefined): QuestAction {
  if (hand === "right" && buttonPressed(buttons, 4)) return "jump";
  if (hand === "right" && buttonPressed(buttons, 5)) return "blast";
  if (hand === "left" && buttonPressed(buttons, 4)) return "ignite";
  if (hand === "left" && buttonPressed(buttons, 5)) return "island";
  return null;
}
