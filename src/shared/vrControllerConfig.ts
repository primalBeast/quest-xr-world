export type VrHand = "left" | "right";

export type VrButtonInput =
  | "trigger"
  | "squeeze"
  | "thumbstick_press"
  | "a_button"
  | "b_button"
  | "x_button"
  | "y_button";

export type VrInput = VrButtonInput | "thumbstick";

export type VrAction =
  | "teleport"
  | "move"
  | "snap_turn"
  | "smooth_turn"
  | "interact_select"
  | "destroy_impulse"
  | "toggle_menu"
  | "fly_up"
  | "fly_down"
  | "reset_ground"
  | "none";

export interface VrHandBindings {
  trigger: VrAction;
  squeeze: VrAction;
  thumbstick_press: VrAction;
  a_button: VrAction;
  b_button: VrAction;
  x_button: VrAction;
  y_button: VrAction;
  thumbstick: VrAction;
}

export interface VrControllerSettings {
  moveSpeed: number;
  turnSpeed: number;
  snapTurnDegrees: number;
  teleportMaxDistance: number;
  invertMoveY: boolean;
  invertTurnX: boolean;
}

export interface VrControllerConfig {
  left: VrHandBindings;
  right: VrHandBindings;
  settings: VrControllerSettings;
  updatedAt: number;
}

export const VR_HANDS: VrHand[] = ["left", "right"];
export const VR_BUTTON_INPUTS: VrButtonInput[] = [
  "trigger",
  "squeeze",
  "thumbstick_press",
  "a_button",
  "b_button",
  "x_button",
  "y_button",
];
export const VR_INPUTS: VrInput[] = [...VR_BUTTON_INPUTS, "thumbstick"];
export const VR_ACTIONS: VrAction[] = [
  "teleport",
  "move",
  "snap_turn",
  "smooth_turn",
  "interact_select",
  "destroy_impulse",
  "toggle_menu",
  "fly_up",
  "fly_down",
  "reset_ground",
  "none",
];
export const VR_STICK_ACTIONS: VrAction[] = ["move", "snap_turn", "smooth_turn", "none"];
export const VR_BUTTON_ACTIONS: VrAction[] = [
  "teleport",
  "interact_select",
  "destroy_impulse",
  "toggle_menu",
  "fly_up",
  "fly_down",
  "reset_ground",
  "none",
];

export const VR_INPUT_INDEX: Record<VrButtonInput, number> = {
  trigger: 0,
  squeeze: 1,
  thumbstick_press: 3,
  a_button: 4,
  b_button: 5,
  x_button: 4,
  y_button: 5,
};

export const VR_ACTION_DESCRIPTIONS: Record<VrAction, string> = {
  teleport: "Hold to aim a parabolic arc, then release to travel to the landing ring.",
  move: "Thumbstick locomotion along the headset facing.",
  snap_turn: "Thumbstick snap turn by snapTurnDegrees.",
  smooth_turn: "Thumbstick smooth turn at turnSpeed.",
  interact_select: "Raycast interact, grab, or push the aimed object.",
  destroy_impulse: "Apply a destructive physics impulse to the aimed object.",
  toggle_menu: "Show or hide the left-controller floating menu.",
  fly_up: "Raise the player while held.",
  fly_down: "Lower the player while held.",
  reset_ground: "Drop the player back onto the terrain underfoot.",
  none: "Leave this input unbound.",
};

export const VR_INPUT_DESCRIPTIONS: Record<VrInput, string> = {
  trigger: "Index trigger, gamepad.buttons[0].",
  squeeze: "Grip squeeze, gamepad.buttons[1].",
  thumbstick_press: "Thumbstick click, gamepad.buttons[3].",
  a_button: "Right controller A button, gamepad.buttons[4].",
  b_button: "Right controller B button, gamepad.buttons[5].",
  x_button: "Left controller X button, gamepad.buttons[4].",
  y_button: "Left controller Y button, gamepad.buttons[5].",
  thumbstick: "2D thumbstick axes.",
};

export const VR_SETTING_DESCRIPTIONS: Record<keyof VrControllerSettings, string> = {
  moveSpeed: "Locomotion speed in meters per second.",
  turnSpeed: "Smooth-turn speed in radians per second.",
  snapTurnDegrees: "Snap-turn angle in degrees.",
  teleportMaxDistance: "Maximum teleport arc range in meters.",
  invertMoveY: "Invert thumbstick forward/back for move.",
  invertTurnX: "Invert thumbstick left/right for turning.",
};

const DEFAULT_LEFT: VrHandBindings = {
  trigger: "interact_select",
  squeeze: "interact_select",
  thumbstick_press: "none",
  a_button: "none",
  b_button: "none",
  x_button: "reset_ground",
  y_button: "toggle_menu",
  thumbstick: "move",
};

const DEFAULT_RIGHT: VrHandBindings = {
  trigger: "interact_select",
  squeeze: "interact_select",
  thumbstick_press: "none",
  a_button: "teleport",
  b_button: "destroy_impulse",
  x_button: "none",
  y_button: "none",
  thumbstick: "snap_turn",
};

export const DEFAULT_VR_SETTINGS: VrControllerSettings = {
  moveSpeed: 4.2,
  turnSpeed: 1.8,
  snapTurnDegrees: 30,
  teleportMaxDistance: 52,
  invertMoveY: false,
  invertTurnX: false,
};

export function defaultVrControllerConfig(updatedAt = 0): VrControllerConfig {
  return {
    left: { ...DEFAULT_LEFT },
    right: { ...DEFAULT_RIGHT },
    settings: { ...DEFAULT_VR_SETTINGS },
    updatedAt,
  };
}

export function isVrHand(value: unknown): value is VrHand {
  return value === "left" || value === "right";
}

export function isVrInput(value: unknown): value is VrInput {
  return typeof value === "string" && (VR_INPUTS as string[]).includes(value);
}

export function isVrAction(value: unknown): value is VrAction {
  return typeof value === "string" && (VR_ACTIONS as string[]).includes(value);
}

export function inputAllowedOnHand(hand: VrHand, input: VrInput): boolean {
  if (input === "a_button" || input === "b_button") return hand === "right";
  if (input === "x_button" || input === "y_button") return hand === "left";
  return true;
}

export function actionAllowedOnInput(input: VrInput, action: VrAction): boolean {
  if (input === "thumbstick") return VR_STICK_ACTIONS.includes(action);
  return VR_BUTTON_ACTIONS.includes(action);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function asFinite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function normalizeAction(input: VrInput, value: unknown, fallback: VrAction): VrAction {
  return isVrAction(value) && actionAllowedOnInput(input, value) ? value : fallback;
}

function normalizeHand(hand: VrHand, raw: unknown, fallback: VrHandBindings): VrHandBindings {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    trigger: normalizeAction("trigger", source.trigger, fallback.trigger),
    squeeze: normalizeAction("squeeze", source.squeeze, fallback.squeeze),
    thumbstick_press: normalizeAction("thumbstick_press", source.thumbstick_press, fallback.thumbstick_press),
    a_button: hand === "right" ? normalizeAction("a_button", source.a_button, fallback.a_button) : "none",
    b_button: hand === "right" ? normalizeAction("b_button", source.b_button, fallback.b_button) : "none",
    x_button: hand === "left" ? normalizeAction("x_button", source.x_button, fallback.x_button) : "none",
    y_button: hand === "left" ? normalizeAction("y_button", source.y_button, fallback.y_button) : "none",
    thumbstick: normalizeAction("thumbstick", source.thumbstick, fallback.thumbstick),
  };
}

export function normalizeVrControllerConfig(raw: unknown, updatedAt = Date.now()): VrControllerConfig {
  const defaults = defaultVrControllerConfig(updatedAt);
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const settingsRaw = source.settings && typeof source.settings === "object" ? (source.settings as Record<string, unknown>) : {};
  return {
    left: normalizeHand("left", source.left, defaults.left),
    right: normalizeHand("right", source.right, defaults.right),
    settings: {
      moveSpeed: clamp(asFinite(settingsRaw.moveSpeed, defaults.settings.moveSpeed), 0.5, 12),
      turnSpeed: clamp(asFinite(settingsRaw.turnSpeed, defaults.settings.turnSpeed), 0.2, 4),
      snapTurnDegrees: clamp(asFinite(settingsRaw.snapTurnDegrees, defaults.settings.snapTurnDegrees), 10, 90),
      teleportMaxDistance: clamp(asFinite(settingsRaw.teleportMaxDistance, defaults.settings.teleportMaxDistance), 8, 60),
      invertMoveY: settingsRaw.invertMoveY === true,
      invertTurnX: settingsRaw.invertTurnX === true,
    },
    updatedAt: asFinite(source.updatedAt, updatedAt),
  };
}

export function bindVrControllerInput(
  config: VrControllerConfig,
  hand: unknown,
  input: unknown,
  action: unknown,
): VrControllerConfig {
  if (!isVrHand(hand)) throw new Error("hand must be left or right");
  if (!isVrInput(input)) throw new Error("unknown controller input");
  if (!isVrAction(action)) throw new Error("unknown VR action");
  if (!inputAllowedOnHand(hand, input)) throw new Error(`${input} is not available on the ${hand} controller`);
  if (!actionAllowedOnInput(input, action)) throw new Error(`${action} cannot be bound to ${input}`);
  const next = normalizeVrControllerConfig(config, Date.now());
  next[hand][input] = action;
  next.updatedAt = Date.now();
  return next;
}

export function updateVrControllerConfig(
  config: VrControllerConfig,
  patch: Record<string, unknown>,
): VrControllerConfig {
  const next = normalizeVrControllerConfig(config, Date.now());
  if (patch.left) next.left = normalizeHand("left", { ...next.left, ...(patch.left as object) }, next.left);
  if (patch.right) next.right = normalizeHand("right", { ...next.right, ...(patch.right as object) }, next.right);
  if (patch.settings && typeof patch.settings === "object") {
    next.settings = normalizeVrControllerConfig({ ...next, settings: { ...next.settings, ...(patch.settings as object) } }).settings;
  }
  if (Array.isArray(patch.bindings)) {
    for (const entry of patch.bindings) {
      const item = entry as Record<string, unknown>;
      const bound = bindVrControllerInput(next, item.hand, item.input, item.action);
      next.left = bound.left;
      next.right = bound.right;
    }
  }
  next.updatedAt = Date.now();
  return next;
}

export function listVrControllerActions() {
  return {
    hands: VR_HANDS,
    inputs: VR_INPUTS.map((id) => ({ id, description: VR_INPUT_DESCRIPTIONS[id] })),
    actions: VR_ACTIONS.map((id) => ({ id, description: VR_ACTION_DESCRIPTIONS[id] })),
    stickActions: VR_STICK_ACTIONS,
    buttonActions: VR_BUTTON_ACTIONS,
    settings: (Object.keys(VR_SETTING_DESCRIPTIONS) as Array<keyof VrControllerSettings>).map((id) => ({
      id,
      description: VR_SETTING_DESCRIPTIONS[id],
    })),
    defaults: defaultVrControllerConfig(),
  };
}

export function vrBindingSummary(config: VrControllerConfig): string[] {
  return [
    `L stick ${config.left.thumbstick} · R stick ${config.right.thumbstick}`,
    `R A ${config.right.a_button} · R trigger ${config.right.trigger}`,
    `L Y ${config.left.y_button} · L X ${config.left.x_button}`,
    `R B ${config.right.b_button} · range ${Math.round(config.settings.teleportMaxDistance)}m`,
  ];
}

export const TELEPORT_ARC_POINTS = 64;

export function teleportLaunchSpeed(pitchY: number, maxDistance: number): number {
  const tilt = Math.min(1, Math.max(0, (pitchY + 0.35) / 1.05));
  const minSpeed = 7;
  const maxSpeed = Math.max(16, maxDistance * 0.62);
  return minSpeed + (maxSpeed - minSpeed) * tilt;
}

export function traceTeleportArc(
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxDistance: number,
  groundY: (x: number, z: number) => number,
  out: Float32Array,
): { count: number; hit: boolean; x: number; y: number; z: number } {
  const length = Math.hypot(dirX, dirY, dirZ) || 1;
  const nx = dirX / length;
  const ny = dirY / length;
  const nz = dirZ / length;
  const speed = teleportLaunchSpeed(ny, maxDistance);
  let vx = nx * speed;
  let vy = ny * speed;
  let vz = nz * speed;
  let x = originX;
  let y = originY;
  let z = originZ;
  const dt = 0.045;
  const gravity = 11.5;
  let count = 0;
  const write = (px: number, py: number, pz: number) => {
    if (count >= TELEPORT_ARC_POINTS) return;
    out[count * 3] = px;
    out[count * 3 + 1] = py;
    out[count * 3 + 2] = pz;
    count += 1;
  };
  write(x, y, z);
  for (let step = 0; step < TELEPORT_ARC_POINTS - 1; step += 1) {
    vy -= gravity * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    const traveled = Math.hypot(x - originX, z - originZ);
    if (traveled > maxDistance) {
      const scale = maxDistance / traveled;
      x = originX + (x - originX) * scale;
      z = originZ + (z - originZ) * scale;
    }
    const ground = groundY(x, z);
    if (y <= ground || traveled >= maxDistance) {
      write(x, ground, z);
      return { count, hit: true, x, y: ground, z };
    }
    write(x, y, z);
  }
  const ground = groundY(x, z);
  write(x, ground, z);
  return { count, hit: true, x, y: ground, z };
}
