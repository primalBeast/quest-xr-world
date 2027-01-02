import type { PortalGrip } from "../shared/portal.ts";
import { TorchModel } from "./torch.ts";
import { WeaponModel, RELOAD_MS } from "./weaponModels.ts";
import { Recoil, vibrate, type Kick } from "./recoil.ts";
import { weaponBeam } from "./weaponBeam.ts";
import type { Effect } from "./audio.ts";
import { xrHud } from "./xrHud.ts";
import { rockets } from "./rockets.ts";
import { Flight, nearbySolids, bodyBounds, grabOffset, launchVelocity, preview, targetId, weapons, type Weapon } from "./gravity.ts";
import { runnerId } from "../shared/runner.ts";
import { seatOnMesh } from "./contact.ts";
import * as THREE from "three";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";
import { buttonPressed, groundedRigY, menuFaceAngles, snapTurn, stickAxes, stickMove, teleportRigXZ } from "../shared/xrControls.ts";
import { MenuToggle, menuButtonDown, menuShouldShow } from "../shared/menuToggle.ts";
import { stableWorldStep } from "../shared/xrPose.ts";
import { APP_VERSION } from "../shared/version.ts";
import { slotLabel, slotSave } from "./saves.ts";
import { terrainAim, toolHint } from "./toolHints.ts";
import { XR_RAY_RANGE, withinRayRange } from "../shared/xrPerf.ts";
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

type Tool = "select" | "place" | "raise" | "lower" | "carve" | "paint" | "water" | "speak";
type Mode = "building" | "playing";

export interface XrContext {
  setPrecision:(level:number)=>void;
  objectName?:(id:string)=>string|undefined;
  debris?: ReturnType<typeof import("./debris.ts").collapseField>;
  changeSky:(field:"time"|"weather")=>void;
  menuStatus:()=>{location:string;time:string;weather:string};
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  xrRig: THREE.Group;
  objectGroup: THREE.Group;
  getMode: () => Mode;
  setMode: (mode: Mode) => void;
  getTool: () => Tool;
  setTool: (tool: Tool) => void;
  getPlayer: () => { x: number; y: number; z: number; yaw: number };
  setPlayer: (patch: Partial<{ x: number; y: number; z: number; yaw: number }>) => void;
  getOrigin: () => { x: number; z: number };
  groundY: (x: number, z: number) => number;
  blockedAt?: (x:number,y:number,z:number)=>boolean;
  getTurnMode: () => "smooth" | "snap";
  getLoco: () => "smooth" | "teleport" | "fly";
  getBuildMode: () => Mode;
  isBuildingFly: () => boolean;
  comfortVignette: () => boolean;
  setVignette: (on: boolean) => void;
  canWrite: () => boolean;
  effect: (name: Effect, point: THREE.Vector3) => void;
  templates: () => Array<{ id: string; name: string; department: string }>;
  displaySigns: () => THREE.Object3D[];
  paints: () => string[];
  getTemplateId: () => string;
  setTemplateId: (id: string) => void;
  getPaint: () => string;
  setPaint: (paint: string) => void;
  snapGrid: () => boolean;
  toggleSnap: () => void;
  selectedId: () => string | null;
  setSelectedId: (id: string | null) => void;
  applyTool: (point: THREE.Vector3, held: boolean, amount?: number, aim?: { dx: number; dy: number; dz: number }, handTool?:Tool) => Promise<void>;
  flushSculpt?: () => Promise<void>;
  playInteract: (objectId: string) => Promise<void>;
  explode: (point: THREE.Vector3, direct: string|null) => Promise<void>;
  applyForce: (objectId: string, kind: "punch" | "blast" | "heat" | "torch" | "throw" | "crush", force: number, direction: { x: number; y: number; z: number }, point?: THREE.Vector3, crusherId?: string) => Promise<void>;
  restoreWorld: () => Promise<void>;
  unloadedInstance: (id: string, position: THREE.Vector3) => boolean;
  rotationFor: (id: string) => THREE.Quaternion;
  commitMove: (id: string, position: THREE.Vector3, rotation: THREE.Quaternion, supported?:boolean, supportId?:string, speed?:number) => Promise<void>;
  takeMallCopy?: (id: string) => Promise<string>;
  headlampOn?: () => boolean;
  toggleHeadlamp?: () => void;
  wireframeOn?: () => boolean;
  toggleWireframe?: () => void;
  refresh: () => Promise<void>;
  worldId: () => string | undefined;
  interactRoots: () => THREE.Object3D[];
  raycastGround: (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => { x: number; y: number; z: number; distance: number } | null;
  localFloor: () => boolean;
  moveSelected: (position: { x: number; y: number; z: number }, yaw?: number) => Promise<void>;
  duplicateSelected: () => Promise<void>;
  deleteSelected: () => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  listSaves: () => Promise<Array<{ id: string; name: string; createdAt: string }>>;
  saveWorld: (name: string, replace?: boolean) => Promise<void>;
  loadSave: (id: string) => Promise<void>;
  setSpeakPoint: (point: { x: number; y: number; z: number }) => void;
  visitShire?: () => Promise<void>;
  visitMiddleEarth?: () => Promise<void>;
  teleportPlaces?: () => Array<{ id: string; name: string }>;
  teleportToPlace?: (id: string) => void;
  visitIsland: () => Promise<void>;
  visitCafe: () => Promise<void>;
  visitMall: () => Promise<void>;
  cycleWorld: () => Promise<void>;
}

interface ControllerState {
  controller: THREE.XRTargetRaySpace;
  grip: THREE.XRGripSpace;
  hand: THREE.XRHandSpace;
  ray: THREE.Line;
  reticle: THREE.Mesh;
  selecting: boolean;
  selectPending: boolean;
  squeezing: boolean;
  grabId: string | null;
  rotation: THREE.Quaternion;
  turning: boolean;
  gripStart: THREE.Quaternion;
  poseStart: THREE.Quaternion;
  grabDistance: number;
  offset: THREE.Vector3;
  reach: number;
  position: THREE.Vector3;
  models: (WeaponModel | TorchModel)[];
  recoil: Recoil;
  flashUntil: number;
  reloadAt: number;
  lastToolAt: number;
  handedness: "left" | "right" | "none";
  lastPos: THREE.Vector3;
  velocity: THREE.Vector3;
  flick: THREE.Vector3;
  flickTime: number;
  lastAim: THREE.Vector3;
  beam: ReturnType<typeof weaponBeam>;
}

const MENU_BUTTONS = [
  "Building",
  "Playing",
  "Select",
  "Place",
  "Raise/Lower",
  "Lower",
  "Carve",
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
  "Save",
  "Load",
  "Headlamp",
  "Wireframe",
  "Exit VR",
  "Worlds", "Weapons", "HUD", "Teleport",
] as const;

export const MENU_CANVAS_HEIGHT = 1280;
export const SAVE_BUTTONS = ["Save now", "Slot 1", "Slot 2", "Slot 3", "Back", "Exit VR"] as const;

export const WORLD_BUTTONS = ["Object Mall","Starter Island","Browse Designs","Next World","Christmas Café Island","Middle-earth","The Shire","Back","Exit VR"] as const;

export function travelCommand(button:string, ctx:Pick<XrContext,"visitShire"|"visitMiddleEarth"|"visitMall"|"visitIsland"|"visitCafe"|"cycleWorld">) {
  switch (button) {
    case "Object Mall": return ctx.visitMall;
    case "The Shire": return ctx.visitShire;
    case "Middle-earth": return ctx.visitMiddleEarth;
    case "Starter Island": return ctx.visitIsland;
    case "Christmas Café Island": return ctx.visitCafe;
    case "Next World": return ctx.cycleWorld;
  }
}

function wrapMenuText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, maxLines: number, lineHeight: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && (g.measureText(next)?.width ?? next.length * 14) > maxWidth) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else line = next;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && (g.measureText(`${last}…`)?.width ?? (last.length + 1) * 14) > maxWidth) last = last.slice(0, -1);
    if (words.join(" ") !== lines.join(" ") && !last.endsWith("…")) last = `${last}…`;
    lines[maxLines - 1] = last;
  }
  lines.forEach((entry, index) => g.fillText(entry, x, y + index * lineHeight, maxWidth));
}

const MENU_BUTTON_ROWS = Math.ceil(MENU_BUTTONS.length / 2);
const MENU_BUTTON_TOP = 78;
const MENU_BUTTON_HEIGHT = 58;
const MENU_BUTTON_GAP = 8;
const MENU_BUTTON_AREA = MENU_BUTTON_TOP + MENU_BUTTON_ROWS * (MENU_BUTTON_HEIGHT + MENU_BUTTON_GAP);

const skyButtons=[
  {field:"time",x:363,width:180},
  {field:"weather",x:553,width:294},
] as const;

export function menuCommand(u: number, v: number, buttons: readonly string[] = MENU_BUTTONS) {
  if ((1-v)*MENU_CANVAS_HEIGHT>=15 && (1-v)*MENU_CANVAS_HEIGHT<69) {
    return skyButtons.find(b=>u*1024>=b.x && u*1024<b.x+b.width)?.field ?? null;
  }
  const col = u < .5 ? 0 : 1;
  const x = u * 1024 - 28 - col * 490;
  const y = (1 - v) * MENU_CANVAS_HEIGHT - MENU_BUTTON_TOP;
  const stride = MENU_BUTTON_HEIGHT + MENU_BUTTON_GAP;
  if (x < 0 || x >= 470 || y < 0 || y % stride >= MENU_BUTTON_HEIGHT) return null;
  return buttons[Math.floor(y / stride) * 2 + col] ?? null;
}

export function menuPosition(rig: THREE.Object3D, camera: THREE.Object3D, target: THREE.Vector3) {
  target.set(0, 0, -3).applyQuaternion(camera.quaternion).add(camera.position);
  return rig.localToWorld(target);
}

export function createXrSystem(ctx: XrContext) {
  const factory = new XRControllerModelFactory();
  const controllers: ControllerState[] = [];
  const menuCanvas = document.createElement("canvas");
  menuCanvas.width = 1024;
  menuCanvas.height = MENU_CANVAS_HEIGHT;
  const menuTexture = new THREE.CanvasTexture(menuCanvas);
  menuTexture.colorSpace = THREE.SRGBColorSpace;
  const menu = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.13 * MENU_CANVAS_HEIGHT / 1040),
    new THREE.MeshBasicMaterial({ map: menuTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
  );
  menu.renderOrder = 18;
  menu.visible = false;
  menu.name = "vr-tool-menu";
  menu.userData.ui = true;
  menu.frustumCulled = false;
  menu.rotation.set(0, 0, 0);
  ctx.scene.add(menu);
  const menuCursor = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf0c27a, transparent: true, depthTest: false, fog: false }),
  );
  menuCursor.visible = false;
  menuCursor.renderOrder = 20;
  ctx.scene.add(menuCursor);
  const menuAnchor = new THREE.Vector3();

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
  const hud=xrHud(ctx,equipHand);
  let menuOpen = false;
  const menuToggle = new MenuToggle();
  let menuMessage = "";
  const readOnly = "Shared world read-only • Moves and damage saved in this tab";
  const equipped: Record<VrHand, Weapon | null> = { left: "Gravity", right: "Gravity" };
  // The Y menu retains its shared builder controls. A hand-card selection
  // overrides just that controller, including the stick used for sculpting.
  const handTools:Partial<Record<VrHand,Tool>>={};
  function toolFor(hand:VrHand):Tool{
    if(equipped[hand] || ctx.getMode()!=="building")return "select";
    return handTools[hand]??ctx.getTool();
  }
  function equipHand(hand:VrHand,item:Weapon|Tool){
    const state=controllerFor(hand);
    if(state.handedness===hand && state.grabId)release(state,null);
    const weapon=weapons.find(w=>w===item);
    if(weapon){
      equipped[hand]=weapon;
      delete handTools[hand];
    }else{
      const other=hand==="left"?"right":"left";
      if(!equipped[other] && !handTools[other])handTools[other]=toolFor(other);
      equipped[hand]=null;
      handTools[hand]=item as Tool;
      if(item!=="select")ctx.setMode("building");
    }
  }
  let page: "main" | "departments" | "designs" | "worlds" | "weapons" | "hands" | "save" | "load" | "teleport" = "main";
  let teleportOffset = 0;
  let saves: Array<{ id: string; name: string; createdAt: string }> = [];
  let saveOffset = 0;
  let department = "", offset = 0;
  const designs = () => ctx.templates().filter(t=>t.department===department);
  let choice: Weapon | null = null;
  function buttons(): readonly string[] {
    if (page === "main") return MENU_BUTTONS;
    if (page === "worlds") return WORLD_BUTTONS;
    if (page === "teleport") {
      const places = ctx.teleportPlaces?.() ?? [];
      const labels = places.slice(teleportOffset, teleportOffset + 16).map((place) => place.name);
      if (teleportOffset > 0) labels.push("Previous");
      if (places.length > teleportOffset + 16) labels.push("More");
      if (!places.length) labels.push("No places yet");
      return [...labels, "Back", "Exit VR"];
    }
    if (page === "save") return SAVE_BUTTONS;
    if (page === "load") {
      const labels = saves.slice(saveOffset, saveOffset + 8).map((save, index) => `${saveOffset + index + 1} · ${save.name}`);
      if (saveOffset > 0) labels.push("Previous");
      if (saves.length > saveOffset + 8) labels.push("More");
      if (!saves.length) labels.push("No saves yet");
      return [...labels, "Back", "Exit VR"];
    }
    if (page === "departments") return [...new Set(ctx.templates().map(t=>t.department)),"Back","Exit VR"];
    if (page === "designs") {
      const items = designs();
      const labels = items.slice(offset,offset+18).map((t,i)=>(offset+i+1)+" · "+t.name);
      if (offset>0) labels.push("Previous");
      if (items.length>offset+18) labels.push("More");
      return [...labels,"Back","Exit VR"];
    }
    return page === "weapons" ? [...weapons, "Unequip", "Back", "Exit VR"] : ["Left", "Right", "Back", "Exit VR"];
  }
  let snapArmed = true;
  let teleportTarget: THREE.Vector3 | null = null;
  let teleportHeld = false;
  let hoverButton: string | null = null;
  let lastHoverDrawn: string | null = null;
  let lastSummary = "";
  const raycaster = new THREE.Raycaster();
  const objectHits:THREE.Intersection[]=[],panelHits:THREE.Intersection[]=[];
  // Check the rising part of the flame as well as the forward stroke.
  const plume=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,1,0),0,.22);
  const gravityRange=XR_RAY_RANGE*2;
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const scratchForward = new THREE.Vector3();
  const scratchFoot = new THREE.Vector3();
  const scratchPos = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();

  const scratchHead = new THREE.Vector3();
  const teleportHit = new THREE.Vector3();
  const rayTargets: THREE.Object3D[] = [];
  const groundHit = { object: null as THREE.Object3D | null, point: new THREE.Vector3(), distance: 0 };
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
      new THREE.SphereGeometry(0.028, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent:true }),
    );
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
      selectPending: false,
      squeezing: false,
      grabId: null,
      rotation: new THREE.Quaternion(),
      turning: false,
      gripStart: new THREE.Quaternion(),
      poseStart: new THREE.Quaternion(),
      grabDistance: 2.4,
      offset: new THREE.Vector3(),
      reach: 2.4,
      position: new THREE.Vector3(),
      models: weapons.map(weapon => weapon === "Torch" ? new TorchModel() : new WeaponModel(weapon)),
      recoil: new Recoil(),
      flashUntil: 0, reloadAt: 0,
      lastToolAt: 0,
      handedness: "none",
      lastPos: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      flick: new THREE.Vector3(),
      flickTime: 0,
      lastAim: new THREE.Vector3(),
      beam: weaponBeam(ctx.scene),
    };
    state.models.forEach(model => { model.visible = false; controller.add(model); });
    controller.addEventListener("connected", (event) => {
      const data = (event as unknown as { data?: { handedness?: string } }).data;
      if (data?.handedness === "left" || data?.handedness === "right") state.handedness = data.handedness;
    });
    controller.addEventListener("disconnected", () => {
      if (state.grabId) release(state, null);
      state.recoil.reset();
      state.lastPos.setScalar(0);
      state.velocity.setScalar(0);
      state.selectPending = state.selecting = state.squeezing = false;
      state.models.find(m=>m instanceof TorchModel)?.reset();
      state.handedness = "none";
    });
    controllers.push(state);
    const onSelectStart = () => {
      state.selectPending = state.selecting = true;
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
    const hand = controllers.find(item=>item.controller===controller)?.handedness;
    if (!hand || hand==="none") return;
    void vibrate(gamepad(hand), .35, 30);
  }

  function kick(state: ControllerState, kind: Kick) {
    const hand = state.handedness;
    if (hand === "none") return;
    const model = state.models.find(m => m.name === equipped[hand]);
    if (model instanceof WeaponModel) {
      model.activate(kind,performance.now());
      state.recoil.kick(model,kind,gamepad(hand));
    } else pulse(state.controller);
  }

  function collectRayTargets(origin: THREE.Vector3,range=XR_RAY_RANGE) {
    rayTargets.length = 0;
    const consider = (object: THREE.Object3D) => {
      const dx = object.position.x - origin.x;
      const dz = object.position.z - origin.z;
      const radius=object.userData.rayRadius ? object.userData.rayRadius*Math.max(object.scale.x,object.scale.y,object.scale.z) : 4;
      if (!withinRayRange(Math.max(0, Math.hypot(dx, dz) - radius),range)) return;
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
    const hand=controllers.find(c=>c.controller===controller)?.handedness;
    raycaster.far=hand && hand!=="none" && equipped[hand]==="Gravity" ? gravityRange : XR_RAY_RANGE;
    raycaster.set(rayOrigin, rayDir);
    objectHits.length=panelHits.length=0;
    if(menu.visible){
      raycaster.intersectObject(menu,false,panelHits);
      return {menuHit:panelHits[0]??null,hit:null,origin:rayOrigin,direction:rayDir};
    }
    const targets = collectRayTargets(rayOrigin,raycaster.far);
    if (!menu.visible && !equipped.right && toolFor("right")==="select" && controller===controllerFor("right").controller) {
      targets.push(...ctx.displaySigns());
    }
    const hits = raycaster.intersectObjects(targets,true,objectHits);
    const first = hits.find(h => targetId(h));
    const objectHit = first ? { ...first, id: targetId(first) } : null;
    // Intersect the sampled surface instead of traversing terrain for each hand/eye.
    const placing=hand && hand!=="none" && toolFor(hand)==="place";
    const ground=menu.visible ? null : ctx.raycastGround(rayOrigin.x,rayOrigin.y,rayOrigin.z,rayDir.x,rayDir.y,rayDir.z);
    let hit: { id?: string | null; object: THREE.Object3D | null; point: THREE.Vector3; distance: number } | null = placing ? null : objectHit;
    if (ground && (!hit || ground.distance < hit.distance)) {
      groundHit.point.set(ground.x, ground.y, ground.z);
      groundHit.distance = ground.distance;
      hit = groundHit;
    }
    if(!menu.visible && hand && hand!=="none" && ctx.debris &&
        (equipped[hand]==="Pulse" || equipped[hand]==="Igniter" || equipped[hand]==="Rocket Launcher")){
      const shard=raycaster.intersectObjects(ctx.debris.targets,false)[0];
      if(shard && (!hit || shard.distance<hit.distance))hit=shard;
    }
    return { menuHit: null, hit, origin: rayOrigin, direction: rayDir };
  }

  async function handleInteract(state: ControllerState) {
    if (!ctx.canWrite() && ctx.getMode() === "building") return;
    const { hit } = raycast(state.controller);
    if (!hit) return;
    const id = hit.id;
    if (!id) return;
    await ctx.playInteract(id);
  }

  const launcher = rockets(ctx);
  function worldPoint(point: THREE.Vector3) {
    const o=ctx.getOrigin();
    return new THREE.Vector3(point.x+o.x,point.y,point.z+o.z);
  }
  const flights = new Map<string,Flight>();
  const pending = new Set<string>();
  const roots = () => [ctx.objectGroup,...ctx.interactRoots()];
  let world = ctx.worldId();
  let transit:PortalGrip[]=[];
  const portalTurn=new THREE.Quaternion();
  function beginPortal() {
    if (!ctx.renderer.xr.isPresenting) return [];
    const player=ctx.getPlayer();
    portalTurn.setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI-player.yaw);
    transit=[];
    for (const c of controllers) {
      if (!c.grabId || c.handedness==="none" || equipped[c.handedness]!=="Gravity") continue;
      // Rotate the whole grip around the player, including the offset from
      // the surface to the pivot, when arrival changes the rig heading.
      const offset=c.position.clone().sub(new THREE.Vector3(player.x,player.y,player.z)).applyQuaternion(portalTurn);
      const {x,y,z,w}=portalTurn.clone().multiply(c.rotation);
      transit.push({id:c.grabId,offset:{x:offset.x,y:offset.y,z:offset.z},rotation:{x,y,z,w}});
    }
    return transit;
  }
  function endPortal() { transit=[]; }

  function resetWorld(keep:PortalGrip[]) {
    world=ctx.worldId();
    pending.clear();
    torches.forEach(t=>t.reset());
    flights.clear();
    launcher.clear();
    for (const c of controllers) {
      c.beam.clear();
      c.recoil.reset();
      c.turning=false;
      c.flick.setScalar(0);
      c.flickTime=0;
      c.velocity.setScalar(0);
      c.lastPos.copy(c.controller.position);
      c.lastAim.set(0,0,-.65).applyQuaternion(c.controller.quaternion).add(c.controller.position);
      if (!keep.some(g=>g.id===c.grabId)) c.grabId=null;
    }
  }
  function movePreview(id: string, position: THREE.Vector3, rotation: THREE.Quaternion) {
    return preview(roots(),id,position,rotation) || (id.startsWith("veg:") && ctx.unloadedInstance(id,position));
  }

  function trigger(hand: VrHand) {
    const state = controllerFor(hand);
    const {hit, direction, origin} = raycast(state.controller);
    const id = hit?.id;
    const weapon = equipped[hand];
    if (state.handedness !== hand) return;
    if (weapon==="Torch") {
      state.models.find(m=>m instanceof TorchModel)?.startThrust();
      return;
    }
    const pickup = pressed(hand, "squeeze") || weapon === "Gravity";
    if (weapon && pickup) {
      ctx.effect("gravity", worldPoint(origin));
      state.flashUntil = performance.now() + 140;
    }
    const tool=toolFor(hand);
    if (!weapon && ctx.getMode() === "building" && tool !== "select") {
      const placing=tool==="place";
      const ground = placing ? null : ctx.raycastGround(origin.x, origin.y, origin.z, direction.x, direction.y, direction.z);
      const aim = placing ? hit?.point : terrainAim(hit && !hit.id ? hit.point : null, ground ? aimPoint.set(ground.x, ground.y, ground.z) : hit?.point ?? null);
      if (!aim) return;
      pulse(state.controller);
      if (tool === "raise" || tool === "carve") return;
      if (tool === "speak") ctx.setSpeakPoint(worldPoint(aim));
      else void ctx.applyTool(aim.clone(),false,undefined,undefined,tool).catch(() => {
        menuMessage = "Edit failed • Check your connection and edit access";
        drawMenu();
      });
      return;
    }
    if (weapon === "Rocket Launcher" && !pickup) {
      const now=performance.now();
      if(now<state.reloadAt) return;
      launcher.fire(origin,direction);
      state.reloadAt=now+RELOAD_MS;
      ctx.effect("launch",worldPoint(origin));
      kick(state, weapon);
      return;
    }
    if ((weapon === "Pulse" || weapon === "Igniter") && !pickup) {
      ctx.effect(weapon === "Pulse" ? "pulse" : "ignite", worldPoint(origin));
      state.flashUntil = performance.now() + 140;
      kick(state, weapon);
      state.beam.fire(worldPoint(origin), direction, hit?.distance ?? 14, weapon === "Igniter");
      if(hit?.object && !id)ctx.debris?.strike(hit.object,direction,ctx.getOrigin(),weapon==="Pulse"?6:4);
      if (id) void ctx.applyForce(id, weapon === "Pulse" ? "blast" : "heat", weapon === "Pulse" ? 65 : 48, direction.clone(),worldPoint(hit.point));
      return;
    }
    if (!id || pending.has(id) || controllers.some(c=>c.grabId===id)) return;
    if (!weapon && id.startsWith("exhibit-") && tool==="select") {
      ctx.setSelectedId(id);
      pulse(state.controller);
      return;
    }
    const startGrab = (grabId: string) => {
      state.rotation.copy(flights.get(grabId)?.rotation ?? ctx.rotationFor(grabId));
      state.turning = false;
      flights.delete(grabId);
      state.grabId = grabId;
      kick(state, "Gravity");
      ctx.setSelectedId(grabId);
      state.reach = hit.distance;
      state.grabDistance = hit.distance;
      state.offset.copy(grabOffset(roots(),grabId,hit.point,weapon==="Gravity"));
      const base = ctx.getOrigin();
      state.position.set(origin.x+base.x,origin.y,origin.z+base.z).addScaledVector(direction,state.grabDistance).add(state.offset);
      state.velocity.setScalar(0);
      state.flick.setScalar(0);
      state.flickTime = 0;
      state.lastAim.set(0,0,-.65).applyQuaternion(state.controller.quaternion).add(state.controller.position);
    };
    if (ctx.takeMallCopy && id.startsWith("exhibit-")) {
      pending.add(id);
      void ctx.takeMallCopy(id).then((copyId) => startGrab(copyId || id)).catch(() => startGrab(id)).finally(() => pending.delete(id));
      return;
    }
    startGrab(id);
  }

  async function settle(id: string, position: THREE.Vector3, rotation: THREE.Quaternion,supported:boolean,supportId="", speed=0) {
    pending.add(id);
    try {
      if(supported)await ctx.commitMove(id,position.clone(),rotation,true,supportId);
      else await ctx.commitMove(id,position.clone(),rotation,false,"",speed);
    } catch (error) {
      console.error("VR move failed",error);
      await ctx.refresh();
    } finally {
      pending.delete(id);
    }
  }

  function release(state: ControllerState, velocity: THREE.Vector3 | null) {
    const id = state.grabId;
    state.grabId = null;
    if (id) state.lastToolAt = performance.now();
    if (!id || world !== ctx.worldId()) return;
    state.turning = false;
    state.beam.clear();
    if (velocity) {
      ctx.effect("launch", state.position);
      kick(state, "launch");
    }
    const origin=ctx.getOrigin();
    const pivot=state.position.clone();
    pivot.x-=origin.x;
    pivot.z-=origin.z;
    const bounds=bodyBounds(roots(),id,pivot,state.rotation);
    flights.set(id,new Flight(state.position.clone(),state.rotation.clone(),velocity,bounds));
  }

  function rotationTarget(hand: VrHand) {
    const other = hand === "left" ? "right" : "left";
    const holder = controllerFor(other);
    if (equipped[hand] !== "Gravity" || equipped[other] !== "Gravity" ||
        controllerFor(hand).grabId || holder.handedness !== other || !holder.grabId) return null;
    return holder;
  }

  const upright=new THREE.Quaternion(),flightPoint=new THREE.Vector3(),aimPoint=new THREE.Vector3();
  const wrist = new THREE.Quaternion();
  function rotateHeld() {
    for (const holder of controllers) {
      if (!holder.grabId) continue;
      const free = holder.handedness === "left" ? "right" : "left";
      const helper = controllerFor(free);
      if (helper.handedness !== free || rotationTarget(free) !== holder || !pressed(free,"squeeze")) {
        holder.turning = false;
        continue;
      }
      // Apply the wrist delta in world axes. Regripping starts from the
      // current pose, so the player can turn through any angle in stages.
      wrist.multiplyQuaternions(ctx.xrRig.quaternion,helper.controller.quaternion);
      if (!holder.turning) {
        holder.gripStart.copy(wrist).invert();
        holder.poseStart.copy(holder.rotation);
        holder.turning = true;
        pulse(helper.controller);
      }
      holder.rotation.copy(wrist).multiply(holder.gripStart).multiply(holder.poseStart).normalize();
    }
  }

  function advanceFlights(dt: number) {
    if(!flights.size)return;
    const origin=ctx.getOrigin(),groups=roots();
    for(const group of groups)group.updateWorldMatrix(true,true);
    for(const [id,flight] of flights){
      const {position,velocity,rotation,center}=flight;
      const solids=nearbySolids(groups,id,origin,flight,dt);
      const impact=(other:string,speed:number)=>{
        const downward=velocity.y<-1.2 && Math.abs(velocity.y)>=Math.hypot(velocity.x,velocity.z);
        if (downward) void ctx.applyForce(other,"crush",speed,velocity.clone().normalize(),center.clone(),id);
        else void ctx.applyForce(other,"throw",Math.min(160,speed*5),velocity.clone().normalize(),center.clone());
      };
      let resting=false;
      const steps=Math.max(1,Math.ceil(dt*120));
      for(let i=0;i<steps && !resting;i++)resting=flight.step(dt/steps,ctx.groundY,solids,impact);
      const alien = id===runnerId || ctx.objectName?.(id)?.toLowerCase().includes("alien") || ctx.objectName?.(id)?.toLowerCase().includes("grey");
      if (resting && alien && Math.abs(rotation.x)+Math.abs(rotation.z)>0.18) {
        flight.velocity.y = Math.max(flight.velocity.y, 3.4);
        rotation.rotateTowards(upright, 0.35);
        resting = false;
      }
      if (resting && flight.supported && flight.supportId) {
        const support = groups.flatMap(group=>group.children).find(child=>child.userData.objectId===flight.supportId);
        const falling = groups.flatMap(group=>group.children).find(child=>child.userData.objectId===id);
        if (support && falling) {
          support.updateWorldMatrix(true,true);
          falling.updateWorldMatrix(true,true);
          falling.position.set(position.x-origin.x, position.y, position.z-origin.z);
          seatOnMesh(falling, support);
          position.y = falling.position.y;
        }
      }
      const live=movePreview(id,flightPoint.set(position.x-origin.x,position.y,position.z-origin.z),rotation);
      if (!live || resting) {
        flights.delete(id);
        if (live) void settle(id,position,rotation,flight.supported,flight.supportId, Math.hypot(flight.velocity.x, flight.velocity.y, flight.velocity.z));
      }
    }
  }

  async function pressMenu(button: string) {
    menuMessage = "";
    if (button==="time" || button==="weather") {
      ctx.changeSky(button);
      drawMenu();
      return;
    }
    if (button === "Exit VR") {
      await ctx.renderer.xr.getSession()?.end();
      return;
    }
    if (button === "Teleport") {
      page = "teleport";
      teleportOffset = 0;
      menuMessage = "Choose a place";
    }
    else if (page === "teleport") {
      if (button === "More") teleportOffset += 16;
      else if (button === "Previous") teleportOffset = Math.max(0, teleportOffset - 16);
      else if (button === "Back") page = "main";
      else if (button !== "No places yet" && button !== "Exit VR") {
        const place = (ctx.teleportPlaces?.() ?? []).find((item) => item.name === button);
        if (place) {
          ctx.teleportToPlace?.(place.id);
          menuMessage = "Arrived at " + place.name;
        }
      }
    }
    else if (button === "Worlds") page = "worlds";
    else if (button === "Weapons") page = "weapons";
    else if (button === "Save") {
      page = "save";
      menuMessage = "Loading slots…";
      drawMenu();
      try {
        saves = await ctx.listSaves();
        menuMessage = "Save this world";
      } catch (error) {
        saves = [];
        menuMessage = error instanceof Error ? error.message : "Could not load saves";
      }
    }
    else if (button === "Load") {
      page = "load";
      saveOffset = 0;
      menuMessage = "Loading saves…";
      drawMenu();
      try {
        saves = await ctx.listSaves();
        menuMessage = saves.length ? "Choose a save to restore" : "No saves yet";
      } catch (error) {
        saves = [];
        menuMessage = error instanceof Error ? error.message : "Could not load saves";
      }
    }
    else if (button === "HUD") hud.toggle();
    else if (button === "Headlamp") {
      ctx.toggleHeadlamp?.();
      menuMessage = ctx.headlampOn?.() ? "Headlamp on" : "Headlamp off";
    }
    else if (button === "Wireframe") {
      ctx.toggleWireframe?.();
      menuMessage = ctx.wireframeOn?.() ? "Wireframe on" : "Wireframe off";
    }
    else if (button === "Back") {
      page = page==="hands" ? "weapons" : page==="designs" ? "departments" : page==="departments" ? "worlds" : "main";
    } else if (button === "Browse Designs") page="departments";
    else if (page === "save") {
      const slot = button === "Save now" ? "" : button;
      const name = slot || `Save ${new Date().toLocaleString()}`;
      menuMessage = "Saving…";
      drawMenu();
      await ctx.saveWorld(name, Boolean(slot));
      saves = await ctx.listSaves();
      menuMessage = slot ? `Saved to ${slot}` : "Game saved";
    } else if (page === "load") {
      if (button === "More") saveOffset += 8;
      else if (button === "Previous") saveOffset = Math.max(0, saveOffset - 8);
      else if (button === "No saves yet") menuMessage = "No saves yet";
      else {
        const save = saves[parseInt(button, 10) - 1];
        if (save) {
          menuMessage = "Restoring…";
          drawMenu();
          await ctx.loadSave(save.id);
          menuMessage = `Restored ${save.name}`;
          page = "main";
        }
      }
    }
    else if (page==="departments") {
      department=button;
      offset=0;
      page="designs";
    } else if (page==="designs") {
      if (button==="More") offset+=18;
      else if (button==="Previous") offset=Math.max(0,offset-18);
      else {
        const item=designs()[parseInt(button,10)-1];
        if (item) {
          ctx.setTemplateId(item.id);
          menuMessage=item.name+" selected • Choose Place to make a copy";
          page="main";
        }
      }
    }
    else if (page === "weapons") {
      choice = weapons.find(w => w === button) ?? null;
      page = "hands";
    } else if (button === "Left" || button === "Right") {
      const target=button==="Left"?"left":"right";
      delete handTools[target];
      equipped[target]=choice;
      page = "main";
      menuOpen = false;
    } else if (button === "Building" || button === "Playing") {
      ctx.setMode(button === "Building" ? "building" : "playing");
      menuMessage = button + " mode selected";
    } else if (["Select", "Place", "Raise/Lower", "Lower", "Carve", "Paint", "Water", "Speak"].includes(button)) {
      delete handTools.left;delete handTools.right;
      ctx.setTool((button === "Raise/Lower" ? "raise" : button.toLowerCase()) as Tool);
      if (button !== "Select") {
        ctx.setMode("building");
        equipped.left = null;
        equipped.right = null;
      } else equipped.right = null;
      menuMessage = toolHint(button.toLowerCase(), "vr");
      if (button !== "Select") menuOpen = false;
      showToolHint();
    } else if (button === "◀ Template" || button === "Template ▶") {
      const templates = ctx.templates();
      const index = Math.max(0, templates.findIndex(item => item.id === ctx.getTemplateId()));
      const next = templates[(index + (button === "Template ▶" ? 1 : templates.length - 1)) % templates.length];
      if (next) ctx.setTemplateId(next.id);
      menuMessage = next ? "Template • " + next.name : "No templates available";
    } else if (button === "◀ Paint" || button === "Paint ▶") {
      const paints = ctx.paints();
      const index = Math.max(0, paints.indexOf(ctx.getPaint()));
      const next = paints[(index + (button === "Paint ▶" ? 1 : paints.length - 1)) % paints.length];
      if (next) ctx.setPaint(next);
      menuMessage = next ? "Paint • " + next : "No paints available";
    } else if (button === "Grid Snap") {
      ctx.toggleSnap();
      menuMessage = ctx.snapGrid() ? "Grid snap on" : "Grid snap off";
    } else if (page==="worlds") {
      const travel = travelCommand(button,ctx);
      if (!travel) return;
      menuMessage = "Travelling…";
      drawMenu();
      await travel();
      page="main";
      menuOpen=false;
    } else if ((button === "Duplicate" || button === "Delete") && !ctx.selectedId()) {
      menuMessage = "Grab an object to select it first";
    } else if ((button === "Undo" || button === "Redo") && !ctx.canWrite()) {
      menuMessage = readOnly;
    } else {
      const commands: Record<string, () => Promise<void>> = {
        Duplicate: ctx.duplicateSelected, Delete: ctx.deleteSelected,
        Undo: ctx.undo, Redo: ctx.redo,
      };
      menuMessage = button + "…";
      drawMenu();
      await commands[button]();
      if (menuMessage === button + "…") menuMessage = button + " complete";
    }
    drawMenu();
  }

  let statusKey="", statusTimer=0;
  function drawMenu(status=ctx.menuStatus()) {
    statusKey=JSON.stringify(status);
    statusTimer=0;
    const g = menuCanvas.getContext("2d")!;
    g.clearRect(0, 0, menuCanvas.width, menuCanvas.height);
    g.fillStyle = "rgba(12,16,22,0.82)";
    g.fillRect(0, 0, menuCanvas.width, menuCanvas.height);
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.strokeRect(8, 8, menuCanvas.width - 16, menuCanvas.height - 16);
    buttons().forEach((label, index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = 28 + col * 490;
      const y = MENU_BUTTON_TOP + row * (MENU_BUTTON_HEIGHT + MENU_BUTTON_GAP);
      const active =
        (label === "Raise/Lower" ? "raise" : label.toLowerCase()) === ctx.getTool() ||
        label === (ctx.getMode() === "building" ? "Building" : "Playing") ||
        (label === "Grid Snap" && ctx.snapGrid()) ||
        (label === "HUD" && hud.enabled()) ||
        (label === "Headlamp" && Boolean(ctx.headlampOn?.())) ||
        (label === "Wireframe" && Boolean(ctx.wireframeOn?.()));
      const usedSlot = page === "save" && /^Slot [123]$/.test(label) && Boolean(slotSave(saves, label));
      const emptySlot = page === "save" && /^Slot [123]$/.test(label) && !slotSave(saves, label);
      g.fillStyle = label === hoverButton ? "#976021" : label === "Exit VR" ? "#993948" : usedSlot || active ? "rgba(143,224,194,0.28)" : emptySlot ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.08)";
      g.fillRect(x, y, 470, MENU_BUTTON_HEIGHT);
      g.fillStyle = emptySlot ? "#c5ced8" : "#f4f7fb";
      g.font = "30px Inter, sans-serif";
      const text =
        label === "◀ Template" || label === "Template ▶"
          ? `${label} ${ctx.templates().find((item) => item.id === ctx.getTemplateId())?.name ?? ""}`
          : label === "◀ Paint" || label === "Paint ▶"
            ? `${label} ${ctx.getPaint()}`
            : page === "save" && /^Slot [123]$/.test(label)
              ? slotLabel(label, slotSave(saves, label))
              : label === "HUD" ? (hud.enabled() ? "HUD On" : "HUD Off")
              : label === "Headlamp"
                ? `Headlamp: ${ctx.headlampOn?.() ? "On" : "Off"}`
              : label === "Wireframe"
                ? `Wireframe: ${ctx.wireframeOn?.() ? "On" : "Off"}`
              : label;
      g.fillText(active ? "✓ " + text : text, x + 18, y + 38, 434);
    });
    if (page === "worlds") {
      g.fillStyle = "#9fffe1";
      g.font = "32px sans-serif";
      g.fillText("Choose a world above to travel to its spawn.",46,406);
      g.fillText("Walk through the portal to bring held objects.",46,456);
    } else if (page === "weapons" || page === "hands") {
      g.fillStyle = "#9fffe1";
      g.font = "bold 40px sans-serif";
      g.fillText(page === "hands" ? (choice ?? "Unequip")+" • Choose hand" : "Weapons",46,378);
      g.font = "30px sans-serif";
      ["Gravity  •  Free grip rotates, carrying grip launches", "Pulse  •  Fire a kinetic blast", "Igniter  •  Heat a target", "Rocket Launcher  •  One shot every 0.5 seconds", "Torch  •  Hold trigger to extend and ignite on contact", "Unequip  •  Return to bare-hand pickup",
       "Left   /   "+(equipped.left ?? "Bare")+"                  Right   /   "+(equipped.right ?? "Bare")].forEach((line,i)=>g.fillText(line,46,426+i*54));
    }
    const summary = vrBindingSummary(vrConfig);
    lastSummary = summary.join("|");
    const statusTop = MENU_BUTTON_AREA + 8;
    g.fillStyle = "rgba(143,224,194,0.16)";
    g.fillRect(28, statusTop, 968, 78);
    g.fillStyle = "#d7efe6";
    g.font = "26px Inter, sans-serif";
    const toolLine = ctx.getMode() === "building" ? toolHint(ctx.getTool(), "vr") : "";
    const banner = menuMessage || toolLine || (ctx.canWrite() ? "Live controller bindings" : readOnly);
    wrapMenuText(g, banner, 46, statusTop + 32, 930, 2, 28);
    if (page === "save" || page === "load") {
      g.fillStyle = "#9fffe1";
      g.font = "28px sans-serif";
      g.fillText(page === "save" ? "Save this world. Slots replace the previous slot save." : "Newest saves are listed first.", 46, statusTop + 112, 930);
    }
    g.fillStyle = "#f4f7fb";
    g.font = "24px Inter, sans-serif";
    summary.forEach((line, index) => {
      g.fillText(line, 46, statusTop + 148 + index * 28);
    });
    g.fillStyle = "#163137";
    g.fillRect(28, 15, 968, 54);
    g.fillStyle = "#aaf7df";
    g.font = "bold 33px Inter, sans-serif";
    g.fillText(status.location,44,53,302);
    for (const {field,x,width} of skyButtons) {
      const clock=field==="time";
      g.fillStyle=hoverButton===field ? "#976021" : "#294852";
      g.fillRect(x,15,width,54);
      g.save();
      g.translate(x+28,42);
      g.strokeStyle=clock ? "#ffda94" : "#a5e6ff";
      g.lineWidth=3;
      g.lineCap="round";
      g.beginPath();
      if (clock) {
        g.arc(0,0,16,0,Math.PI*2);
        g.moveTo(0,-10); g.lineTo(0,0); g.lineTo(7,4);
      } else {
        g.moveTo(-10,10);
        g.bezierCurveTo(-22,10,-22,-5,-12,-5);
        g.bezierCurveTo(-10,-18,8,-18,10,-5);
        g.bezierCurveTo(22,-5,22,10,10,10);
        g.closePath();
      }
      g.stroke();
      g.restore();
      g.fillStyle=clock ? "#ffe1a4" : "#f4f7fb";
      g.font=clock ? "bold 33px Inter, sans-serif" : "30px Inter, sans-serif";
      g.fillText(status[field],x+55,53,width-64);
    }
    g.fillStyle = "#b4c6ce";
    g.font = "24px Inter, sans-serif";
    g.fillText(`v${APP_VERSION}`,858,51,127);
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
  let xrFall = 0;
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
    g.fillText("Trigger grab/fire · Y menu", 24, 128);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    sprite.scale.set(0.46, 0.14, 1);
    sprite.position.set(-0.18, 1.15, -0.45);
    sprite.visible = false;
    sprite.userData.canvas = canvas;
    sprite.userData.texture = texture;
    return sprite;
  }

  function showToolHint() {
    const canvas = hint.userData.canvas as HTMLCanvasElement | undefined;
    const texture = hint.userData.texture as THREE.CanvasTexture | undefined;
    const g = canvas?.getContext("2d");
    if (!canvas || !texture || !g) return;
    g.fillStyle = "rgba(12,16,22,0.78)";
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = "#f4f7fb";
    g.font = "22px sans-serif";
    const line = toolHint(ctx.getTool(), "vr");
    g.fillText(line.slice(0, 42), 18, 58);
    g.fillText(line.slice(42, 84), 18, 92);
    g.fillText("Y opens the menu", 18, 126);
    texture.needsUpdate = true;
  }

  function headsetLocal() {
    const cam = ctx.renderer.xr.getCamera();
    // The XR camera pose is in reference space. The rig carries that space into the scene.
    return { x: cam.position.x, y: cam.position.y, z: cam.position.z };
  }

  function headsetWorld() {
    const head = headsetLocal();
    const scene = new THREE.Vector3(head.x, head.y, head.z);
    ctx.xrRig.localToWorld(scene);
    return scene;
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

  function handSlot(hand: VrHand): number {
    return hand === "left" ? 0 : 8;
  }

  function actionFor(hand: VrHand, input: VrButtonInput): VrAction {
    if (input === "trigger" && (equipped[hand] || handTools[hand] || menuOpen)) return "interact_select";
    if (hand === "left" && (input === "a_button" || input === "b_button")) return "none";
    if (hand === "right" && (input === "x_button" || input === "y_button")) return "none";
    return vrConfig[hand][input];
  }

  function readButtons(hand: VrHand, pad: Gamepad | null) {
    const slot = handSlot(hand);
    for (let i = 0; i < VR_BUTTON_INPUTS.length; i++) {
      const input = VR_BUTTON_INPUTS[i];
      heldPrev[slot + i] = heldNow[slot + i];
      const index = VR_INPUT_INDEX[input];
      let down = buttonPressed(pad?.buttons, index);
      if (input === "squeeze") {
        const state = controllerFor(hand);
        down ||= state.handedness === hand && state.squeezing;
      }
      if (input === "trigger") {
        // Merge WebXR select events and the analog index trigger into one edge.
        const state = controllerFor(hand);
        const value = pad?.buttons[index]?.value ?? 0;
        down ||= value >= (heldPrev[slot + i] ? 0.25 : 0.6);
        if (state.handedness === hand) {
          down ||= state.selecting || state.selectPending;
          state.selectPending = false;
        }
      }
      heldNow[slot + i] = down ? 1 : 0;
    }
  }

  function pressed(hand: VrHand, input: VrButtonInput): boolean {
    return heldNow[handSlot(hand) + VR_BUTTON_INPUTS.indexOf(input)] === 1;
  }

  function justPressed(hand: VrHand, input: VrButtonInput): boolean {
    const index = handSlot(hand) + VR_BUTTON_INPUTS.indexOf(input);
    return heldNow[index] === 1 && heldPrev[index] === 0;
  }

  let heldActionHand: VrHand | null = null;

  function findHeld(action: VrAction): boolean {
    heldActionHand = null;
    for (let h = 0; h < 2; h++) {
      const hand: VrHand = h === 0 ? "left" : "right";
      for (let i = 0; i < VR_BUTTON_INPUTS.length; i++) {
        const input = VR_BUTTON_INPUTS[i];
        if (input==="trigger" && hud.busy(hand)) continue;
        if (actionFor(hand, input) === action && heldNow[handSlot(hand) + i] === 1) {
          heldActionHand = hand;
          return true;
        }
      }
    }
    return false;
  }

  function adjustingReach(hand:VrHand) {
    return !!controllerFor(hand).grabId && (vrConfig[hand].thumbstick!=="move" || pressed(hand,"thumbstick_press"));
  }

  const sculptAtMs={left:0,right:0};
  let sculptStroke = false;
  function sculptWithStick(hand:VrHand,pad: Gamepad | null, dt: number) {
    const tool=toolFor(hand);
    if(!pad || menuOpen || (tool!=="raise" && tool!=="carve"))return false;
    if(hand==="left" && !handTools.left)return false;
    if(!pressed(hand,"trigger"))return false;
    const stick = stickAxes(pad.axes);
    if (Math.abs(stick.y) < 0.18) return true;
    const state=controllerFor(hand);
    const { hit, origin, direction } = raycast(state.controller);
    const ground = ctx.raycastGround(origin.x, origin.y, origin.z, direction.x, direction.y, direction.z);
    const aim = terrainAim(hit && !hit.id ? hit.point : null, ground ? aimPoint.set(ground.x, ground.y, ground.z) : hit?.point ?? null);
    if (!aim) return false;
    const now = performance.now();
    if (now - sculptAtMs[hand] > 70) {
      sculptAtMs[hand] = now;
      // Quest stick Y is negative when pushed forward.
      const amount = Math.min(0.55, Math.abs(stick.y) * dt * 2.4);
      void ctx.applyTool(aim.clone(), true, stick.y < 0 ? amount : -amount, { dx: direction.x, dy: direction.y, dz: direction.z },tool).catch(() => undefined);
    }
    return true;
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
      const player=ctx.getPlayer();
      if(ctx.blockedAt?.(player.x+move.x*speed,player.y,player.z+move.z*speed))return;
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
    const id = hit?.id;
    if (id) {
      void ctx.applyForce(id, "blast", 42, rayDir.clone(),worldPoint(hit.point));
      return;
    }
    if (!hit || (hit.object && ctx.debris?.strike(hit.object,rayDir,ctx.getOrigin()))) return;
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

  function handLabel(hand:VrHand){
    const tool=toolFor(hand);
    const toolName=tool==="select"?"Bare":tool==="raise"?"Raise / Lower":tool[0].toUpperCase()+tool.slice(1);
    const item=equipped[hand]??toolName;
    const id=controllerFor(hand).grabId;
    if(!id || !hud.enabled())return item;
    const name=ctx.objectName?.(id) ?? (id.startsWith("veg:")?id.split(":")[1]:"Object");
    return item+" · "+name;
  }

  function update(dt: number) {
    const presenting = ctx.renderer.xr.isPresenting;
    // Freeze grip simulation while the server commits both saves. A release
    // during loading is processed against the destination on the next frame.
    if (transit.length) return;
    if (world !== ctx.worldId()) resetWorld([]);
    if (presenting) launcher.tick(dt,collectRayTargets);
    else launcher.clear();
    advanceFlights(dt);
    if (!presenting) {
      menuToggle.reset();
      menuOpen = menu.visible = menuCursor.visible = false;
    }
    const leftTool=toolFor("left"),rightTool=toolFor("right");
    const place=leftTool==="place" || rightTool==="place";
    const carve=leftTool==="carve" || rightTool==="carve";
    const panelTool=place || carve;
    const buildingHint=!panelTool && presenting && !menuOpen && !handTools.left && !handTools.right &&
      (leftTool!=="select" || rightTool!=="select");
    if (buildingHint) showToolHint();
    hint.visible = presenting && !panelTool && (buildingHint || performance.now() < hintUntil);
    if (!presenting) {
      hud.root.visible=false;
      controllers.forEach(c => c.beam.clear());
      hintUntil = 0;
      controllers.forEach((item) => {
        if (item.grabId) release(item,null);
        item.recoil.reset();
        item.models.forEach(m=>{ if (m instanceof TorchModel) m.reset(); m.visible=false; });
        item.reticle.visible = false;
        item.ray.visible = false;
      });
      teleportLine.visible = false;
      teleportRing.visible = false;
      return;
    }
    if (hintUntil === 0) hintUntil = performance.now() + 8000;

    const leftPad = gamepad("left");
    const rightPad = gamepad("right");
    readButtons("left", leftPad);
    readButtons("right", rightPad);
    hud.begin(menuOpen,place,carve,handLabel("left"),handLabel("right"));
    for(const hand of ["left","right"] as const){
      const state=controllerFor(hand),pad=hand==="left"?leftPad:rightPad;
      hud.aim(hand,state.handedness===hand && !state.grabId ? state.controller:null,
        stickAxes(pad?.axes??[]).y,pressed(hand,"trigger"),justPressed(hand,"trigger"));
      if(hud.hits[hand] && justPressed(hand,"trigger")){
        pulse(state.controller);
        if(menuOpen)drawMenu();
      }
    }
    hud.draw();
    rotateHeld();
    for (const state of controllers) {
      // Use tracking-space displacement to exclude teleport, walking and snap turns.
      const local = state.controller.position;
      if (state.lastPos.lengthSq() && dt>0) state.velocity.lerp(scratchPos.copy(local).sub(state.lastPos).multiplyScalar(1/dt),.45);
      state.lastPos.copy(local);
      const hand = state.handedness;
      if (hand === "none" || !state.grabId) continue;
      const stick = stickAxes(gamepad(hand)?.axes ?? []);
      if (adjustingReach(hand) && stick.y) state.grabDistance = THREE.MathUtils.clamp(state.grabDistance-stick.y*dt*6,.1,equipped[hand]==="Gravity"?gravityRange:XR_RAY_RANGE);
      // A rolling 90 ms peak keeps the flick through trigger release latency.
      // Include the wrist rotation at the end of a short virtual lever.
      const aim = scratchPos.set(0,0,-.65).applyQuaternion(state.controller.quaternion).add(local);
      const motion = scratchDir.copy(aim).sub(state.lastAim);
      state.lastAim.copy(aim);
      state.flickTime -= dt;
      if (dt > 0 && motion.lengthSq() < .25) {
        motion.multiplyScalar(1/dt);
        if (state.velocity.lengthSq() > motion.lengthSq()) motion.copy(state.velocity);
        if (state.flickTime <= 0 || motion.lengthSq() >= state.flick.lengthSq()) {
          state.flick.copy(motion);
          state.flickTime = .09;
        }
      }
      if (!pressed(hand,"trigger")) release(state, launchVelocity(state.flick,ctx.xrRig.quaternion));
    }
    const leftStroke=!hud.busy("left") && sculptWithStick("left",leftPad,dt);
    const rightStroke=!hud.busy("right") && sculptWithStick("right",rightPad,dt);
    if (!leftStroke && !hud.busy("left") && !hud.scrolling.left && !adjustingReach("left")) applyStick("left", leftPad, dt);
    const sculpting=leftStroke || rightStroke;
    if (!sculpting && sculptStroke) {
      sculptStroke = false;
      void ctx.flushSculpt?.();
    }
    if (sculpting) sculptStroke = true;
    if (!rightStroke && !hud.busy("right") && !hud.scrolling.right && !adjustingReach("right")) applyStick("right", rightPad, dt);
    if ((!leftPad && !rightPad) || (hud.busy("left") && vrConfig.left.thumbstick==="move") || (hud.busy("right") && vrConfig.right.thumbstick==="move")) ctx.setVignette(false);
    else if (vrConfig.left.thumbstick !== "move" && vrConfig.right.thumbstick !== "move") ctx.setVignette(false);

    for (let h = 0; h < 2; h++) {
      const hand: VrHand = h === 0 ? "left" : "right";
      for (let i = 0; i < VR_BUTTON_INPUTS.length; i++) {
        const input = VR_BUTTON_INPUTS[i];
        const action = actionFor(hand, input);
        if ((menuOpen || hud.busy(hand)) && input === "trigger") continue;
        if (input === "squeeze" && rotationTarget(hand)) continue;
        if (action === "toggle_menu" && hand === "left" && input === "y_button") {
          if (!leftPad) menuToggle.reset();
          else if (menuToggle.press(menuButtonDown(leftPad.buttons[5]), performance.now())) {
            menuOpen = !menuOpen;
            menuMessage = "";
            page = "main";
            if (menuOpen) controllers.forEach(c=>release(c,null));
            drawMenu();
          }
        }
        if (!menuOpen && ctx.canWrite() && action === "destroy_impulse" && justPressed(hand, input)) destroyAimed(hand);
        if (action === "reset_ground" && justPressed(hand, input)) {
          jumpOffset = 0;
          jumpVel = 0;
          const player = ctx.getPlayer();
          const originNow = ctx.getOrigin();
          landOn(player.x - originNow.x, player.z - originNow.z);
        }
        if (action === "interact_select" && justPressed(hand, input)) {
          const state = controllerFor(hand);
          if (menuOpen) continue;
          if (input === "trigger") trigger(hand);
          else if (input === "squeeze" && state.grabId) {
            const dir = new THREE.Vector3(0,0,-1).transformDirection(state.controller.matrixWorld);
            release(state,dir.multiplyScalar(equipped[hand] === "Gravity" ? 24 : 16));
          } else if (ctx.canWrite() && !(input === "squeeze" && equipped[hand] && equipped[hand] !== "Gravity")) void handleInteract(state);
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
    const foot = headsetWorld();
    const previous = ctx.getPlayer();
    const stepped = stableWorldStep(previous, { x: foot.x + origin.x, y: previous.y, z: foot.z + origin.z });
    if (stepped.rejected) {
      const head = headsetLocal();
      const back = teleportRigXZ(previous.x - origin.x, previous.z - origin.z, head.x, head.z, ctx.xrRig.rotation.y);
      ctx.xrRig.position.x = back.x;
      ctx.xrRig.position.z = back.z;
    }
    const worldX = stepped.rejected ? previous.x : stepped.x;
    const worldZ = stepped.rejected ? previous.z : stepped.z;
    const ground = ctx.groundY(worldX, worldZ);
    if (!Number.isFinite(ground)) {
      ctx.setPlayer({ x: previous.x, z: previous.z, y: previous.y });
      return;
    }
    const desktopLift = ctx.camera.position.y > 3 ? ctx.camera.position.y : 0;
    const feet = ctx.getPlayer().y;
    if (feet > ground + 0.03 && jumpOffset === 0) {
      xrFall = xrFall - 9.81 * dt;
      const next = Math.max(ground, feet + xrFall * dt);
      if (next <= ground) xrFall = 0;
      ctx.xrRig.position.y = groundedRigY(next, 0, ctx.localFloor(), desktopLift);
      ctx.setPlayer({ x: worldX, z: worldZ, y: next, yaw: ctx.getPlayer().yaw });
    } else {
      xrFall = 0;
      ctx.xrRig.position.y = groundedRigY(ground, jumpOffset, ctx.localFloor(), desktopLift);
      ctx.setPlayer({ x: worldX, z: worldZ, y: ground + jumpOffset, yaw: ctx.getPlayer().yaw });
    }
    ctx.xrRig.rotation.y = ctx.getPlayer().yaw;
    ctx.xrRig.updateMatrixWorld(true);

    menuCursor.visible = false;
    // Placement runs only while the menu is already open. Snap-back never opens it.
    if (menuShouldShow(menuOpen) && !menu.visible) {
      const xrCam = ctx.renderer.xr.getCamera();
      menuPosition(ctx.xrRig, xrCam, menu.position);
      menuAnchor.copy(menu.position);
      menuAnchor.x += origin.x;
      menuAnchor.z += origin.z;
      scratchHead.copy(xrCam.position);
      ctx.xrRig.localToWorld(scratchHead);
      scratchDir.copy(scratchHead).sub(menu.position);
      const facing = menuFaceAngles(scratchDir.x, scratchDir.y, scratchDir.z);
      menu.rotation.order = "YXZ";
      menu.rotation.y = facing.yaw;
      menu.rotation.x = facing.pitch;
      menu.rotation.z = 0;
    }
    menu.visible = menuShouldShow(menuOpen);
    if (menu.visible) {
      menu.position.set(menuAnchor.x - origin.x, menuAnchor.y, menuAnchor.z - origin.z);
      const xrCam = ctx.renderer.xr.getCamera();
      scratchHead.copy(xrCam.position);
      ctx.xrRig.localToWorld(scratchHead);
      if (menu.position.distanceTo(scratchHead) > 6 || !Number.isFinite(menu.position.x + menu.position.y + menu.position.z)) {
        menuPosition(ctx.xrRig, xrCam, menu.position);
        menuAnchor.copy(menu.position);
        menuAnchor.x += origin.x;
        menuAnchor.z += origin.z;
      }
      menu.updateMatrixWorld(true);
      const right = controllerFor("right");
      const hoverHit = right.handedness === "right" && !hud.busy("right") ? raycast(right.controller).menuHit : null;
      hoverButton = hoverHit?.uv ? menuCommand(hoverHit.uv.x, hoverHit.uv.y, buttons()) : null;
      if (hoverButton && justPressed("right", "trigger")) {
        pulse(right.controller);
        void pressMenu(hoverButton).catch(error => {
          menuMessage = error instanceof Error ? error.message : "Command failed";
          drawMenu();
        });
      }
      if (hoverHit) {
        menuCursor.position.copy(hoverHit.point);
        menuCursor.visible = true;
      }
      statusTimer+=dt;
      if (statusTimer>=.25) {
        statusTimer=0;
        const status=ctx.menuStatus();
        if (JSON.stringify(status)!==statusKey) drawMenu(status);
      }
      if (hoverButton !== lastHoverDrawn) {
        lastHoverDrawn = hoverButton;
        drawMenu();
      }
    }

    controllers.forEach((state) => {
      const helperTarget = state.handedness === "none" ? null : rotationTarget(state.handedness);
      const tether = (state.grabId && state.handedness !== "none" && equipped[state.handedness] === "Gravity") || helperTarget?.turning;
      const { hit, menuHit, direction } = raycast(state.controller);
      const hand = state.handedness === "left" || state.handedness === "right" ? state.handedness : null;
      const now=performance.now();
      for (const model of state.models) {
        model.visible=!!hand && equipped[hand]===model.weapon;
        if (model instanceof TorchModel) {
          if (!model.visible || !hand || hud.busy(hand) || menu.visible || menuOpen) {
            model.reset();
          } else {
            let contact=hit;
            const ignite=model.extend(dt,pressed(hand,"trigger"),hit?.distance ?? Infinity,hit?.id ?? null,()=>{
              model.flame.getWorldPosition(plume.ray.origin);
              const upper=plume.intersectObjects(rayTargets,true).find(h=>targetId(h));
              if (!upper) return null;
              contact={...upper,id:targetId(upper)};
              return contact.id ?? null;
            });
            if (ignite && contact?.id) {
              const point=worldPoint(contact.point);
              ctx.effect("ignite",point);
              void ctx.applyForce(contact.id,"torch",24,direction.clone(),point).catch(console.warn);
            }
          }
        }
        if (model.visible) model.animate(dt,now,!!tether);
      }
      state.recoil.update(dt);
      const flash = performance.now()<state.flashUntil;
      (state.ray.material as THREE.LineBasicMaterial).color.set(flash ? (hand && equipped[hand]==="Igniter" ? 0xff6725 : 0xbbeeff) : state.grabId ? 0x59ffdc : 0xffda90);
      const aiming = Boolean(hand && equipped[hand] !== "Torch" && (actionFor(hand, "trigger") === "interact_select" || actionFor(hand, "trigger") === "destroy_impulse"));
      const building = Boolean(hand && toolFor(hand)!=="select");
      const showRay = aiming || building || menuOpen;
      state.ray.visible = menuOpen ? hand === "right" : showRay && !tether;
      const panelHit=hand ? hud.hits[hand] : null;
      const end = panelHit ?? (menuOpen ? menuHit : hit);
      state.reticle.renderOrder=panelHit?1001:0;
      state.reticle.scale.setScalar(panelHit ? .27 : 1);
      (state.reticle.material as THREE.MeshBasicMaterial).depthTest=!panelHit;
      if(panelHit)state.ray.visible=true;
      state.reticle.visible = !tether && Boolean(end) && (showRay || teleportHeld || !!panelHit);
      const rayLength = panelHit ? panelHit.distance : menuOpen ? (menuHit?.distance ?? 6) : state.grabId ? state.reach : end ? Math.max(0.05, end.distance) : 6;
      const rayPos = state.ray.geometry.getAttribute("position");
      rayPos.setXYZ(1, 0, 0, -rayLength);
      rayPos.needsUpdate = true;
      if (end) {
        state.reticle.position.copy(end.point);
        const id = "id" in end ? end.id : null;
        (state.reticle.material as THREE.MeshBasicMaterial).color.set(building ? 0x7dffd2 : id ? 0xf0c27a : 0x8fe0c2);
      }
      if (hand && !hud.busy(hand) && equipped[hand]!=="Torch" && ctx.canWrite() && !menuOpen && !tether && !state.grabId && !state.selecting && !pressed(hand,"trigger") && state.velocity.length() > 2.4) {
        const punch = hit;
        const punchId = punch && punch.distance < 1.1 ? punch.id : null;
        if (punchId && !flights.has(punchId) && !pending.has(punchId) && performance.now() - state.lastToolAt > 280) {
          state.lastToolAt = performance.now();
          void ctx.applyForce(punchId, "punch", 18, { x: state.velocity.x, y: state.velocity.y, z: state.velocity.z },worldPoint(punch!.point));
        }
      }
      if (state.grabId) {
        state.reach = THREE.MathUtils.damp(state.reach,state.grabDistance,13,dt);
        scratchPos.copy(rayOrigin).addScaledVector(rayDir,state.reach).add(state.offset);
        scratchPos.y = Math.max(scratchPos.y,sampleGround(scratchPos.x,scratchPos.z));
        state.position.set(scratchPos.x+origin.x,scratchPos.y,scratchPos.z+origin.z);
        if (!movePreview(state.grabId,scratchPos,state.rotation)) state.grabId = null;
      }
    });

    // Update both sets of tendrils after resolving the carrying hand's pose.
    for (const state of controllers) {
      const hand = state.handedness;
      const holder = hand === "none" ? null : rotationTarget(hand);
      const target = hand !== "none" && state.grabId && equipped[hand] === "Gravity"
        ? state.position : holder?.turning ? holder.position : undefined;
      state.beam.update(dt, origin, state.controller, target);
    }
  }

  drawMenu();
  const torches = controllers.map(c => c.models.find(m => m instanceof TorchModel)!);
  const manipulating=(id:string)=>pending.has(id) || flights.has(id) || controllers.some(c=>c.grabId===id);
  function arrive() {
    menuToggle.reset();
    menuOpen=menu.visible=menuCursor.visible=false;
    page="main";
    hoverButton=lastHoverDrawn=null;
    teleportHeld=teleportLine.visible=teleportRing.visible=false;
    teleportTarget=null;
    jumpOffset=jumpVel=0;
    if (world!==ctx.worldId()) resetWorld(transit);
    if (!ctx.renderer.xr.isPresenting) return;
    const p=ctx.getPlayer(),origin=ctx.getOrigin();
    ctx.xrRig.rotation.set(0,p.yaw,0);
    landOn(p.x-origin.x,p.z-origin.z);
    for (const c of controllers) {
      const grip=transit.find(g=>g.id===c.grabId);
      if (!grip) continue;
      c.offset.applyQuaternion(portalTurn);
      c.rotation.copy(grip.rotation);
      c.position.set(p.x+grip.offset.x,p.y+grip.offset.y,p.z+grip.offset.z);
      c.position.y=Math.max(c.position.y,ctx.groundY(c.position.x,c.position.z));
      movePreview(grip.id,new THREE.Vector3(c.position.x-origin.x,c.position.y,c.position.z-origin.z),c.rotation);
      ctx.setSelectedId(grip.id);
    }
    endPortal();
  }
  function travelError(error:unknown) {
    if (!ctx.renderer.xr.isPresenting) return;
    page="worlds";
    menuMessage=error instanceof Error ? error.message : "Travel failed. Try again.";
    drawMenu();
  }
  return { travelError, update, controllers, torches, setVrConfig, manipulating, arrive, beginPortal, endPortal, menuState: () => ({ open: menuOpen, page }) };
}
