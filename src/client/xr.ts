import * as THREE from "three";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";
import { buttonPressed, faceButtonAction, groundedRigY, snapTurn, stickAxes, stickMove, teleportRigXZ } from "../shared/xrControls.ts";
import { withinRayRange } from "../shared/xrPerf.ts";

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

export function createXrSystem(ctx: XrContext) {
  const factory = new XRControllerModelFactory();
  const controllers: ControllerState[] = [];
  const menuCanvas = document.createElement("canvas");
  menuCanvas.width = 1024;
  menuCanvas.height = 820;
  const menuTexture = new THREE.CanvasTexture(menuCanvas);
  menuTexture.colorSpace = THREE.SRGBColorSpace;
  const menu = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.21),
    new THREE.MeshBasicMaterial({ map: menuTexture, transparent: true }),
  );
  menu.visible = false;
  menu.name = "vr-tool-menu";
  ctx.scene.add(menu);

  const teleportPositions = new Float32Array(26 * 3);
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

  let menuOpen = false;
  let snapArmed = true;
  let teleportTarget: THREE.Vector3 | null = null;
  let hoverButton: string | null = null;
  let lastHoverDrawn: string | null = null;
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const scratchForward = new THREE.Vector3();
  const scratchFoot = new THREE.Vector3();
  const scratchPos = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const teleportHit = new THREE.Vector3();
  const rayTargets: THREE.Object3D[] = [];
  const groundHit = { object: null as THREE.Object3D | null, point: new THREE.Vector3(), distance: 0 };
  const highlight = new THREE.BoxHelper(new THREE.Object3D(), 0x8fe0c2);
  highlight.visible = false;
  ctx.scene.add(highlight);

  for (let i = 0; i < 2; i++) {
    const controller = ctx.renderer.xr.getController(i);
    const grip = ctx.renderer.xr.getControllerGrip(i);
    const hand = ctx.renderer.xr.getHand(i);
    grip.add(factory.createControllerModel(grip));
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.04, 0.12),
      new THREE.MeshStandardMaterial({ color: i === 0 ? "#d7efe6" : "#f3e2b8", roughness: 0.45 }),
    );
    body.position.z = -0.04;
    grip.add(body);
    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -6)]),
      new THREE.LineBasicMaterial({ color: i === 0 ? 0x7dffd2 : 0xffe08a, depthTest: false }),
    );
    ray.renderOrder = 10;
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
      pulse(controller);
      void handleTrigger(state, false);
    };
    const onSelectEnd = () => {
      state.selecting = false;
      if (i === 1 && teleportTarget && ctx.getLoco() === "teleport") {
        const player = ctx.getPlayer();
        landOn(teleportTarget.x, teleportTarget.z);
        teleportTarget = null;
      }
    };
    controller.addEventListener("selectstart", onSelectStart);
    controller.addEventListener("selectend", onSelectEnd);
    controller.addEventListener("squeezestart", () => {
      state.squeezing = true;
      beginGrab(state);
    });
    controller.addEventListener("squeezeend", () => {
      state.squeezing = false;
      void endGrab(state);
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

  async function handleTrigger(state: ControllerState, held: boolean) {
    if (!ctx.canWrite() && ctx.getMode() === "building") return;
    const { menuHit, hit } = raycast(state.controller);
    if (menuHit && state === controllers[1]) {
      const button = buttonAt(menuHit.uv);
      if (button) await pressMenu(button);
      return;
    }
    if (!hit) return;
    const origin = ctx.getOrigin();
    const point = hit.point;
    const id = objectIdFrom(hit.object);
    if (id) {
      scratchDir.set(0, 0, -1).applyQuaternion(state.controller.getWorldQuaternion(scratchQuat));
      await ctx.applyForce(id, "punch", 16, { x: scratchDir.x, y: scratchDir.y, z: scratchDir.z });
      return;
    }
    landOn(point.x, point.z);
    ctx.setPlayer({
      x: point.x + origin.x,
      z: point.z + origin.z,
      y: ctx.groundY(point.x + origin.x, point.z + origin.z),
    });
    return;
    if (ctx.getTool() === "select") {
      ctx.setSelectedId(objectIdFrom(hit.object));
      return;
    }
    if (ctx.getTool() === "speak") {
      ctx.setSpeakPoint({ x: point.x + origin.x, y: point.y, z: point.z + origin.z });
      return;
    }
    const now = performance.now();
    if (held && now - state.lastToolAt < 180) return;
    state.lastToolAt = now;
    await ctx.applyTool(point, held);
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
    const col = uv.x < 0.5 ? 0 : 1;
    const row = Math.floor((1 - uv.y) * Math.ceil(MENU_BUTTONS.length / 2));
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
      const y = 18 + row * 66;
      const active =
        label.toLowerCase() === ctx.getTool() ||
        label === (ctx.getMode() === "building" ? "Building" : "Playing") ||
        label === hoverButton;
      g.fillStyle = active ? "rgba(143,224,194,0.28)" : "rgba(255,255,255,0.08)";
      g.fillRect(x, y, 470, 60);
      g.fillStyle = "#f4f7fb";
      g.font = "32px Inter, sans-serif";
      const text =
        label === "◀ Template" || label === "Template ▶"
          ? `${label} ${ctx.templates().find((item) => item.id === ctx.getTemplateId())?.name ?? ""}`
          : label === "◀ Paint" || label === "Paint ▶"
            ? `${label} ${ctx.getPaint()}`
            : label;
      g.fillText(text, x + 18, y + 40);
    });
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
    scratchDir.set(0, 0, -6).transformDirection(controller.matrixWorld);
    scratchPos.copy(rayOrigin);
    teleportTarget = null;
    let count = 0;
    for (let i = 0; i < 24; i++) {
      teleportPositions[count * 3] = scratchPos.x;
      teleportPositions[count * 3 + 1] = scratchPos.y;
      teleportPositions[count * 3 + 2] = scratchPos.z;
      count += 1;
      scratchDir.y -= 0.35;
      scratchPos.addScaledVector(scratchDir, 0.08);
      const worldX = scratchPos.x + ctx.getOrigin().x;
      const worldZ = scratchPos.z + ctx.getOrigin().z;
      if (scratchPos.y <= ctx.groundY(worldX, worldZ)) {
        scratchPos.y = ctx.groundY(worldX, worldZ);
        teleportPositions[count * 3] = scratchPos.x;
        teleportPositions[count * 3 + 1] = scratchPos.y;
        teleportPositions[count * 3 + 2] = scratchPos.z;
        count += 1;
        teleportHit.copy(scratchPos);
        teleportTarget = teleportHit;
        break;
      }
    }
    teleportGeometry.setDrawRange(0, count);
    teleportGeometry.attributes.position.needsUpdate = true;
    teleportLine.visible = true;
    if (teleportTarget) {
      teleportRing.position.copy(teleportTarget);
      teleportRing.position.y += 0.04;
      teleportRing.visible = true;
    }
  }

  let jumpOffset = 0;
  let jumpVel = 0;
  let hintUntil = 0;
  let yHeldAt = 0;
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
    g.font = "28px sans-serif";
    g.fillText("Left stick walk · Right stick turn", 24, 52);
    g.fillText("Trigger teleport · Grip grab", 24, 96);
    g.fillText("A jump  B blast  X fire  Y island", 24, 136);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.scale.set(0.42, 0.13, 1);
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

  function update(dt: number) {
    const presenting = ctx.renderer.xr.isPresenting;
    menu.visible = presenting && menuOpen;
    hint.visible = presenting && performance.now() < hintUntil;
    if (!presenting) {
      hintUntil = 0;
      controllers.forEach((item) => {
        item.reticle.visible = false;
      });
      teleportLine.visible = false;
      teleportRing.visible = false;
      return;
    }
    if (hintUntil === 0) hintUntil = performance.now() + 8000;
    syncHands();

    const leftPad = gamepad("left");
    const rightPad = gamepad("right");
    if (leftPad) {
      const stick = stickAxes(leftPad.axes);
      if (buttonPressed(leftPad.buttons, 3) && !menu.userData.stickMenu) {
        menuOpen = !menuOpen;
        menu.userData.stickMenu = true;
      }
      if (!buttonPressed(leftPad.buttons, 3)) menu.userData.stickMenu = false;
      if (stick.x || stick.y) {
        const speed = 4.2 * dt;
        const forward = headForward();
        const move = stickMove(stick.x, stick.y, forward.x, forward.z);
        ctx.xrRig.position.x += move.x * speed;
        ctx.xrRig.position.z += move.z * speed;
        ctx.setVignette(ctx.comfortVignette());
      } else {
        ctx.setVignette(false);
      }
    }

    if (rightPad) {
      const stick = stickAxes(rightPad.axes);
      const turn = snapTurn(stick.x, snapArmed);
      snapArmed = turn.armed;
      if (turn.yawDelta) {
        ctx.setPlayer({ yaw: ctx.getPlayer().yaw + turn.yawDelta });
        ctx.xrRig.rotation.y = ctx.getPlayer().yaw;
      }
      const rightController = controllerFor("right");
      const teleportHeld = stick.y < -0.55;
      if (teleportHeld && !rightController.grabId) updateTeleport(rightController.controller);
      else if (!teleportHeld) {
        teleportLine.visible = false;
        teleportRing.visible = false;
        if (stick.y > -0.2 && teleportTarget) {
          const origin = ctx.getOrigin();
          landOn(teleportTarget.x, teleportTarget.z);
          teleportTarget = null;
        }
      }
    }

    const actionRight = faceButtonAction("right", rightPad?.buttons);
    const actionLeft = faceButtonAction("left", leftPad?.buttons);
    if (actionRight === "jump" && jumpOffset <= 0.01) jumpVel = 4.6;
    if (actionRight === "blast" && !menu.userData.blast) {
      menu.userData.blast = true;
      const hit = raycast(controllerFor("right").controller).hit;
      const origin = ctx.getOrigin();
      const id = hit ? objectIdFrom(hit.object) : null;
      if (id) void ctx.applyForce(id, "blast", 42, { x: 0, y: 0.4, z: -1 });
      else if (hit) {
        const x = hit.point.x + origin.x;
        const z = hit.point.z + origin.z;
        for (const child of ctx.objectGroup.children) {
          const oid = child.userData.objectId as string | undefined;
          if (oid && Math.hypot(child.position.x - hit.point.x, child.position.z - hit.point.z) < 4) {
            void ctx.applyForce(oid, "blast", 28, { x: child.position.x - hit.point.x, y: 0.3, z: child.position.z - hit.point.z });
          }
        }
        void x;
        void z;
      }
    }
    if (actionRight !== "blast") menu.userData.blast = false;
    if (actionLeft === "spawn" && !menu.userData.spawn) {
      menu.userData.spawn = true;
      const origin = ctx.getOrigin();
      landOn(0 - origin.x, 62 - origin.z);
    }
    if (actionLeft !== "spawn") menu.userData.spawn = false;
    if (actionLeft === "island") {
      if (!yHeldAt) yHeldAt = performance.now();
      if (performance.now() - yHeldAt > 900 && !menu.userData.restored) {
        menu.userData.restored = true;
        void ctx.restoreWorld();
      }
    } else if (yHeldAt) {
      if (performance.now() - yHeldAt < 900) {
        const here = ctx.getPlayer();
        const christmas = here.z > 120;
        const next = christmas ? { x: 0, z: 62 } : { x: 6, z: 146 };
        const origin = ctx.getOrigin();
        landOn(next.x - origin.x, next.z - origin.z);
      }
      yHeldAt = 0;
      menu.userData.restored = false;
    }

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
    ctx.setPlayer({ x: worldX, z: worldZ, y: ground + jumpOffset, yaw: ctx.getPlayer().yaw });

    if (menu.visible) {
      const grip = controllers[0].grip;
      grip.getWorldPosition(menu.position);
      menu.position.y += 0.08;
      menu.quaternion.copy(grip.getWorldQuaternion(scratchQuat));
      menu.rotateY(Math.PI);
      const hover = raycast(controllers[1].controller).menuHit;
      hoverButton = hover ? buttonAt(hover.uv) : null;
      if (hoverButton !== lastHoverDrawn) {
        lastHoverDrawn = hoverButton;
        drawMenu();
      }
    }

    controllers.forEach((state, index) => {
      const { hit } = raycast(state.controller);
      state.reticle.visible = Boolean(hit);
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
      if (state.selecting && (ctx.getTool() === "raise" || ctx.getTool() === "lower" || ctx.getTool() === "smooth")) {
        void handleTrigger(state, true);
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
      void index;
    });

    const selected = ctx.objectGroup.children.find((child) => child.userData.objectId === ctx.selectedId());
    highlight.visible = Boolean(selected);
    if (selected) highlight.setFromObject(selected);
  }

  drawMenu();
  return { update, controllers };
}
