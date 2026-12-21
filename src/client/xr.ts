import * as THREE from "three";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";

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

  const teleportLine = new THREE.Line(
    new THREE.BufferGeometry(),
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

  let menuOpen = true;
  let snapArmed = true;
  let teleportTarget: THREE.Vector3 | null = null;
  let hoverButton: string | null = null;
  const highlight = new THREE.BoxHelper(new THREE.Object3D(), 0x8fe0c2);
  highlight.visible = false;
  ctx.scene.add(highlight);

  for (let i = 0; i < 2; i++) {
    const controller = ctx.renderer.xr.getController(i);
    const grip = ctx.renderer.xr.getControllerGrip(i);
    const hand = ctx.renderer.xr.getHand(i);
    grip.add(factory.createControllerModel(grip));
    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -4)]),
      new THREE.LineBasicMaterial({ color: i === 0 ? 0x8fe0c2 : 0xf0c27a }),
    );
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
    };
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
        ctx.setPlayer({
          x: teleportTarget.x + ctx.getOrigin().x,
          z: teleportTarget.z + ctx.getOrigin().z,
          y: ctx.groundY(teleportTarget.x + ctx.getOrigin().x, teleportTarget.z + ctx.getOrigin().z),
        });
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

  function raycast(controller: THREE.Object3D) {
    const raycaster = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, -1);
    controller.getWorldPosition(origin);
    direction.applyQuaternion(controller.getWorldQuaternion(new THREE.Quaternion()));
    raycaster.set(origin, direction);
    const menuHits = menu.visible ? raycaster.intersectObject(menu, false) : [];
    const hits = raycaster.intersectObjects([...ctx.objectGroup.children, ...ctx.terrainGroup.children], true);
    return { menuHit: menuHits[0] ?? null, hit: hits[0] ?? null, origin, direction };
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
    const point = hit.point.clone();
    if (ctx.getMode() === "playing") {
      const id = objectIdFrom(hit.object);
      if (id) await ctx.playInteract(id);
      return;
    }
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
    if (ctx.getMode() !== "building" || !ctx.canWrite()) return;
    const { hit } = raycast(state.controller);
    const id = objectIdFrom(hit?.object ?? null) ?? ctx.selectedId();
    if (!id) return;
    state.grabId = id;
    ctx.setSelectedId(id);
    state.grabDistance = hit ? hit.distance : 2.4;
  }

  async function endGrab(state: ControllerState) {
    if (!state.grabId) return;
    const id = state.grabId;
    state.grabId = null;
    const object = ctx.objectGroup.children.find((child) => child.userData.objectId === id);
    if (!object) return;
    const origin = ctx.getOrigin();
    await ctx.moveSelected({
      x: object.position.x + origin.x,
      y: object.position.y,
      z: object.position.z + origin.z,
    });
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

  function gamepad(index: number): Gamepad | null {
    const session = ctx.renderer.xr.getSession();
    const source = session?.inputSources?.[index];
    return source?.gamepad ?? null;
  }

  function updateTeleport(controller: THREE.Object3D) {
    const origin = new THREE.Vector3();
    const velocity = new THREE.Vector3(0, 0, -6);
    controller.getWorldPosition(origin);
    velocity.applyQuaternion(controller.getWorldQuaternion(new THREE.Quaternion()));
    const points: THREE.Vector3[] = [];
    const pos = origin.clone();
    teleportTarget = null;
    for (let i = 0; i < 24; i++) {
      points.push(pos.clone());
      velocity.y -= 0.35;
      pos.add(velocity.clone().multiplyScalar(0.08));
      const worldX = pos.x + ctx.getOrigin().x;
      const worldZ = pos.z + ctx.getOrigin().z;
      if (pos.y <= ctx.groundY(worldX, worldZ)) {
        pos.y = ctx.groundY(worldX, worldZ);
        points.push(pos.clone());
        teleportTarget = pos.clone();
        break;
      }
    }
    teleportLine.geometry.dispose();
    teleportLine.geometry = new THREE.BufferGeometry().setFromPoints(points);
    teleportLine.visible = true;
    if (teleportTarget) {
      teleportRing.position.copy(teleportTarget);
      teleportRing.position.y += 0.04;
      teleportRing.visible = true;
    }
  }

  function update(dt: number) {
    const presenting = ctx.renderer.xr.isPresenting;
    menu.visible = presenting && menuOpen;
    if (!presenting) {
      controllers.forEach((item) => {
        item.reticle.visible = false;
      });
      teleportLine.visible = false;
      teleportRing.visible = false;
      return;
    }

    const left = gamepad(0);
    const right = gamepad(1);
    const player = ctx.getPlayer();
    const headYaw = ctx.camera.rotation.y + player.yaw;
    if (left) {
      const x = left.axes[2] ?? left.axes[0] ?? 0;
      const y = left.axes[3] ?? left.axes[1] ?? 0;
      if (Math.hypot(x, y) > 0.18) {
        const speed = (ctx.isBuildingFly() ? 8 : 4.2) * dt;
        const yaw = headYaw;
        ctx.setPlayer({
          x: player.x + (-Math.sin(yaw) * -y + Math.cos(yaw) * x) * speed,
          z: player.z + (-Math.cos(yaw) * -y - Math.sin(yaw) * x) * speed,
        });
        ctx.setVignette(ctx.comfortVignette());
      } else {
        ctx.setVignette(false);
      }
      if (left.buttons[4]?.pressed || left.buttons[5]?.pressed) {
        if (!menu.userData.toggled) {
          menuOpen = !menuOpen;
          menu.userData.toggled = true;
        }
      } else {
        menu.userData.toggled = false;
      }
    }

    const moved = ctx.getPlayer();
    if (!ctx.isBuildingFly() || ctx.getMode() === "playing") {
      ctx.setPlayer({ y: ctx.groundY(moved.x, moved.z) });
    } else if (left?.buttons[3]?.pressed) {
      ctx.setPlayer({ y: moved.y + 2.4 * dt });
    }

    if (right) {
      const x = right.axes[2] ?? right.axes[0] ?? 0;
      const y = right.axes[3] ?? right.axes[1] ?? 0;
      if (ctx.getTurnMode() === "snap") {
        if (Math.abs(x) > 0.7 && snapArmed) {
          ctx.setPlayer({ yaw: moved.yaw + (x > 0 ? -Math.PI / 6 : Math.PI / 6) });
          snapArmed = false;
        }
        if (Math.abs(x) < 0.3) snapArmed = true;
      } else if (Math.abs(x) > 0.18) {
        ctx.setPlayer({ yaw: moved.yaw - x * 1.8 * dt });
      }
      const grabbing = controllers[1].grabId;
      if (grabbing && Math.abs(y) > 0.2) {
        controllers[1].grabDistance = THREE.MathUtils.clamp(controllers[1].grabDistance - y * dt * 2.2, 0.6, 8);
      }
      if (grabbing && (right.buttons[4]?.pressed || right.buttons[5]?.pressed)) {
        const object = ctx.objectGroup.children.find((child) => child.userData.objectId === grabbing);
        if (object) object.rotation.y += (right.buttons[4]?.pressed ? 1 : -1) * dt * 1.6;
      }
      const teleportHeld = y < -0.55 || ctx.getLoco() === "teleport" && right.buttons[1]?.pressed;
      if (teleportHeld && !grabbing) updateTeleport(controllers[1].controller);
      else {
        teleportLine.visible = false;
        teleportRing.visible = false;
        if (!teleportHeld) teleportTarget = null;
      }
    }

    const origin = ctx.getOrigin();
    const placed = ctx.getPlayer();
    ctx.xrRig.position.set(placed.x - origin.x, placed.y, placed.z - origin.z);
    ctx.xrRig.rotation.set(0, placed.yaw, 0);

    if (menu.visible) {
      const grip = controllers[0].grip;
      grip.getWorldPosition(menu.position);
      menu.position.y += 0.08;
      menu.quaternion.copy(grip.getWorldQuaternion(new THREE.Quaternion()));
      menu.rotateY(Math.PI);
      const hover = raycast(controllers[1].controller).menuHit;
      hoverButton = hover ? buttonAt(hover.uv) : null;
      drawMenu();
    }

    controllers.forEach((state, index) => {
      const { hit } = raycast(state.controller);
      state.reticle.visible = Boolean(hit);
      if (hit) {
        state.reticle.position.copy(hit.point);
        state.reticle.position.y += 0.03;
        const id = objectIdFrom(hit.object);
        (state.reticle.material as THREE.MeshBasicMaterial).color.set(id ? 0xf0c27a : 0x8fe0c2);
      }
      if (state.selecting && (ctx.getTool() === "raise" || ctx.getTool() === "lower" || ctx.getTool() === "smooth")) {
        void handleTrigger(state, true);
      }
      if (state.grabId) {
        const object = ctx.objectGroup.children.find((child) => child.userData.objectId === state.grabId);
        if (object) {
          const pos = new THREE.Vector3();
          const dir = new THREE.Vector3(0, 0, -1);
          state.controller.getWorldPosition(pos);
          dir.applyQuaternion(state.controller.getWorldQuaternion(new THREE.Quaternion()));
          pos.add(dir.multiplyScalar(state.grabDistance));
          object.position.copy(pos);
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
