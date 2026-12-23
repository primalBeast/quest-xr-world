import * as THREE from "three";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";
import { buttonPressed, groundedRigY, menuFaceAngles, snapTurn, stickAxes, stickMove, teleportRigXZ } from "../shared/xrControls.ts";
import { APP_VERSION } from "../shared/version.ts";
import { withinRayRange } from "../shared/xrPerf.ts";
import {
  TELEPORT_ARC_POINTS,
  VR_BUTTON_INPUTS,
  VR_INPUT_INDEX,
  defaultVrControllerConfig,
  traceTeleportArc,
  vrBindingSummary,
  type VrAction,
  type VrButtonInput,
  type VrControllerConfig,
  type VrHand,
} from "../shared/vrControllerConfig.ts";

type Tool = "select" | "place" | "raise" | "lower" | "smooth" | "paint" | "water" | "speak";
type Mode = "building" | "playing";

export interface XrContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  xrRig: THREE.Group;
  terrainGroup: THREE.Group;
  objectGroup: THREE.Group;
  getMode: () => Mode;
  setMode: (mode: Mode) => void;
  getTool: () => Tool;
  setTool: (tool: Tool) => void;
  getPlayer: () => { x: number; y: number; z: number; yaw: number };
  setPlayer: (patch: Partial<{ x: number; y: number; z: number; yaw: number }>) => void;
  getOrigin: () => { x: number; z: number };
  groundY: (x: number, z: number) => number;
  getTurnMode: () => "smooth" | "snap";
  getLoco: () => "smooth" | "teleport" | "fly";
  getBuildMode: () => Mode;
  isBuildingFly: () => boolean;
  comfortVignette: () => boolean;
  setVignette: (on: boolean) => void;
  canWrite: () => boolean;
  templates: () => Array<{ id: string; name: string }>;
  paints: () => string[];
  getTemplateId: () => string;
  setTemplateId: (id: string) => void;
  getPaint: () => string;
  setPaint: (paint: string) => void;
  snapGrid: () => boolean;
  toggleSnap: () => void;
  selectedId: () => string | null;
  setSelectedId: (id: string | null) => void;
  applyTool: (point: THREE.Vector3, held: boolean) => Promise<void>;
  playInteract: (objectId: string) => Promise<void>;
  applyForce: (objectId: string, kind: "punch" | "blast" | "heat" | "throw", force: number, direction: { x: number; y: number; z: number }) => Promise<void>;
  restoreWorld: () => Promise<void>;
  isGrabbable: (objectId: string) => boolean;
  interactRoots: () => THREE.Object3D[];
  raycastGround: (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => { x: number; y: number; z: number; distance: number } | null;
  localFloor: () => boolean;
  moveSelected: (position: { x: number; y: number; z: number }, yaw?: number) => Promise<void>;
  duplicateSelected: () => Promise<void>;
  deleteSelected: () => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  setSpeakPoint: (point: { x: number; y: number; z: number }) => void;
  cycleWorld: () => Promise<void>;
}

interface ControllerState {
  controller: THREE.XRTargetRaySpace;
  grip: THREE.XRGripSpace;
  hand: THREE.XRHandSpace;
  selectEdge: boolean;
  ray: THREE.Line;
  reticle: THREE.Mesh;
  selecting: boolean;
  squeezing: boolean;
  grabId: string | null;
  grabDistance: number;
  lastToolAt: number;
  handedness: "left" | "right" | "none";
  lastPos: THREE.Vector3;
  velocity: THREE.Vector3;
}

const MENU_BUTTONS = [
  "Building",
  "Playing",
  "Select",
  "Place",
  "Raise",
  "Lower",
  "Smooth",
  "Paint",
  "Water",
  "Speak",
  "◀ Template",
  "Template ▶",
  "◀ Paint",
  "Paint ▶",
  "Grid Snap",
  "Duplicate",
  "Delete",
  "Undo",
  "Redo",
  "Exit VR",
  "Worlds",
] as const;

const MENU_BUTTON_ROWS = Math.ceil(MENU_BUTTONS.length / 2);
const MENU_BUTTON_TOP = 18;
const MENU_BUTTON_HEIGHT = 58;
const MENU_BUTTON_GAP = 8;
const MENU_BUTTON_AREA = MENU_BUTTON_TOP + MENU_BUTTON_ROWS * (MENU_BUTTON_HEIGHT + MENU_BUTTON_GAP);

export function createXrSystem(ctx: XrContext) {
  const factory = new XRControllerModelFactory();
  const controllers: ControllerState[] = [];
  const menuCanvas = document.createElement("canvas");
  menuCanvas.width = 1024;
  menuCanvas.height = 980;
  const menuTexture = new THREE.CanvasTexture(menuCanvas);
  menuTexture.colorSpace = THREE.SRGBColorSpace;
  const menu = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.28),
    new THREE.MeshBasicMaterial({ map: menuTexture, transparent: true, side: THREE.DoubleSide }),
  );
  menu.visible = false;
  menu.name = "vr-tool-menu";
  menu.frustumCulled = false;
  menu.rotation.set(0, 0, 0);
  ctx.scene.add(menu);
  const menuCursor = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf0c27a, depthTest: false }),
  );
  menuCursor.visible = false;
  menuCursor.renderOrder = 20;
  ctx.scene.add(menuCursor);
  const scratchMenuLocal = new THREE.Vector3();
  const scratchMenuPoint = new THREE.Vector3();
  const scratchMenuUv = new THREE.Vector2();

  const teleportPositions = new Float32Array(TELEPORT_ARC_POINTS * 3);
  const teleportGeometry = new THREE.BufferGeometry();
  teleportGeometry.setAttribute("position", new THREE.BufferAttribute(teleportPositions, 3));
  const teleportLine = new THREE.Line(
    teleportGeometry,
    new THREE.LineBasicMaterial({ color: 0x8fe0c2 }),
  );
  const teleportRing = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.42, 28),
    new THREE.MeshBasicMaterial({ color: 0xf0c27a, side: THREE.DoubleSide }),
  );
  teleportRing.rotation.x = -Math.PI / 2;
  teleportLine.visible = false;
  teleportRing.visible = false;
  ctx.scene.add(teleportLine, teleportRing);

  let vrConfig = defaultVrControllerConfig();
  let menuOpen = false;
  let snapArmed = true;
  let teleportTarget: THREE.Vector3 | null = null;
  let teleportHeld = false;
  let hoverButton: string | null = null;
  let lastHoverDrawn: string | null = null;
  let lastSummary = "";
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const scratchForward = new THREE.Vector3();
  const scratchFoot = new THREE.Vector3();
  const scratchPos = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchHead = new THREE.Vector3();
  const teleportHit = new THREE.Vector3();
  const rayTargets: THREE.Object3D[] = [];
  const groundHit = { object: null as THREE.Object3D | null, point: new THREE.Vector3(), distance: 0 };
  const highlight = new THREE.BoxHelper(new THREE.Object3D(), 0x8fe0c2);
  highlight.visible = false;
  ctx.scene.add(highlight);
  const heldNow = new Uint8Array(16);
  const heldPrev = new Uint8Array(16);
  const sampleGround = (x: number, z: number) => {
    const origin = ctx.getOrigin();
    return ctx.groundY(x + origin.x, z + origin.z);
  };

  for (let i = 0; i < 2; i++) {
    const controller = ctx.renderer.xr.getController(i);
    const grip = ctx.renderer.xr.getControllerGrip(i);
    const hand = ctx.renderer.xr.getHand(i);
    grip.add(factory.createControllerModel(grip));
    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -6)]),
      new THREE.LineBasicMaterial({ color: i === 0 ? 0x7dffd2 : 0xffe08a, depthTest: false, transparent: true, opacity: 0.85 }),
    );
    ray.renderOrder = 10;
    ray.visible = false;
    controller.add(ray);
    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.12, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
    );
    reticle.rotation.x = -Math.PI / 2;
    reticle.visible = false;
    ctx.scene.add(reticle);
    ctx.xrRig.add(controller, grip, hand);
    const state: ControllerState = {
      controller,
      grip,
      hand,
      ray,
      reticle,
      selecting: false,
      selectEdge: false,
      squeezing: false,
      grabId: null,
      grabDistance: 2.4,
      lastToolAt: 0,
      handedness: i === 0 ? "left" : "right",
      lastPos: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
    };
    controller.addEventListener("connected", (event) => {
      const data = (event as unknown as { data?: { handedness?: string } }).data;
      if (data?.handedness === "left" || data?.handedness === "right") state.handedness = data.handedness;
    });
    controller.addEventListener("disconnected", () => {
      state.handedness = "none";
    });
    controllers.push(state);
    const onSelectStart = () => {
      state.selecting = true;
      state.selectEdge = true;
      pulse(controller);
    };
    const onSelectEnd = () => {
      state.selecting = false;
    };
    controller.addEventListener("selectstart", onSelectStart);
    controller.addEventListener("selectend", onSelectEnd);
    controller.addEventListener("squeezestart", () => {
      state.squeezing = true;
    });
    controller.addEventListener("squeezeend", () => {
      state.squeezing = false;
    });
    hand.addEventListener("selectstart", onSelectStart);
    hand.addEventListener("selectend", onSelectEnd);
  }

  function pulse(controller: THREE.XRTargetRaySpace) {
    const session = ctx.renderer.xr.getSession();
    const source = session?.inputSources[controllers.findIndex((item) => item.controller === controller)];
    const actuator = source?.gamepad?.hapticActuators?.[0];
    void actuator?.pulse?.(0.35, 30);
  }

  function collectRayTargets(origin: THREE.Vector3) {
    rayTargets.length = 0;
    const consider = (object: THREE.Object3D) => {
      const dx = object.position.x - origin.x;
      const dz = object.position.z - origin.z;
      if (!withinRayRange(Math.hypot(dx, dz) + 2)) return;
      rayTargets.push(object);
    };
    for (const child of ctx.objectGroup.children) consider(child);
    for (const root of ctx.interactRoots()) {
      for (const child of root.children) rayTargets.push(child);
    }
    return rayTargets;
  }

  function pokeMenu(state: ControllerState): { uv: THREE.Vector2; point: THREE.Vector3 } | null {
    if (!menu.visible) return null;
    state.controller.getWorldPosition(scratchPos);
    scratchMenuLocal.copy(scratchPos);
    menu.worldToLocal(scratchMenuLocal);
    if (Math.abs(scratchMenuLocal.z) > 0.045) return null;
    const u = scratchMenuLocal.x / 0.3 + 0.5;
    const v = scratchMenuLocal.y / 0.28 + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    scratchMenuUv.set(u, v);
    scratchMenuPoint.copy(scratchPos);
    return { uv: scratchMenuUv, point: scratchMenuPoint };
  }

  function raycast(controller: THREE.Object3D) {
    ctx.xrRig.updateMatrixWorld(true);
    controller.updateMatrixWorld(true);
    rayOrigin.setFromMatrixPosition(controller.matrixWorld);
    rayDir.set(0, 0, -1).transformDirection(controller.matrixWorld);
    raycaster.set(rayOrigin, rayDir);
    const menuHits = menu.visible ? raycaster.intersectObject(menu, false) : [];
    const hits = raycaster.intersectObjects(collectRayTargets(rayOrigin), true);
    const objectHit = hits[0] ?? null;
    const ground = ctx.raycastGround(rayOrigin.x, rayOrigin.y, rayOrigin.z, rayDir.x, rayDir.y, rayDir.z);
    let hit: { object: THREE.Object3D | null; point: THREE.Vector3; distance: number } | null = objectHit;
    if (ground && (!hit || ground.distance < hit.distance)) {
      groundHit.point.set(ground.x, ground.y, ground.z);
      groundHit.distance = ground.distance;
      hit = groundHit;
    }
    return { menuHit: menuHits[0] ?? null, hit, origin: rayOrigin, direction: rayDir };
  }

  function objectIdFrom(object: THREE.Object3D | null): string | null {
    let current: THREE.Object3D | null = object;
    while (current && !current.userData.objectId) current = current.parent;
    return (current?.userData.objectId as string | undefined) ?? null;
  }

  async function handleInteract(state: ControllerState) {
    if (!ctx.canWrite() && ctx.getMode() === "building") return;
    const { menuHit, hit } = raycast(state.controller);
    const poke = menuHit ? null : pokeMenu(state);
    const menuUv = menuHit?.uv ?? poke?.uv;
    if (menu.visible && menuUv) {
      const button = buttonAt(menuUv);
      if (button) {
        pulse(state.controller);
        await pressMenu(button);
      }
      return;
    }
    if (!hit) return;
    const id = objectIdFrom(hit.object);
    if (!id) return;
    scratchDir.set(0, 0, -1).applyQuaternion(state.controller.getWorldQuaternion(scratchQuat));
    await ctx.playInteract(id);
  }

  function beginGrab(state: ControllerState) {
    if (!ctx.canWrite()) return;
    const { hit } = raycast(state.controller);
    const id = objectIdFrom(hit?.object ?? null);
    if (!id || !ctx.isGrabbable(id)) return;
    state.grabId = id;
    ctx.setSelectedId(id);
    state.grabDistance = hit ? Math.min(hit.distance, 2.2) : 1.2;
  }

  async function endGrab(state: ControllerState) {
    if (!state.grabId) return;
    const id = state.grabId;
    state.grabId = null;
    const speed = state.velocity.length();
    if (state.velocity.lengthSq() > 0.01) scratchDir.copy(state.velocity).normalize();
    else scratchDir.set(0, 0.2, -1);
    await ctx.applyForce(id, "throw", Math.max(12, speed * 8), { x: scratchDir.x, y: Math.max(0.15, scratchDir.y), z: scratchDir.z });
  }

  function buttonAt(uv?: THREE.Vector2): string | null {
    if (!uv) return null;
    const canvasY = (1 - uv.y) * menuCanvas.height;
    if (canvasY < MENU_BUTTON_TOP || canvasY > MENU_BUTTON_AREA) return null;
    const col = uv.x < 0.5 ? 0 : 1;
    const row = Math.floor((canvasY - MENU_BUTTON_TOP) / (MENU_BUTTON_HEIGHT + MENU_BUTTON_GAP));
    return MENU_BUTTONS[row * 2 + col] ?? null;
  }

  async function pressMenu(button: string) {
    const templates = ctx.templates();
    const paints = ctx.paints();
    if (button === "Building" || button === "Playing") ctx.setMode(button === "Building" ? "building" : "playing");
    if (["Select", "Place", "Raise", "Lower", "Smooth", "Paint", "Water", "Speak"].includes(button)) {
      ctx.setTool(button.toLowerCase() as Tool);
    }
    if (button === "◀ Template" || button === "Template ▶") {
      const index = Math.max(0, templates.findIndex((item) => item.id === ctx.getTemplateId()));
      const next = templates[(index + (button === "Template ▶" ? 1 : templates.length - 1)) % templates.length];
      if (next) ctx.setTemplateId(next.id);
    }
    if (button === "◀ Paint" || button === "Paint ▶") {
      const index = Math.max(0, paints.indexOf(ctx.getPaint()));
      ctx.setPaint(paints[(index + (button === "Paint ▶" ? 1 : paints.length - 1)) % paints.length]);
    }
    if (button === "Grid Snap") ctx.toggleSnap();
    if (button === "Duplicate") await ctx.duplicateSelected();
    if (button === "Delete") await ctx.deleteSelected();
    if (button === "Undo") await ctx.undo();
    if (button === "Redo") await ctx.redo();
    if (button === "Exit VR") await ctx.renderer.xr.getSession()?.end();
    if (button === "Worlds") await ctx.cycleWorld();
    drawMenu();
  }

  function drawMenu() {
    const g = menuCanvas.getContext("2d")!;
    g.clearRect(0, 0, menuCanvas.width, menuCanvas.height);
    g.fillStyle = "rgba(12,16,22,0.82)";
    g.fillRect(0, 0, menuCanvas.width, menuCanvas.height);
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.strokeRect(8, 8, menuCanvas.width - 16, menuCanvas.height - 16);
    MENU_BUTTONS.forEach((label, index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = 28 + col * 490;
      const y = MENU_BUTTON_TOP + row * (MENU_BUTTON_HEIGHT + MENU_BUTTON_GAP);
      const active =
        label.toLowerCase() === ctx.getTool() ||
        label === (ctx.getMode() === "building" ? "Building" : "Playing") ||
        label === hoverButton;
      g.fillStyle = active ? "rgba(143,224,194,0.28)" : "rgba(255,255,255,0.08)";
      g.fillRect(x, y, 470, MENU_BUTTON_HEIGHT);
      g.fillStyle = "#f4f7fb";
      g.font = "30px Inter, sans-serif";
      const text =
        label === "◀ Template" || label === "Template ▶"
          ? `${label} ${ctx.templates().find((item) => item.id === ctx.getTemplateId())?.name ?? ""}`
          : label === "◀ Paint" || label === "Paint ▶"
            ? `${label} ${ctx.getPaint()}`
            : label;
      g.fillText(text, x + 18, y + 38);
    });
    const summary = vrBindingSummary(vrConfig);
    lastSummary = summary.join("|");
    g.fillStyle = "rgba(143,224,194,0.16)";
    g.fillRect(28, MENU_BUTTON_AREA + 8, 968, 168);
    g.fillStyle = "#d7efe6";
    g.font = "26px Inter, sans-serif";
    g.fillText("Live controller bindings", 46, MENU_BUTTON_AREA + 42);
    g.fillStyle = "#f4f7fb";
    g.font = "24px Inter, sans-serif";
    summary.forEach((line, index) => {
      g.fillText(line, 46, MENU_BUTTON_AREA + 78 + index * 28);
    });
    g.fillStyle = "rgba(12,16,22,0.92)";
    g.fillRect(menuCanvas.width - 168, 16, 140, 36);
    g.fillStyle = "#f0c27a";
    g.font = "26px Inter, sans-serif";
    g.fillText(`v${APP_VERSION}`, menuCanvas.width - 156, 42);
    menuTexture.needsUpdate = true;
  }

  function sourceFor(hand: "left" | "right"): XRInputSource | null {
    const session = ctx.renderer.xr.getSession();
    return [...(session?.inputSources ?? [])].find((source) => source.handedness === hand) ?? null;
  }

  function gamepad(hand: "left" | "right"): Gamepad | null {
    return sourceFor(hand)?.gamepad ?? null;
  }

  function controllerFor(hand: "left" | "right"): ControllerState {
    return controllers.find((item) => item.handedness === hand) ?? controllers[hand === "left" ? 0 : 1];
  }

  function updateTeleport(controller: THREE.Object3D) {
    ctx.xrRig.updateMatrixWorld(true);
    controller.updateMatrixWorld(true);
    rayOrigin.setFromMatrixPosition(controller.matrixWorld);
    scratchDir.set(0, 0, -1).transformDirection(controller.matrixWorld);
    const traced = traceTeleportArc(
      rayOrigin.x,
      rayOrigin.y,
      rayOrigin.z,
      scratchDir.x,
      scratchDir.y,
      scratchDir.z,
      vrConfig.settings.teleportMaxDistance,
      sampleGround,
      teleportPositions,
    );
    teleportGeometry.setDrawRange(0, traced.count);
    teleportGeometry.attributes.position.needsUpdate = true;
    teleportLine.visible = true;
    if (traced.hit) {
      teleportHit.set(traced.x, traced.y, traced.z);
      teleportTarget = teleportHit;
      teleportRing.position.copy(teleportTarget);
      teleportRing.position.y += 0.04;
      teleportRing.visible = true;
    } else {
      teleportTarget = null;
      teleportRing.visible = false;
    }
  }

  let jumpOffset = 0;
  let jumpVel = 0;
  let hintUntil = 0;
  const hint = makeHint();
  ctx.xrRig.add(hint);

  function makeHint() {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 160;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "rgba(12,16,22,0.78)";
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = "#f4f7fb";
    g.font = "26px sans-serif";
    g.fillText("Left stick walk · Right stick turn", 24, 48);
    g.fillText("Hold A to aim teleport, release to go", 24, 88);
    g.fillText("Trigger interact · Y opens menu", 24, 128);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.scale.set(0.46, 0.14, 1);
    sprite.position.set(-0.18, 1.15, -0.45);
    sprite.visible = false;
    return sprite;
  }

  function headsetLocal() {
    const cam = ctx.renderer.xr.getCamera();
    return { x: cam.position.x, y: cam.position.y, z: cam.position.z };
  }

  function headForward() {
    ctx.camera.getWorldDirection(scratchForward);
    scratchForward.y = 0;
    if (scratchForward.lengthSq() < 1e-6) scratchForward.set(0, 0, -1);
    return scratchForward.normalize();
  }

  function landOn(sceneX: number, sceneZ: number) {
    const head = headsetLocal();
    const next = teleportRigXZ(sceneX, sceneZ, head.x, head.z, ctx.xrRig.rotation.y);
    ctx.xrRig.position.x = next.x;
    ctx.xrRig.position.z = next.z;
    const origin = ctx.getOrigin();
    const ground = ctx.groundY(sceneX + origin.x, sceneZ + origin.z);
    ctx.xrRig.position.y = groundedRigY(ground, 0, ctx.localFloor());
    ctx.setPlayer({ x: sceneX + origin.x, z: sceneZ + origin.z, y: ground });
  }

  function syncHands() {
    const session = ctx.renderer.xr.getSession();
    if (!session) return;
    const sources = [...session.inputSources];
    controllers.forEach((state, index) => {
      const source = sources[index];
      if (source?.handedness === "left" || source?.handedness === "right") state.handedness = source.handedness;
    });
  }

  function handSlot(hand: VrHand): number {
    return hand === "left" ? 0 : 8;
  }

  function actionFor(hand: VrHand, input: VrButtonInput): VrAction {
    if (hand === "left" && (input === "a_button" || input === "b_button")) return "none";
    if (hand === "right" && (input === "x_button" || input === "y_button")) return "none";
    return vrConfig[hand][input];
  }

  function readButtons(hand: VrHand, pad: Gamepad | null) {
    const slot = handSlot(hand);
    for (let i = 0; i < VR_BUTTON_INPUTS.length; i++) {
      const input = VR_BUTTON_INPUTS[i];
      heldPrev[slot + i] = heldNow[slot + i];
      heldNow[slot + i] = pad && buttonPressed(pad.buttons, VR_INPUT_INDEX[input]) ? 1 : 0;
    }
  }

  function pressed(hand: VrHand, input: VrButtonInput): boolean {
    return heldNow[handSlot(hand) + VR_BUTTON_INPUTS.indexOf(input)] === 1;
  }

  function justPressed(hand: VrHand, input: VrButtonInput): boolean {
    const index = handSlot(hand) + VR_BUTTON_INPUTS.indexOf(input);
    return heldNow[index] === 1 && heldPrev[index] === 0;
  }

  function justReleased(hand: VrHand, input: VrButtonInput): boolean {
    const index = handSlot(hand) + VR_BUTTON_INPUTS.indexOf(input);
    return heldNow[index] === 0 && heldPrev[index] === 1;
  }

  let heldActionHand: VrHand | null = null;

  function findHeld(action: VrAction): boolean {
    heldActionHand = null;
    for (let h = 0; h < 2; h++) {
      const hand: VrHand = h === 0 ? "left" : "right";
      for (let i = 0; i < VR_BUTTON_INPUTS.length; i++) {
        const input = VR_BUTTON_INPUTS[i];
        if (actionFor(hand, input) === action && heldNow[handSlot(hand) + i] === 1) {
          heldActionHand = hand;
          return true;
        }
      }
    }
    return false;
  }

  function applyStick(hand: VrHand, pad: Gamepad | null, dt: number) {
    if (!pad) return;
    const stick = stickAxes(pad.axes);
    const action = vrConfig[hand].thumbstick;
    if (action === "move" && (stick.x || stick.y)) {
      const speed = vrConfig.settings.moveSpeed * dt;
      const forward = headForward();
      const moveY = vrConfig.settings.invertMoveY ? -stick.y : stick.y;
      const move = stickMove(stick.x, moveY, forward.x, forward.z);
      ctx.xrRig.position.x += move.x * speed;
      ctx.xrRig.position.z += move.z * speed;
      ctx.setVignette(ctx.comfortVignette());
    } else if (action === "snap_turn") {
      const axis = vrConfig.settings.invertTurnX ? -stick.x : stick.x;
      const turn = snapTurn(axis, snapArmed, vrConfig.settings.snapTurnDegrees);
      snapArmed = turn.armed;
      if (turn.yawDelta) {
        ctx.setPlayer({ yaw: ctx.getPlayer().yaw + turn.yawDelta });
        ctx.xrRig.rotation.y = ctx.getPlayer().yaw;
      }
    } else if (action === "smooth_turn" && stick.x) {
      const axis = vrConfig.settings.invertTurnX ? -stick.x : stick.x;
      const yaw = ctx.getPlayer().yaw - axis * vrConfig.settings.turnSpeed * dt;
      ctx.setPlayer({ yaw });
      ctx.xrRig.rotation.y = yaw;
    }
  }

  function destroyAimed(hand: VrHand) {
    const hit = raycast(controllerFor(hand).controller).hit;
    const id = hit ? objectIdFrom(hit.object) : null;
    if (id) {
      void ctx.applyForce(id, "blast", 42, { x: 0, y: 0.4, z: -1 });
      return;
    }
    if (!hit) return;
    for (const child of ctx.objectGroup.children) {
      const oid = child.userData.objectId as string | undefined;
      if (oid && Math.hypot(child.position.x - hit.point.x, child.position.z - hit.point.z) < 4) {
        void ctx.applyForce(oid, "blast", 28, { x: child.position.x - hit.point.x, y: 0.3, z: child.position.z - hit.point.z });
      }
    }
  }

  function setVrConfig(next: VrControllerConfig) {
    vrConfig = next;
    const summary = vrBindingSummary(vrConfig).join("|");
    if (summary !== lastSummary) drawMenu();
  }

  function update(dt: number) {
    const presenting = ctx.renderer.xr.isPresenting;
    menu.visible = presenting && menuOpen;
    hint.visible = presenting && performance.now() < hintUntil;
    if (!presenting) {
      hintUntil = 0;
      controllers.forEach((item) => {
        item.reticle.visible = false;
        item.ray.visible = false;
      });
      teleportLine.visible = false;
      teleportRing.visible = false;
      return;
    }
    if (hintUntil === 0) hintUntil = performance.now() + 8000;
    syncHands();

    const leftPad = gamepad("left");
    const rightPad = gamepad("right");
    readButtons("left", leftPad);
    readButtons("right", rightPad);
    applyStick("left", leftPad, dt);
    applyStick("right", rightPad, dt);
    if (!leftPad && !rightPad) ctx.setVignette(false);
    else if (vrConfig.left.thumbstick !== "move" && vrConfig.right.thumbstick !== "move") ctx.setVignette(false);

    for (let h = 0; h < 2; h++) {
      const hand: VrHand = h === 0 ? "left" : "right";
      for (let i = 0; i < VR_BUTTON_INPUTS.length; i++) {
        const input = VR_BUTTON_INPUTS[i];
        const action = actionFor(hand, input);
        if (action === "toggle_menu" && justPressed(hand, input)) menuOpen = !menuOpen;
        if (action === "destroy_impulse" && justPressed(hand, input)) destroyAimed(hand);
        if (action === "reset_ground" && justPressed(hand, input)) {
          jumpOffset = 0;
          jumpVel = 0;
          const player = ctx.getPlayer();
          const originNow = ctx.getOrigin();
          landOn(player.x - originNow.x, player.z - originNow.z);
        }
        if (action === "interact_select" && justPressed(hand, input)) {
          const state = controllerFor(hand);
          if (input === "squeeze") beginGrab(state);
          else void handleInteract(state);
        }
        if (action === "interact_select" && input === "squeeze" && justReleased(hand, input)) {
          void endGrab(controllerFor(hand));
        }
      }
    }

    const teleportBind = findHeld("teleport");
    if (teleportBind && heldActionHand) {
      teleportHeld = true;
      updateTeleport(controllerFor(heldActionHand).controller);
    } else if (teleportHeld) {
      teleportHeld = false;
      teleportLine.visible = false;
      teleportRing.visible = false;
      if (teleportTarget) {
        landOn(teleportTarget.x, teleportTarget.z);
        teleportTarget = null;
      }
    } else {
      teleportLine.visible = false;
      teleportRing.visible = false;
    }

    if (findHeld("fly_up")) jumpVel = 3.2;
    if (findHeld("fly_down")) jumpOffset = Math.max(0, jumpOffset - 3.2 * dt);

    jumpVel -= 9.81 * dt;
    jumpOffset = Math.max(0, jumpOffset + jumpVel * dt);
    if (jumpOffset === 0) jumpVel = 0;

    const origin = ctx.getOrigin();
    ctx.xrRig.updateMatrixWorld(true);
    const head = headsetLocal();
    scratchFoot.set(head.x, 0, head.z);
    ctx.xrRig.localToWorld(scratchFoot);
    const foot = scratchFoot;
    const worldX = foot.x + origin.x;
    const worldZ = foot.z + origin.z;
    const ground = ctx.groundY(worldX, worldZ);
    const desktopLift = ctx.camera.position.y > 3 ? ctx.camera.position.y : 0;
    ctx.xrRig.position.y = groundedRigY(ground, jumpOffset, ctx.localFloor(), desktopLift);
    ctx.xrRig.rotation.y = ctx.getPlayer().yaw;
    ctx.xrRig.updateMatrixWorld(true);
    ctx.setPlayer({ x: worldX, z: worldZ, y: ground + jumpOffset, yaw: ctx.getPlayer().yaw });

    menuCursor.visible = false;
    if (menu.visible) {
      if (menu.parent !== ctx.scene) ctx.scene.add(menu);
      const grip = controllerFor("left").grip;
      grip.getWorldPosition(menu.position);
      menu.position.y += 0.12;
      const xrCam = ctx.renderer.xr.getCamera();
      scratchHead.copy(xrCam.position);
      ctx.xrRig.localToWorld(scratchHead);
      scratchDir.copy(scratchHead).sub(menu.position);
      const facing = menuFaceAngles(scratchDir.x, scratchDir.y, scratchDir.z);
      menu.rotation.order = "YXZ";
      menu.rotation.y = facing.yaw;
      menu.rotation.x = facing.pitch;
      menu.rotation.z = 0;
      menu.updateMatrixWorld(true);
      const right = controllerFor("right");
      const hoverHit = raycast(right.controller).menuHit ?? pokeMenu(right);
      hoverButton = hoverHit ? buttonAt(hoverHit.uv) : null;
      if (hoverHit) {
        menuCursor.position.copy(hoverHit.point);
        menuCursor.visible = true;
      }
      if (hoverButton !== lastHoverDrawn) {
        lastHoverDrawn = hoverButton;
        drawMenu();
      }
    }

    controllers.forEach((state) => {
      const { hit } = raycast(state.controller);
      const hand = state.handedness === "left" || state.handedness === "right" ? state.handedness : null;
      const aiming = Boolean(hand && (actionFor(hand, "trigger") === "interact_select" || actionFor(hand, "trigger") === "destroy_impulse"));
      const showRay = aiming && (state.selecting || state.squeezing || Boolean(hit && objectIdFrom(hit.object)));
      state.ray.visible = showRay;
      state.reticle.visible = Boolean(hit) && (showRay || teleportHeld);
      const rayLength = hit ? Math.max(0.2, hit.distance) : 6;
      const rayPos = state.ray.geometry.getAttribute("position");
      rayPos.setXYZ(1, 0, 0, -rayLength);
      rayPos.needsUpdate = true;
      if (hit) {
        state.reticle.position.copy(hit.point);
        state.reticle.position.y += 0.03;
        const id = objectIdFrom(hit.object);
        (state.reticle.material as THREE.MeshBasicMaterial).color.set(id ? 0xf0c27a : 0x8fe0c2);
      }
      state.controller.getWorldPosition(scratchPos);
      if (state.lastPos.lengthSq() > 0 && dt > 0) state.velocity.copy(scratchPos).sub(state.lastPos).multiplyScalar(1 / dt);
      state.lastPos.copy(scratchPos);
      if (state.velocity.length() > 2.4) {
        const punch = hit;
        const punchId = punch && punch.distance < 1.1 ? objectIdFrom(punch.object) : null;
        if (punchId && performance.now() - state.lastToolAt > 280) {
          state.lastToolAt = performance.now();
          void ctx.applyForce(punchId, "punch", 18, { x: state.velocity.x, y: state.velocity.y, z: state.velocity.z });
        }
      }
      if (state.grabId) {
        const object = ctx.objectGroup.children.find((child) => child.userData.objectId === state.grabId);
        if (object) {
          object.matrixAutoUpdate = true;
          state.controller.getWorldPosition(scratchPos);
          scratchDir.set(0, 0, -1).applyQuaternion(state.controller.getWorldQuaternion(scratchQuat));
          scratchPos.addScaledVector(scratchDir, state.grabDistance);
          object.position.copy(scratchPos);
        }
      }
    });

    const selected = ctx.objectGroup.children.find((child) => child.userData.objectId === ctx.selectedId());
    highlight.visible = Boolean(selected);
    if (selected) highlight.setFromObject(selected);
  }

  drawMenu();
  return { update, controllers, setVrConfig };
}
