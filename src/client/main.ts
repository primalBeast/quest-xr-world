import { morgulMist } from "./minasMorgulMaterials.ts";
import { gate as morgulGate, morgulArrivals, morgulSite } from "../shared/minasMorgul.ts";
import { night as isengardNight, forgeHeat, pitHeat } from "./isengardLighting.ts";
import { fortressSite } from "../shared/fortress.ts";
import { ShireGandalf } from "./shireGandalf.ts";
import { GANDALF_TEMPLATE_ID } from "../shared/shireGandalf.ts";
import { MordorOrcs } from "./mordorOrcs.ts";
import { ORC_TEMPLATE_ID } from "../shared/mordorOrcs.ts";
import { ShireHobbits } from "./shireHobbits.ts";
import { HOBBIT_TEMPLATE_ID } from "../shared/shireHobbits.ts";
import { fortressGlow } from "./helmsDeepModels.ts";
import { aimSearchlight, cloudLight, searchStrength } from "./baradDurLighting.ts";
import { nightGlow, ShireLighting } from "./shireLighting.ts";
import { ShireLawn } from "./shireLawn.ts";
import { ShireBatches, sceneryRoot } from "./shireScenery.ts";
import { updateBoundLods } from "./lod.ts";
import { BRIDGE, SHIRE_X, SHIRE_Z, seatShireBridge, shireArrival, sceneryKind } from "../shared/shire.ts";
import { headsetSpectatorCamera, spectatorJpeg } from "./spectatorShot.ts";
import { startWatchMode, tickWatch, watchSession } from "./watch.ts";
import { headsetWorldLook } from "../shared/xrControls.ts";
import { applyDesktopTurn, desktopKeyAxes, dragLook, selectionCapturesDrag } from "../shared/desktopControls.ts";
import { seedMiddleEarth } from "../shared/middleEarthSeed.ts";
import { island } from "../shared/heightmap.ts";
import { anduinMist, riverMist } from "./osgiliathMaterials.ts";
import { islandFogDensity, prepareIsland } from "./islandTerrain.ts";
import { inlandMaterial } from "./hydrology.ts";
import { placementAt, groundCrossing } from "./placement.ts";
import { cafe, cafeName } from "../shared/cafe.ts";
import { sunElevation } from "../shared/atmosphere.ts";
import { laneDetail, tickLane } from "./hollyLane.ts";
import { snowfall } from "./winter.ts";
import { PortalView } from "./portalView.ts";
import { PlayTravel } from "./playTravel.ts";
import { buildDoor } from "./portal.ts";
import { enteredDoor, inApproach, portalId, portalTarget, type Destination, type PortalGrip } from "../shared/portal.ts";
import { shelves } from "../shared/catalog.ts";
import { catalogModel, modelTicks } from "./catalogModels.ts";
import { animateSanta, isSantaObject, santaFigure } from "./santa.ts";
import { tickFir } from "./christmasTree.ts";
import { arcade, syncArcade } from "./mall.ts";
import { combustion } from "./hearth.ts";
import { runGrey, restGrey } from "./greyAlien.ts";
import { patrolAlien, alienRuns, home, livePosition, nearRunnerPath, onRoute, runnerId } from "../shared/runner.ts";
import { ALIEN_RADIUS, alienPose, clearAlienBodies, collectObstacles, dropAlienBody, type Obstacle } from "../shared/alienAvoidance.ts";
import { applyWireframe, setWireframe, wireframeOn } from "./wireframe.ts";
import { slotLabel, slotSave, type SaveMeta } from "./saves.ts";
import { listLocalSaves, readLocalSave, writeLocalSave } from "./localSaves.ts";
import { isMallDisplay } from "../shared/mallGrab.ts";
import { toolHint } from "./toolHints.ts";
import { LocalBuild, localObject, terrainSignature } from "./localBuild.ts";
import type { PaintKind } from "../shared/schema.ts";
import { LocalPhysics } from "./localPhysics.ts";
import { Powder } from "./winter.ts";
import { market } from "../shared/market.ts";
import { collapseField, syncPosts } from "./collapse.ts";
import { cottageYaw, framed, BLAST_RADIUS } from "../shared/structure.ts";
import { targetId } from "./gravity.ts";
import { animateFigure } from "./festiveFigures.ts";
import * as THREE from "three";
import { APP_VERSION } from "../shared/version.ts";
import { BUG_CONSOLE_LIMIT, BUG_NEARBY_METERS } from "../shared/bugReport.ts";
import {
  CHUNK_SIZE,
  defaultCameraRig,
  type CameraRig,
  type TerrainChunkDelta,
  type Vec3,
  type WorldObject,
  type WorldState,
  type EnvironmentState,
} from "../shared/schema.ts";
import { heightResolution, carveRadius, locationName, CHRISTMAS_ISLAND, biomeAt, canGrowTrees, christmasMask, chunkKey, hash2, sampleHeight, worldToChunk } from "../shared/terrain.ts";
import { crushForce } from "../shared/physics.ts";
import { followTerrain } from "../shared/followTerrain.ts";
import { BodyMotion } from "./bodyMotion.ts";
import { blockedAtFortress, equilibriumY, stepWalker, supportHeight } from "../shared/waterPhysics.ts";
import { contactFootprint, StackContacts, visibleBottom } from "./contact.ts";
import { groundCrushability, impactDent } from "../shared/groundCrush.ts";
import { buildChristmasVillage, updateChristmas, type ChristmasWorld } from "./christmas.ts";
import { computeAllFlows, type WaterPath } from "../shared/water.ts";
import { mordorCoverage } from "../shared/mordor.ts";
import { MordorStorm } from "./mordorStorm.ts";
import { SpatialAudio } from "./audio.ts";
import { createCharacter, createProp } from "./props.ts";
import { animateCharacter } from "./avatar.ts";
import { setTreeWind, treePrototype } from "./trees.ts";
import { buildChunkGeometry, buildWaterRibbon, lodResolution, patchChunkMesh, terrainRegions } from "./terrainMesh.ts";
import { makeSurfaceMaps, makeTerrainMaterial } from "./textures.ts";
import { makeOceanMaterial } from "./waterMaterial.ts";
import { createXrSystem } from "./xr.ts";
import { beginTransporter, tickTransporters } from "./transporter.ts";
import { playArrival } from "./arrivals.ts";
import { defaultVrControllerConfig, normalizeVrControllerConfig, type VrControllerConfig } from "../shared/vrControllerConfig.ts";
import { WorldPreview } from "./worldPreview.ts";
import { animateComposite, createComposite } from "./composite.ts";
import { diffWorldObjects, type SceneObjectView } from "./sceneSync.ts";
import type { ForceKind } from "../shared/physics.ts";
import { randomizeSky, atmosphereSnapshot, createAtmosphere, formatClock, normalizeWeather, stepAtmosphere, weatherLabel, type AtmosphereState } from "../shared/atmosphere.ts";
import { groundedRigY, headsetWorldForward, teleportRigXZ } from "../shared/xrControls.ts";
import { resolveTeleport, teleportDestinations, worldTeleportInput } from "../shared/teleport.ts";
import { CAVE_AMBIENT, blendCaveLight, caveDarkness } from "../shared/caveLight.ts";
import { caveOriginX } from "./cirithUngolMaterials.ts";
import { applyCelestialLights, createSkyRig, skyPalette } from "./sky.ts";
import type { CompositePart } from "../shared/composite.ts";
import {
  ATMOSPHERE_INTERVAL_MS,
  XR_FOVEATION,
  XR_FRAMEBUFFER_SCALE,
  nextFramebufferScale,
  xrFarPlane,
  due,
  shouldCastShadow,
  xrQuality,
} from "../shared/xrPerf.ts";

type Mode = "building" | "playing";
type MapView = "satellite" | "terrain" | "street";
type Tool = "select" | "place" | "raise" | "lower" | "carve" | "paint" | "water" | "speak";

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const params = new URLSearchParams(location.search);
const invite = params.get("invite") ?? "";
let role = "builder";
let owner = false;
let switching=false;
let travelEpoch=0;
let gate:Vec3|undefined;
const doors=new Map<Destination,ReturnType<typeof buildDoor>>();
let door:ReturnType<typeof buildDoor>|undefined;
let armed=false;
let arrivalTime=0;
const mobile = matchMedia("(max-width: 800px), (pointer: coarse)").matches;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !mobile,
  alpha: false,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
});
const desktopPixelRatio = Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.75);
renderer.setPixelRatio(desktopPixelRatio);
renderer.xr.setFramebufferScaleFactor(XR_FRAMEBUFFER_SCALE);
renderer.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight), false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
renderer.xr.addEventListener("sessionstart", () => {
  standOnGround();
  camera.position.set(0, 0, 0);
  camera.quaternion.identity();
  camera.rotation.set(0, 0, 0);
  xrRig.position.set(player.x - origin.x, groundY(player.x, player.z), player.z - origin.z);
  xrRig.rotation.set(0, player.yaw, 0);
  avatar.visible = false;
  applyXrPresentation(true);
  if (island) camera.far = xrFarPlane(island.grid.size, true);
  cafeSnow.geometry.setDrawRange(0, 1600);
  worldSnow.geometry.setDrawRange(0, 1600);
  xrSystem.arrive();
  sendPose(true);
});
renderer.xr.addEventListener("sessionend", () => {
  xrRig.position.set(0, 0, 0);
  xrRig.rotation.set(0, 0, 0);
  standOnGround();
  avatar.visible = rig.mode === "third";
  applyXrPresentation(false);
  if (island) camera.far = xrFarPlane(island.grid.size, false);
  cafeSnow.geometry.setDrawRange(0, 5200);
  worldSnow.geometry.setDrawRange(0, 5200);
});

const xrRig = new THREE.Group();
let xrLocalFloor = true;
const scene = new THREE.Scene();
const collapse = collapseField(scene);
scene.add(xrRig);
scene.fog = new THREE.FogExp2(0xd7c4ae, 0.0032);
const camera = new THREE.PerspectiveCamera(68, viewportWidth() / Math.max(1, viewportHeight()), 0.12, 1200);
xrRig.add(camera);
camera.position.set(0, 12, 28);

const hemi = new THREE.HemisphereLight(0xc9dcff, 0x79695b, .46);
scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xffd2a1, 2.45);
const headlamp = new THREE.SpotLight(0xfff4dc, 0, 48, Math.PI / 7.2, 0.42, 1.15);
headlamp.castShadow = false;
const headlampFill = new THREE.PointLight(0xffe6c2, 0, 10, 1.6);
scene.add(headlamp, headlamp.target, headlampFill);
let headlampOn = false;
keyLight.castShadow = true;
let shadowSpan = 65;
let shadowMapSize = 2048;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 8;
keyLight.shadow.camera.far = 320;
keyLight.shadow.camera.left = -shadowSpan;
keyLight.shadow.camera.right = shadowSpan;
keyLight.shadow.camera.top = shadowSpan;
keyLight.shadow.camera.bottom = -shadowSpan;
keyLight.shadow.bias = -0.00035;
keyLight.shadow.normalBias = 0.035;
const fillLight = new THREE.DirectionalLight(0xb8cef7, 0);
fillLight.target = keyLight.target;
scene.add(keyLight, fillLight);
scene.add(keyLight.target);

const bugConsole: Array<{ level: "error" | "warn"; message: string; at: string }> = [];
function rememberConsole(level: "error" | "warn", args: unknown[]) {
  const message = args.map((item) => item instanceof Error ? item.message : String(item)).join(" ").slice(0, 400);
  if (!message) return;
  bugConsole.push({ level, message, at: new Date().toISOString() });
  if (bugConsole.length > BUG_CONSOLE_LIMIT) bugConsole.shift();
}
const nativeError = console.error.bind(console);
const nativeWarn = console.warn.bind(console);
console.error = (...args: unknown[]) => { rememberConsole("error", args); nativeError(...args); };
console.warn = (...args: unknown[]) => { rememberConsole("warn", args); nativeWarn(...args); };
let xrFramebuffer = XR_FRAMEBUFFER_SCALE;
let shadowFrame = 0;
let bugFrameMs = 16;
let bugFps = 60;
let pendingBugReport: { requestId: string; description: string } | null = null;
let bugReportSending = false;

const skyRig = createSkyRig(scene);
let atmosphere: AtmosphereState = createAtmosphere();
let seenAtmosphereEpoch = 0;
let atmosphereReady = false;
const sky=skyRig.dome;
const storm=new MordorStorm();
scene.add(storm.group);
let stormFlash=0;
const smoke=new THREE.Color(), smokeDay=new THREE.Color(0x63554c);
function localThunder(distance:number){
  if(mordorCoverage(state?.biomeRules.preset,player.x,player.z)>0)audio.thunder(distance);
}

const maps = makeSurfaceMaps();
const powder=new Powder();
const cafeSnow=snowfall();
cafeSnow.visible=false;
scene.add(cafeSnow);
const worldSnow=snowfall();
worldSnow.visible=false;
scene.add(worldSnow);
const cafePowder=new Powder(cafe);
const terrainMaterial = makeTerrainMaterial(maps,powder,cafePowder);
const waterMaterial = makeOceanMaterial(sky.material);
const streamMaterial = new THREE.MeshStandardMaterial({
  color: "#3aa7b8",
  roughness: 0.12,
  metalness: 0.16,
  transparent: true,
  opacity: 0.86,
});

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(scene, 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = .18;

const terrainGroup = new THREE.Group();
const objectGroup = new THREE.Group();
let shireLawn:ShireLawn|undefined;
let lawnDirty=true;
const shireBatches=new ShireBatches();
const shireLighting=new ShireLighting();
const hobbits=new ShireHobbits();
const gandalf=new ShireGandalf(hobbits);
const orcs=new MordorOrcs();
const residentTemplates=new Set([HOBBIT_TEMPLATE_ID,GANDALF_TEMPLATE_ID,ORC_TEMPLATE_ID]);
const residentRoot=(id:string)=>hobbits.root(id) ?? gandalf.root(id) ?? orcs.root(id);
let glow=0,sunAltitude=45;
scene.add(shireBatches.group,shireLighting.group,hobbits.group,gandalf.group,orcs.group);
const waterGroup = new THREE.Group();
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 48, 48), waterMaterial);
ocean.renderOrder = -2;
ocean.rotation.x = -Math.PI / 2;
ocean.updateMatrix();
ocean.matrixAutoUpdate = false;
ocean.receiveShadow = false;
ocean.castShadow = false;
const vegGroup = new THREE.Group();
const christmasGroup = new THREE.Group();
scene.add(arcade, terrainGroup, objectGroup, waterGroup, vegGroup, christmasGroup, ocean);
let christmasWorld: ChristmasWorld | null = null;
let interact: ForceKind | "grab" | "throw" | "restore" = "punch";
let heldId: string | null = null;
const avatar = createCharacter();
scene.add(avatar);
const peerGroup = new THREE.Group();
scene.add(peerGroup);

const audio = new SpatialAudio();
const raycaster = new THREE.Raycaster();
const scratchLook = new THREE.Vector3();
const pointer = new THREE.Vector2();
const keys = new Set<string>();

let state: WorldState | null = null;
const play = new PlayTravel();
let localPhysics = new LocalPhysics();
let localBuild = new LocalBuild();
let sharedSnapshot: WorldState | null = null;

function renderLocalChanges() {
  if (sharedSnapshot) applyState(sharedSnapshot, waterPaths, true);
}
let waterPaths: WaterPath[] = [];
let deltas = new Map<string, TerrainChunkDelta>();
let mode: Mode = "building";
let tool: Tool = "select";
let mapView: MapView = "satellite";
let selectedId: string | null = null;
let speakPoint: Vec3 | null = null;
let snapGrid = false;
let origin = { x: 0, z: 0 };
let player = { x: 0, y: 8, z: 10, yaw: 0, pitch: -0.12 };
let rig: CameraRig = defaultCameraRig();
let chunks = new Map<string, THREE.Mesh>();
let dragging = false;
let lastPointer = { x: 0, y: 0 };
let mapPan = { x: 0, z: 0 };
let mapScale = 0.65;
let mapDrawTries = 0;
let socket: WebSocket | null = null;
let loco: "smooth" | "teleport" | "fly" = "smooth";
let worldReady = false;
let socketRetryMs = 1000;
let socketRetryTimer = 0;
let vrControllerConfig: VrControllerConfig = defaultVrControllerConfig();
let turnMode: "smooth" | "snap" = "smooth";
const userKey = localStorage.getItem("qxr-user") ?? `user_${Math.random().toString(36).slice(2, 8)}`;
localStorage.setItem("qxr-user", userKey);

function viewportWidth() {
  return Math.max(1, Math.round(window.visualViewport?.width ?? innerWidth));
}

function viewportHeight() {
  return Math.max(1, Math.round(window.visualViewport?.height ?? innerHeight));
}

function arrivalFov(large:boolean){
  return large && island?.grid.shire ? Math.min(104,Math.max(68,2*Math.atan(.55/camera.aspect)*180/Math.PI)):68;
}

function resizeRenderer() {
  const width = viewportWidth();
  const height = viewportHeight();
  camera.aspect = width / height;
  if(state)camera.fov=arrivalFov(onIsland());
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
}

function $(id: string) {
  return document.getElementById(id)!;
}

function setStatus(text: string) {
  $("status-sync").textContent = text;
}

async function api(path: string, body?: unknown, method?: string) {
  const verb = method ?? (body ? "POST" : "GET");
  if (play.active && verb!=="GET" && path!=="/api/prefs") throw new Error("Reload to edit the shared world");
  const res = await fetch(path, {
    method: verb,
    credentials: "include",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const detail = await res.json().catch(()=>null);
    throw Object.assign(new Error(detail?.error ?? "Request failed ("+res.status+")"),{status:res.status});
  }
  return res.json();
}

function sceneViews(): SceneObjectView[] {
  return objectGroup.children.map((child) => ({
    id: String(child.userData.objectId ?? ""),
    x: child.position.x + origin.x,
    y: child.position.y,
    z: child.position.z + origin.z,
  })).filter((item) => item.id);
}

function placeMesh(object: WorldObject, mesh: THREE.Object3D, base=origin) {
  mesh.userData.objectId = object.id;
  if(object.id===morgulGate)mesh.userData.gateOpen=object.props.open!==false;
  mesh.userData.lane = object.templateId.startsWith("cafe-");
  if (object.templateId==="village-grey") {
    const patrol=alienRuns(object) && object.position.y<=meshHeightAt(object.position.x,object.position.z)+.35;
    if (mesh.userData.patrol && !patrol) restGrey(mesh);
    mesh.userData.patrol=patrol;
    mesh.userData.patrolHome={...object.position};
    mesh.visible=true;
  }
  mesh.position.set(object.position.x - base.x, object.position.y, object.position.z - base.z);
  mesh.quaternion.set(object.rotation.x, object.rotation.y, object.rotation.z, object.rotation.w);
  if (mesh.userData.restRotation) mesh.quaternion.multiply(mesh.userData.restRotation);
  if(fortressSite(object.templateId) || object.templateId===BRIDGE){mesh.scale.copy(object.scale);mesh.updateMatrix();return;}
  if (object.props.lean) mesh.rotateZ(Number(object.props.lean) * 0.35);
  const crush = Math.max(0, Math.min(1, Number(object.props.crush ?? 0)));
  const pancake = object.props.crushed === true || crush >= 0.98;
  const squash = pancake ? 0.12 : 1 - crush * 0.72;
  const spread = pancake ? 1.45 : 1 + crush * 0.18;
  mesh.scale.set(object.scale.x * spread, object.scale.y * squash, object.scale.z * spread);
  mesh.updateMatrix();
  if (object.props.open) {
    const leaf = mesh.getObjectByName("door-leaf");
    if (leaf) leaf.rotation.y = -1.2;
  }
}

function villageOnly(o:WorldObject) {
  return o.props.decor===true && state?.biomeRules.preset==="starter-island";
}

// Village scenery normally lives in a separate scene group. Reuse the
// standalone catalogue models and authored orientation while away from home.
function carriedDecor(id:string) {
  const cottage=id.startsWith("xmas-cottage-");
  const index=Number(id.split("-").at(-1));
  const stall=market.find(s=>s.id===id);
  const key=cottage ? "lodge-"+index : stall ? "booth-"+index : id==="xmas-tree" ? "festival-fir"
    : id.startsWith("xmas-lamp-") ? "village-lamp" : "campfire";
  const model=catalogModel(key)!;
  const yaw=stall?.yaw ?? (cottage ? cottageYaw[index] : 0);
  model.userData.restRotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
  return model;
}

function sceneHasObject(id: string) {
  if (objectGroup.children.some((child) => child.userData.objectId === id)) return true;
  if (christmasWorld?.group.children.some((child) => child.userData.objectId === id)) return true;
  return vegGroup.children.some((child) => Array.isArray(child.userData.ids) && child.userData.ids.includes(id));
}

function makeObjectMesh(object: WorldObject): THREE.Object3D | null {
  if (!state) return null;
  const template = state.templates.find((item) => item.id === object.templateId);
  if (!template && object.templateId !== "custom_composite") return null;
  const dist = Math.hypot(object.position.x - player.x, object.position.z - player.z);
  const lod = dist < 48 ? 0 : dist < 140 ? 1 : 2;
  if (residentTemplates.has(object.templateId) || villageOnly(object) || object.props.destroyed === true) return null;
  const kind=sceneryKind(object.templateId);
  const mesh=kind?sceneryRoot(kind):propModel(object,template,lod);
  const isNew = !knownObjects.has(object.id);
  const alreadyVisible = sceneHasObject(object.id) || quietArrivals.has(object.id);
  knownObjects.add(object.id);
  quietArrivals.delete(object.id);
  placeMesh(object, mesh);
  if (framed(object)) syncPosts(mesh,Number(object.props.brokenPosts ?? 0));
  if (state.biomeRules.preset === "object-mall") {
    mesh.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = false;
      child.receiveShadow = !renderer.xr.isPresenting;
    });
  }
  if (playArrival(worldReady, !isNew, alreadyVisible)) beginTransporter(mesh, scene);
  if (wireframeOn()) applyWireframe(mesh);
  return mesh;
}

function propModel(object:WorldObject,template:WorldState["templates"][number]|undefined,lod:number) {
  const small = ["tuft","flower","pebble"].includes(object.templateId) ? details[object.templateId==="pebble" ? "rock" : object.templateId].clone() : null;
  if (small) small.position.y=object.templateId==="tuft" ? .14 : .07;
  const detail = details[object.id.split(":")[1]];
  const mesh = object.props.decor ? carriedDecor(object.id) : object.id.startsWith("veg:") && detail instanceof THREE.Mesh ? detail.clone() : isSantaObject(object.templateId, object.name)
    ? santaFigure()
    : object.templateId === "custom_composite"
    ? createComposite((object.props.parts as CompositePart[]) ?? [])
    : template?.parts ? createComposite(template.parts)
    : small ? new THREE.Group().add(small)
    : catalogModel(object.templateId) ?? createProp(object, template!, maps, lod);
  return mesh;
}

function hotSyncObjects(next: WorldState) {
  hobbits.sync(next.objects,next.worldId);
  gandalf.sync(next.objects,next.worldId);
  orcs.sync(next.objects,next.worldId);
  const diff = diffWorldObjects(sceneViews(), next.objects.filter(o => !residentTemplates.has(o.templateId) && !o.props.destroyed && !villageOnly(o)));
  for (const id of diff.removed) {
    const mesh = objectGroup.children.find((child) => child.userData.objectId === id);
    dropAlienBody(id);
    if (mesh) objectGroup.remove(mesh);
    knownObjects.delete(id);
  }
  for (const object of [...diff.added, ...diff.updated]) {
    const existing = objectGroup.children.find((child) => child.userData.objectId === object.id);
    if (existing) {
      placeMesh(object, existing);
      continue;
    }
    const mesh = makeObjectMesh(object);
    if (mesh) {
      freezeStatic(mesh);
      objectGroup.add(mesh);
    }
  }
}

let landscape:Awaited<ReturnType<typeof prepareIsland>>|undefined;
let loading:ReturnType<typeof prepareIsland>|undefined;
let inland:THREE.Mesh|undefined;
let stateSerial=0;
async function ensureIsland(){
  if(landscape)return;
  try{
    landscape=await (loading??=prepareIsland(terrainMaterial.userData.cliff,storm.groundFlash));
    inland??=new THREE.Mesh(landscape.water.geometry,inlandMaterial(waterMaterial,island?.grid.shire));
  }catch{
    loading=undefined;
    throw Error("Middle-earth unavailable. Check /worlds/middle-earth/ assets.");
  }
}
function onIsland(){return state?.biomeRules.preset==="middle-earth";}
function waterAt(x:number,z:number){
  const sea=state?.biomeRules.waterLevel??0;
  return onIsland() && landscape ? landscape.water.level(x,z,sea) : sea;
}

// A carried resident or a saved anchor can be outside the Shire heightfield.
// There the island's other lakes and rivers can sit higher than the millpond.
function residentGround(x:number,z:number){
  const y=meshHeightAt(x,z);
  if(Math.abs(x-SHIRE_X)>100 || Math.abs(z-SHIRE_Z)>90){
    if(y<=waterAt(x,z)+.25)return -Infinity;
  }
  return y;
}

function applyState(next: WorldState, paths?: WaterPath[], hot = false, respawn=false) {
  if (play.active && !respawn && next!==sharedSnapshot) return;
  const serial=++stateSerial;
  const large=next.biomeRules.preset==="middle-earth";
  if(large && !landscape){
    void ensureIsland().then(()=>{
      if(serial===stateSerial)applyState(next,paths,hot,respawn);
    }).catch(error=>setStatus(String(error)));
    return;
  }
  const arriving=respawn || !state || state.worldId!==next.worldId;
  if (arriving) {
    if(state?.worldId!==next.worldId){
      localBuild=new LocalBuild();
      pendingStroke.length=0;
      strokeLive=false;
    }
    restingOn.clear();
    motion.clear();
    walkerVy.clear();
    camera.fov=arrivalFov(large);
    camera.far=large ? xrFarPlane(island!.grid.size, renderer.xr.isPresenting) : 1200;
    camera.near=large ? .25 : .12;
    camera.updateProjectionMatrix();
    ocean.scale.setScalar(large ? island!.grid.size/1200 : 1);
    // Build chunks at the destination, even when arriving by socket or polling.
    travelEpoch++;
    const spawn=next.landmarks.find(mark=>mark.id==="spawn") ?? next.landmarks[0];
    player.x=spawn?.position.x ?? 0;
    player.z=spawn?.position.z ?? 8;
    const peak=large ? next.landmarks.find(mark=>mark.name==="Caradhras")?.position : undefined;
    player.yaw=peak?Math.atan2(player.x-peak.x,player.z-peak.z):Math.PI;
    player.pitch=large ? .22 : -.12;
    if(large && island?.grid.shire)faceShire();
    glide=null;
    dragging=false;
    heldId=selectedId=null;
    speakPoint=null;
    if (state?.worldId!==next.worldId) {
      collapse.clear();
      applyPeers([]);
    }
    keys.clear();
    origin={x:Math.round(player.x/CHUNK_SIZE)*CHUNK_SIZE,z:Math.round(player.z/CHUNK_SIZE)*CHUNK_SIZE};
    ocean.position.x=-origin.x;
    ocean.position.z=-origin.z;
    armed=false;
    arrivalTime=state ? performance.now() : -Infinity;
    portalView?.dispose();
    portalView=undefined;
    previewPending=false;
    previewRetry=0;
    if (door) scene.remove(door.root);
    door=undefined;
    gate=next.landmarks.find(mark=>mark.id===portalId)?.position;
    const target=portalTarget(next.biomeRules.preset);
    if (gate && target) {
      door=doors.get(target) ?? buildDoor(target);
      doors.set(target,door);
      scene.add(door.root);
    }
  }
  if (role === "visitor") {
    sharedSnapshot = next;
    next = localPhysics.merge(localBuild.merge(next));
  }
  seatShireBridge(next.objects);
  const previous = state;
  if (previous?.worldId !== next.worldId || previous?.biomeRules.preset !== next.biomeRules.preset) {powder.reset();cafePowder.reset();clearAlienBodies();}
  if (previous && previous.worldId === next.worldId) {
    const old = new Map(previous.objects.map(o=>[o.id,o]));
    for (const o of next.objects) {
      const prior=old.get(o.id);
      if (hot && prior && !o.props.destroyed && !villageOnly(o) && ((o.id===runnerId && onRoute(prior.position)!==onRoute(o.position)) ||
          (o.id===morgulGate && prior.props.open!==o.props.open) ||
          prior.props.lean !== o.props.lean ||
          prior.rotation.x !== o.rotation.x || prior.rotation.y !== o.rotation.y ||
          prior.rotation.z !== o.rotation.z || prior.rotation.w !== o.rotation.w)) {
        const mesh = objectGroup.children.find(c => c.userData.objectId === o.id);
        if (mesh) placeMesh(o, mesh);
      }
      if (!framed(o)) continue;
      const root=(villageOnly(o) ? christmasWorld?.group : objectGroup)?.children.find(c=>c.userData.objectId===o.id);
      if (!root || !prior) continue;
      const mask=Number(o.props.brokenPosts ?? 0);
      if ((mask & ~Number(prior.props.brokenPosts ?? 0)) && !o.props.destroyed) audio.effect("break", o.position);
      if (prior.props.destroyed && !o.props.destroyed) collapse.clear();
      syncPosts(root,mask);
    }
  } else collapse.clear();
  if (previous?.worldId !== next.worldId) {
    selectedId = null;
    $("mall-help").textContent = "Select an exhibit or its sign. Switch worlds and use Place to make a copy.";
  }
  if(!arriving)syncDestruction(previous,next);
  state = { ...next, tunnels: [] };
  resetBodies();
  terrainMaterial.userData.laneEnabled.value=next.biomeRules.preset==="starter-island";
  syncArcade(next);
  $("mall-help").hidden = next.biomeRules.preset !== "object-mall";
  mapCache=undefined;
  deltas = new Map(next.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), chunk]));
  waterPaths = paths ?? computeAllFlows(next.waterSources, next.biomeRules, deltas);
  ocean.position.y = next.biomeRules.waterLevel;
  ocean.updateMatrix();
  const terrainChanged = arriving || !hot || !previous || previous.worldId !== next.worldId || previous.biomeRules.seed !== next.biomeRules.seed || terrainSignature(previous.terrainChunks) !== terrainSignature(next.terrainChunks);
  if (hot && !arriving && previous) hotSyncObjects(next);
  else {
    worldReady = false;
    knownObjects.clear();
    rebuildObjects();
  }
  worldReady = true;
  if (!terrainChanged && previous) {
    const vegetation = (w: WorldState) => JSON.stringify([w.portalAway,w.destroyedVeg,w.objects.filter(o=>o.id.startsWith("veg:")).map(o=>o.id)]);
    if (vegetation(previous) !== vegetation(next)) rebuildVegetation();
    else syncVillage();
  } else if (terrainChanged) {
    rebuildVegetation();
  }
  if (terrainChanged) {
    rebuildWater();
    refreshChunks(true);
  } else if (!hot || (previous && previous.waterSources.length !== next.waterSources.length)) {
    rebuildWater();
  }
  if (arriving) {
    standOnGround();
    xrSystem.arrive();
    resetMapView();
  }
  syncBurns(next);
  if(arriving && (large || previous?.biomeRules.preset==="middle-earth")){
    seenAtmosphereEpoch=-1;
    atmosphereReady=true;
  }
  adoptServerAtmosphere();
  applyEnvironment();
  applyMallQuality();
  fillTemplates();
  if (wireframeOn()) {
    applyWireframe(terrainGroup);
    applyWireframe(objectGroup);
    applyWireframe(vegGroup);
    applyWireframe(christmasGroup);
    applyWireframe(waterGroup);
    applyWireframe(arcade);
  }
  if (!renderer.xr.isPresenting) drawMap();
}

function freezeStatic(root: THREE.Object3D) {
  if (modelTicks.has(root)) return;
  root.traverse((child) => {
    if (child.userData.anim || child.name === "rowboat" || child.name === "door-leaf") return;
    child.matrixAutoUpdate = false;
    child.updateMatrix();
  });
}

function applyShadowQuality(presenting: boolean) {
  for (const child of vegGroup.children) {
    if (!(child instanceof THREE.InstancedMesh)) continue;
    child.castShadow = shouldCastShadow(child.userData.foliage === true ? "foliage" : child.userData.structure === true ? "structure" : "decor", presenting);
  }
}

function applyMallQuality() {
  const mall = state?.biomeRules.preset === "object-mall";
  const presenting = renderer.xr.isPresenting;
  if (mall && presenting) {
    renderer.shadowMap.enabled = false;
    keyLight.castShadow = false;
  } else {
    renderer.shadowMap.enabled = true;
  }
}

function applyXrPresentation(presenting: boolean) {
  const quality = xrQuality(presenting, desktopPixelRatio);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.xr.setFoveation?.(quality.foveation);
  renderer.xr.setFramebufferScaleFactor(quality.framebufferScale);
  renderer.shadowMap.autoUpdate = !presenting;
  xrFramebuffer = quality.framebufferScale;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  shadowMapSize = quality.shadowMapSize;
  shadowSpan = quality.shadowSpan;
  keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  if (keyLight.shadow.map) {
    keyLight.shadow.map.dispose();
    keyLight.shadow.map = null;
  }
  keyLight.shadow.camera.left = -shadowSpan;
  keyLight.shadow.camera.right = shadowSpan;
  keyLight.shadow.camera.top = shadowSpan;
  keyLight.shadow.camera.bottom = -shadowSpan;
  keyLight.shadow.camera.updateProjectionMatrix();
  applyShadowQuality(presenting);
  applyMallQuality();
  applyEnvironment();
}

const flashTint=new THREE.Color("#c5deff");
const skyFill=new THREE.Color(0xc9dcff);
const cloudFill=new THREE.Color(0xe1e5ef);
const nightSky=new THREE.Color(0x7895cd),nightGround=new THREE.Color(0x414f69);
const earthBounce=new THREE.Color(0x79695b);
const ashSky=new THREE.Color(0xd0d8e1),ashGround=new THREE.Color(0xafa29c);
const ashNightSky=new THREE.Color(0xc4d3e8),ashNightGround=new THREE.Color(0xa6a9b8);
const ashTint=new THREE.Color();
function applyEnvironment(lightning = 0) {
  const snap = atmosphereSnapshot(atmosphere);
  const weather = normalizeWeather(snap.weather);
  const texel = (shadowSpan * 2) / shadowMapSize;
  const sx = Math.round((player.x - origin.x) / texel) * texel;
  const sz = Math.round((player.z - origin.z) / texel) * texel;
  keyLight.target.position.set(sx, player.y, sz);
  applyCelestialLights(keyLight, fillLight, snap, lightning);

  renderer.toneMappingExposure = snap.exposure + lightning * 0.35;
  scene.environmentIntensity = snap.environment;
  const shire=onIsland() && island?.grid.shire
    ? 1-THREE.MathUtils.smoothstep(Math.hypot(player.x-shireArrival.x,player.z-shireArrival.z),102,158) : 0;
  const vale=onIsland() && island?.grid.shire ? morgulMist(player.x,player.z) : 0;
  anduinMist.value=onIsland() && island?.grid.shire ? Math.max(riverMist(player.x,player.z),vale) : 0;
  const overcast=anduinMist.value*snap.daylight;
  hemi.intensity = snap.ambient+shire*snap.daylight*1.18+overcast*1.52;
  keyLight.intensity*=1-.26*overcast;
  sunAltitude=snap.sunAltitude;
  glow=nightGlow(sunAltitude);
  fortressGlow.value=glow;
  isengardNight.value=glow;
  hemi.color.set(0x819cd4).lerp(skyFill,snap.daylight).lerp(cloudFill,snap.cloudCover*.6*snap.daylight);
  hemi.groundColor.set(0x282c40).lerp(earthBounce,snap.daylight);
  // Combine starlight with the existing hemisphere in linear light, even at new moon.
  const stars=1.05*glow;
  hemi.intensity+=stars;
  hemi.color.lerp(nightSky,stars/hemi.intensity);
  hemi.groundColor.lerp(nightGround,stars/hemi.intensity);
  applyMallQuality();

  const fogDensity = weather === "misty_fog" ? .03 : weather === "rainstorm" ? .016
    : weather === "light_rain" ? .012 : weather === "snow_flurry" ? .011 : .004+.0025*snap.daylight;
  const village = state?.biomeRules.preset==="starter-island"
    ? 1-THREE.MathUtils.smoothstep(Math.hypot(player.x-cafe.x,player.z-cafe.z),30,46) : 0;
  const fog=scene.fog as THREE.FogExp2;
  fog.density=onIsland() ? islandFogDensity(fogDensity,island?.grid.size) : THREE.MathUtils.lerp(fogDensity,Math.max(fogDensity,.018),village*(1-snap.daylight));
  fog.density+=anduinMist.value*(.00142+.046*fogDensity);
  if (renderer.xr.isPresenting) fog.density *= 1.18;
  const palette = skyPalette(snap.sunAltitude, weather, snap.cloudCover);
  const top = sky.material as THREE.ShaderMaterial;
  top.uniforms.top.value.set(palette.top);
  top.uniforms.bottom.value.set(palette.bottom);
  top.uniforms.horizon.value.set(palette.horizon);
  top.uniforms.horizonStrength.value = palette.horizonStrength;
  if (lightning>0) {
    keyLight.color.lerp(flashTint,lightning);
    top.uniforms.top.value.lerp(flashTint,lightning*.16);
    top.uniforms.horizon.value.lerp(flashTint,lightning*.24);
  }
  top.uniforms.top.value.lerp(cloudFill,.55*overcast);
  fog.color.set(palette.horizon).lerp(cloudFill,.5*overcast);
  const ash=mordorCoverage(state?.biomeRules.preset,player.x,player.z);
  if(ash>0){
    keyLight.intensity*=1-.78*ash;
    fillLight.intensity*=1-.78*ash;
    scene.environmentIntensity*=1-.63*ash;
    // Diffuse skylight and ground bounce keep shadows readable between strikes.
    hemi.color.lerp(ashTint.copy(ashNightSky).lerp(ashSky,snap.daylight),ash);
    hemi.groundColor.lerp(ashTint.copy(ashNightGround).lerp(ashGround,snap.daylight),ash);
    hemi.intensity=THREE.MathUtils.lerp(hemi.intensity,3.2,ash)+ash*stormFlash*3.6;
    fog.density+=.00078*ash;
    fog.color.lerp(smoke.set(0x171418).lerp(smokeDay,snap.daylight),ash);
    smoke.lerp(flashTint,.16*stormFlash);
    top.uniforms.bottom.value.lerp(smoke,ash*.93);
    top.uniforms.horizon.value.lerp(smoke,ash*.93);
    top.uniforms.top.value.lerp(smoke,ash*.93);
  }
  if(vale){
    const haze=ashTint.set(0x153137).lerp(smoke.set(0x647882),snap.daylight);
    fog.color.lerp(haze,vale*.88);
    fog.density+=vale*.0029;
    top.uniforms.horizon.value.lerp(haze,vale*.85);
    top.uniforms.top.value.lerp(haze,vale*.8);
    hemi.intensity*=1-.28*vale*snap.daylight;
  }
  outdoorLight.key=keyLight.intensity;
  outdoorLight.fill=fillLight.intensity;
  outdoorLight.hemi=hemi.intensity;
  outdoorLight.env=scene.environmentIntensity;
  outdoorLight.hemiSky.copy(hemi.color);
  outdoorLight.hemiGround.copy(hemi.groundColor);
  outdoorLight.fog.copy(fog.color);
  outdoorLight.fogDensity=fog.density;
  applyCaveLighting();
  if (!renderer.xr.isPresenting) {
    const time=formatClock(atmosphere.timeOfDay), label=weatherLabel(weather);
    if ($("sky-time").textContent!==time) $("sky-time").textContent=time;
    if ($("sky-weather").textContent!==label) $("sky-weather").textContent=label;
  }
}

const outdoorLight={
  key:0,fill:0,hemi:0,env:0,fogDensity:0,
  hemiSky:new THREE.Color(),hemiGround:new THREE.Color(),fog:new THREE.Color(),
};
const caveSky=new THREE.Color(0x07080b),caveGround=new THREE.Color(0x050506),caveFog=new THREE.Color(0x050608);
function applyCaveLighting() {
  caveOriginX.value=origin.x;
  const dark=state?.biomeRules.preset==="middle-earth"?caveDarkness(player.x,player.y,player.z):0;
  keyLight.intensity=outdoorLight.key*(1-dark);
  fillLight.intensity=outdoorLight.fill*(1-dark);
  hemi.intensity=blendCaveLight(outdoorLight.hemi,CAVE_AMBIENT,dark);
  scene.environmentIntensity=outdoorLight.env*(1-dark);
  hemi.color.copy(outdoorLight.hemiSky).lerp(caveSky,dark);
  hemi.groundColor.copy(outdoorLight.hemiGround).lerp(caveGround,dark);
  const fog=scene.fog as THREE.FogExp2;
  fog.color.copy(outdoorLight.fog).lerp(caveFog,dark);
  fog.density=blendCaveLight(outdoorLight.fogDensity,Math.min(outdoorLight.fogDensity,.006),dark);
  headlamp.angle=Math.PI/7.2+dark*.16;
  headlamp.distance=48+dark*22;
  headlampFill.distance=10+dark*10;
  if (headlampOn) {
    headlamp.intensity=9.2+dark*18;
    headlampFill.intensity=1.15+dark*3.2;
  } else {
    headlamp.intensity=0;
    headlampFill.intensity=0;
  }
}

function changeSky(field:"time"|"weather") {
  atmosphere=randomizeSky(atmosphere,field);
  applyEnvironment();
  if (!state) return;
  state.environment = { ...state.environment, timeOfDay: atmosphere.timeOfDay, weather: atmosphere.weather };
  if (role === "visitor" || play.active) return;
  void api("/api/environment", { timeOfDay: atmosphere.timeOfDay, weather: atmosphere.weather }).then((environment: EnvironmentState) => {
    if (!state) return;
    state.environment = { ...state.environment, ...environment };
    seenAtmosphereEpoch = environment.atmosphereEpoch ?? seenAtmosphereEpoch;
  }).catch(() => undefined);
}

function adoptServerAtmosphere() {
  if (!state) return;
  const epoch = state.environment.atmosphereEpoch ?? 0;
  if (!atmosphereReady) {
    atmosphereReady = true;
    seenAtmosphereEpoch = epoch;
    return;
  }
  if (epoch <= seenAtmosphereEpoch) return;
  seenAtmosphereEpoch = epoch;
  atmosphere = {
    ...atmosphere,
    timeOfDay: state.environment.timeOfDay,
    weather: normalizeWeather(state.environment.weather),
    targetWeather: normalizeWeather(state.environment.weather),
    blend: 1,
    epoch,
  };
}

function fillTemplates() {
  if (!state) return;
  const select = $("template-select") as HTMLSelectElement;
  const current = select.value;
  select.replaceChildren();
  for (const {name,items} of shelves(state.templates)) {
    const group = document.createElement("optgroup");
    group.label = name;
    for (const item of items) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      group.append(option);
    }
    select.append(group);
  }
  if (current && state.templates.some(t=>t.id===current)) select.value = current;
}

function selectObject(id: string | null) {
  selectedId = id;
  if (!id?.startsWith("exhibit-") || state?.biomeRules.preset !== "object-mall") return;
  const exhibit = state.objects.find(o=>o.id===id);
  if (exhibit) {
    ($("template-select") as HTMLSelectElement).value = exhibit.templateId;
    $("mall-help").textContent = exhibit.name+" selected. Switch worlds and use Place to make a copy.";
  }
}

function rebuildObjects() {
  if (!state) return;
  hobbits.sync(state.objects,state.worldId);
  gandalf.sync(state.objects,state.worldId);
  orcs.sync(state.objects,state.worldId);
  objectGroup.clear();
  for (const object of state.objects) {
    const mesh = makeObjectMesh(object);
    if (mesh) {
      freezeStatic(mesh);
      objectGroup.add(mesh);
    }
  }
}

function rebuildWater() {
  for(const mesh of waterGroup.children)if(mesh instanceof THREE.Mesh && mesh!==inland)mesh.geometry.dispose();
  waterGroup.clear();
  if(onIsland() && inland){
    inland.position.set(-origin.x,0,-origin.z);
    inland.renderOrder=-2;
    waterGroup.add(inland);
  }
  const allPoints: Vec3[] = [];
  for (const path of waterPaths) {
    const ribbon = new THREE.Mesh(buildWaterRibbon(path.points, origin.x, origin.z), streamMaterial);
    ribbon.receiveShadow = false;
    ribbon.castShadow = false;
    ribbon.matrixAutoUpdate = false;
    ribbon.updateMatrix();
    ribbon.renderOrder=-2;
    waterGroup.add(ribbon);
    allPoints.push(...path.points);
    if (path.basin) {
      const pond = new THREE.Mesh(new THREE.CircleGeometry(2.4 + path.points.length * 0.02, 28), streamMaterial);
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(path.basin.x - origin.x, path.basin.y + 0.05, path.basin.z - origin.z);
      pond.renderOrder=-2;
      waterGroup.add(pond);
    }
  }
  audio.setWater(allPoints);
}

const freeChunks=new Map<number,THREE.Mesh[]>();
function recycleChunk(mesh:THREE.Mesh){
  terrainGroup.remove(mesh);
  const res=mesh.userData.res;
  let pool=freeChunks.get(res);
  if(!pool)freeChunks.set(res,pool=[]);
  if(pool.length<32)pool.push(mesh);
  else mesh.geometry.dispose();
}

function refreshChunks(force = false) {
  if (!state) return;
  if(force)lawnDirty=true;
  if(landscape && !onIsland())terrainGroup.remove(landscape.terrain.group);
  if (onIsland() || state.biomeRules.preset === "object-mall") {
    if(onIsland() && landscape){
      const {terrain}=landscape;
      if(!terrain.group.parent)terrainGroup.add(terrain.group);
      terrain.group.position.set(-origin.x,0,-origin.z);
      terrain.update(player.x,player.z,deltas,force);
      if(force || wireframeOn())applyWireframe(terrain.group);
      if(!force)return;
    }
    for (const mesh of chunks.values()) {
      recycleChunk(mesh);
    }
    chunks.clear();
    rebuildVegetation();
    if (wireframeOn()) applyWireframe(arcade);
    return;
  }
  const { chunkX, chunkZ } = worldToChunk(player.x, player.z);
  const needed = new Set<string>();
  const regions=terrainRegions(chunkX,chunkZ,state.biomeRules.preset==="starter-island");
  const resolutionAt=(x:number,z:number)=>{
    const d=Math.max(Math.abs(x-chunkX),Math.abs(z-chunkZ));
    const village=regions[1];
    if(d<=2 || (village && x>=village[0] && x<=village[1] && z>=village[2] && z<=village[3]))
      return heightResolution(deltas.get(chunkKey(x,z)));
    return lodResolution(d);
  };
  for(const [left,right,top,bottom] of regions){
    for(let z=top;z<=bottom;z++)for(let x=left;x<=right;x++){
      const key = `${x},${z}`;
      if(needed.has(key)) continue;
      needed.add(key);
      const res=resolutionAt(x,z);
      const neighborRes=resolutionAt;
      const neighbors = { west: neighborRes(x-1,z), east: neighborRes(x+1,z), south: neighborRes(x,z-1), north: neighborRes(x,z+1) };
      const seam = `${neighbors.west},${neighbors.east},${neighbors.south},${neighbors.north}`;
      const existing = chunks.get(key);
      if (existing && !force && existing.userData.res === res && existing.userData.originX === origin.x && existing.userData.originZ === origin.z && existing.userData.seam === seam) continue;
      if(existing)recycleChunk(existing);
      const reused=freeChunks.get(res)?.pop();
      const geometry=buildChunkGeometry(x,z,state.biomeRules,deltas,res,origin.x,origin.z,neighbors,reused?.geometry);
      const mesh=reused??new THREE.Mesh(geometry,terrainMaterial);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.userData = { res, originX: origin.x, originZ: origin.z, chunkX: x, chunkZ: z, seam, neighbors };
      mesh.frustumCulled = true;
      terrainGroup.add(mesh);
      chunks.set(key, mesh);
      if (wireframeOn()) applyWireframe(mesh);
    }
  }
  for (const [key, mesh] of chunks) {
    if (!needed.has(key)) {
      recycleChunk(mesh);
      chunks.delete(key);
    }
  }
  rebuildVegetation();
  if (wireframeOn()) {
    applyWireframe(terrainGroup);
    applyWireframe(vegGroup);
    applyWireframe(arcade);
  }
}

function rebuildVegetation() {
  if (!state) return;
  vegGroup.clear();
  arcade.position.set(-origin.x,5,-origin.z);
  if (gate && door) {
    gate={...gate,y:groundY(gate.x,gate.z)};
    door.root.position.set(gate.x-origin.x,gate.y,gate.z-origin.z);
  }
  if (onIsland() || state.biomeRules.preset === "object-mall") {
    rebuildChristmas();
    cacheVegObstacles();
    return;
  }
  const excluded=plantTrees(state,vegGroup,player,origin,deltas,gate);
  rebuildGroundDetail(excluded);
  rebuildChristmas();
  cacheVegObstacles();
}

const vegObstacles: Obstacle[] = [];
let staticObstacles: Obstacle[] = [];
let obstacleSignature = 0;
const alienScratch: Obstacle[] = [];

function cacheVegObstacles() {
  vegObstacles.length = 0;
  for (const child of vegGroup.children) {
    const ids = child.userData.ids as string[] | undefined;
    if (!ids?.length) continue;
    const kind = ids[0].startsWith("veg:rock:") ? "rock" : ids[0].startsWith("veg:oak:") || ids[0].startsWith("veg:pine:") ? "tree" : "";
    if (!kind) continue;
    for (const id of ids) {
      if (vegObstacles.some((obstacle) => obstacle.id === id)) continue;
      const match = /^veg:(?:oak|pine|rock):(-?[\d.]+),(-?[\d.]+)$/.exec(id);
      if (!match) continue;
      vegObstacles.push({ id, x: Number(match[1]), z: Number(match[2]), radius: kind === "rock" ? 0.42 : 0.64 });
    }
  }
  obstacleSignature = 0;
}

function refreshStaticObstacles() {
  if (!state) return;
  let signature = state.objects.length + vegObstacles.length * 17;
  const mix=(n:number)=>{signature=(Math.imul(signature,31)+Math.round(n*1000))|0;};
  for (const object of state.objects) {
    mix(object.position.x);mix(object.position.z);
    mix(object.rotation.y);mix(object.rotation.w);
    mix(object.scale.x);mix(object.scale.z);
    mix(object.props.destroyed===true?1:0);
    mix(Number(object.props.brokenPosts ?? 0));
    for(let i=0;i<object.id.length;i++)mix(object.id.charCodeAt(i));
  }
  if (signature === obstacleSignature && staticObstacles.length) return;
  obstacleSignature = signature;
  staticObstacles = collectObstacles(state.objects.filter((object) => !alienRuns(object)), vegObstacles);
}

function alienObstacles(selfId: string) {
  alienScratch.length = 0;
  for (const obstacle of staticObstacles) alienScratch.push(obstacle);
  if (!state) return alienScratch;
  for (const object of state.objects) {
    if (object.id === selfId || !alienRuns(object) || object.props.destroyed === true) continue;
    const live = alienPose(object.id) ?? object.position;
    alienScratch.push({ id: object.id, x: live.x, z: live.z, radius: ALIEN_RADIUS });
  }
  return alienScratch;
}

let obstacleFrame=-1;
function elevationAboveWater(x:number,z:number){
  if(!state)return 0;
  return sampleHeight(x,z,state.biomeRules,deltas)-state.biomeRules.waterLevel;
}

function driveAlien(mesh: THREE.Object3D, object: { id: string; templateId?: string; position: { x: number; y: number; z: number } }, seconds: number, dt: number) {
  if(obstacleFrame!==seconds){refreshStaticObstacles();obstacleFrame=seconds;}
  const body=patrolAlien(object,dt,alienObstacles(object.id),elevationAboveWater);
  if(body.pause>0){
    mesh.position.set(body.x-origin.x,body.goal?settleWalker(object.id, body.x, body.z, mesh.position.y, dt):object.position.y,body.z-origin.z);
    mesh.updateMatrix();
    return;
  }
  const ahead = { x: body.x + Math.sin(body.heading) * 0.2, z: body.z + Math.cos(body.heading) * 0.2 };
  runGrey(mesh, body.exploration?.stride ?? seconds, origin.x, origin.z, (x, z) => settleWalker(object.id, x, z, mesh.position.y, dt), { x: body.x, z: body.z }, ahead);
}

function plantTrees(state:WorldState,group:THREE.Group,center:Vec3,origin:{x:number;z:number},
                    deltas:Map<string,TerrainChunkDelta>,gate?:Vec3) {
  const { chunkX, chunkZ } = worldToChunk(center.x, center.z);
  const excluded = new Set([...state.portalAway ?? [], ...state.destroyedVeg ?? [], ...state.objects.map(o=>o.id)]);
  const placements: Array<{ x: number; y: number; z: number; s: number; oak: boolean; seed: number }> = [];
  for (let z = chunkZ - 3; z <= chunkZ + 3; z++) {
    for (let x = chunkX - 3; x <= chunkX + 3; x++) {
      for (let i = 0; i < 10; i++) {
        const wx = x * CHUNK_SIZE + hash2(x * 17 + i, z * 9, state.biomeRules.seed) * CHUNK_SIZE;
        const wz = z * CHUNK_SIZE + hash2(x * 5, z * 13 + i, state.biomeRules.seed + 4) * CHUNK_SIZE;
        if (state.biomeRules.preset==="starter-island" && Math.hypot(wx-cafe.x,wz-cafe.z)<25) continue;
        if (gate && inApproach(wx,wz,gate,2)) continue;
        const height = sampleHeight(wx, wz, state.biomeRules, deltas);
        if (state.destroyedVeg?.includes(`veg:${wx.toFixed(1)},${wz.toFixed(1)}`)) continue;
        if (!canGrowTrees(height, state.biomeRules)) continue;
        const biome = biomeAt(wx, wz, state.biomeRules, deltas);
        const snowy = christmasMask(wx, wz) > 0.25;
        if (mordorCoverage(state.biomeRules.preset, wx, wz) > 0.2) continue;
        if (!snowy && biome.biome !== "forest" && biome.biome !== "grass") continue;
        if (snowy && biome.biome !== "snow") continue;
        if (snowy && state.biomeRules.preset==="starter-island" &&
            (market.some(s=>Math.hypot(wx-s.x,wz-s.z)<2.7) || nearRunnerPath(wx,wz))) continue;
        placements.push({
          x: wx,
          y: height,
          z: wz,
          s: 0.8 + hash2(i, x + z, 3) * 0.6,
          oak: !snowy && hash2(i, x * 3, z) > 0.62,
          seed: wx * 13.1 + wz * 7.7,
        });
      }
    }
  }
  for (const oak of [false, true]) {
    const key = (item: typeof placements[number]) => `veg:${oak?"oak":"pine"}:${item.x.toFixed(1)},${item.z.toFixed(1)}`;
    const subset = placements.filter((item) => item.oak === oak && !excluded.has(key(item)));
    const ids = subset.map(key);
    if (!subset.length) continue;
    const proto = treePrototype(oak ? "oak" : "pine", 1);
    proto.updateMatrixWorld(true);
    proto.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const mesh = new THREE.InstancedMesh(child.geometry, child.material, subset.length);
      const dummy = new THREE.Object3D();
      subset.forEach((item, index) => {
        dummy.position.set(item.x - origin.x, item.y, item.z - origin.z);
        dummy.rotation.set(0, item.seed, 0);
        dummy.scale.setScalar(item.s);
        dummy.updateMatrix();
        const local = child.matrixWorld.clone().premultiply(dummy.matrix);
        (mesh.userData.offsets ??= [])[index] = new THREE.Vector3().setFromMatrixPosition(local).sub(dummy.position);
        mesh.setMatrixAt(index, local);
      });
      const foliage = child.name === "foliage";
      mesh.userData.ids = ids;
      mesh.userData.foliage = foliage;
      mesh.userData.structure = !foliage;
      mesh.castShadow = shouldCastShadow(foliage ? "foliage" : "structure", renderer.xr.isPresenting);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.instanceMatrix.needsUpdate = true;
      group.add(mesh);
    });
  }
  return excluded;
}

function rebuildChristmas() {
  if (!state) return;
  christmasGroup.clear();
  if ((state.biomeRules.preset ?? "starter-island") !== "starter-island") {
    christmasWorld = null;
    return;
  }
  christmasWorld = buildChristmasVillage(state.biomeRules, deltas, origin.x, origin.z);
  christmasGroup.add(christmasWorld.group);
  syncVillage();
}

function syncVillage() {
  for (const child of christmasWorld?.group.children ?? []) {
    const id = child.userData.objectId;
    if (!id) continue;
    const saved = state?.objects.find(o=>o.id===id);
    child.visible = !!saved && !saved.props.destroyed;
    if (saved) syncPosts(child,Number(saved.props.brokenPosts ?? 0));
    if (saved) {
      child.position.set(saved.position.x-origin.x, saved.position.y, saved.position.z-origin.z);
      child.userData.restRotation ??= child.quaternion.clone();
      const q = saved.rotation;
      child.quaternion.set(q.x,q.y,q.z,q.w).multiply(child.userData.restRotation);
      child.updateMatrix();
    }
  }
}

function objectIdFromHit(object: THREE.Object3D | null): string | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (typeof current.userData.objectId === "string") return current.userData.objectId;
    current = current.parent;
  }
  return null;
}

// Capture live transforms before hot sync removes destroyed actors or
// rebuilds vegetation. The same transition handles visitors and remote hits.
function syncDestruction(previous:WorldState|null,next:WorldState){
  if(!previous || previous.worldId!==next.worldId)return;
  const intact=new Set(previous.objects.filter(o=>!o.props.destroyed).map(o=>o.id));
  for(const o of next.objects){
    if(!o.props.destroyed || !intact.has(o.id))continue;
    const root=(villageOnly(o)?christmasWorld?.group:objectGroup)?.children.find(c=>c.userData.objectId===o.id);
    if(o.props.crushed){
      if(root){
        root.userData.crushFade = performance.now() + 900;
      }
    } else if(root) collapse.drop(root,Number(o.props.brokenPosts??0),origin);
    if(!o.props.crushed) audio.effect("break",livePosition(o,groundY));
  }
  const removed=new Set(previous.destroyedVeg);
  for(const id of next.destroyedVeg??[]){
    if(removed.has(id))continue;
    collapse.drop(vegGroup,0,origin,id);
    const [x,z]=id.split(":").at(-1)!.split(",").map(Number);
    audio.effect("break",{x,y:groundY(x,z),z});
  }
}

// Keep fire outside the raycast roots so it cannot shield a burning object.
const burns=new Map<string,{flame:ReturnType<typeof combustion>; offset:THREE.Vector3;
  until:number; retry:number; slot:number}>();
let burnSlot=6;
function syncBurns(next:WorldState) {
  const active=new Set<string>();
  for (const o of next.objects) {
    if (!o.props.burning || o.props.destroyed) continue;
    active.add(o.id);
    const until=Number(o.props.torchUntil ?? 0);
    let burn=burns.get(o.id);
    if (!burn) {
      const flame=combustion();
      flame.renderOrder=4;
      flame.visible=false;
      scene.add(flame);
      burn={flame,offset:new THREE.Vector3(),until,retry:0,slot:burnSlot++};
      burns.set(o.id,burn);
    }
    burn.until=until;
    const offset=o.props.torchOffset as Vec3|undefined;
    if (offset && Number.isFinite(offset.x+offset.y+offset.z)) burn.offset.copy(offset);
    else burn.offset.set(0,.5,0);
  }
  for (const [id,burn] of burns) {
    if (active.has(id)) continue;
    scene.remove(burn.flame);
    burn.flame.geometry.dispose();
    burn.flame.material.dispose();
    audio.fire(burn.slot,null,0);
    burns.delete(id);
  }
}

function animateBurns(clock:number) {
  if (!burns.size) return;
  const now=Date.now();
  for (const [id,burn] of burns) {
    const root=objectGroup.children.find(o=>o.userData.objectId===id) ??
      christmasWorld?.group.children.find(o=>o.userData.objectId===id);
    const {flame,until}=burn;
    flame.visible=!!root?.visible;
    if (root && flame.visible) {
      flame.position.copy(root.position).add(burn.offset);
      flame.position.y-=.055;
      flame.material.uniforms.seconds.value=clock+burn.slot;
      flame.scale.setScalar(until ? .55+.95*THREE.MathUtils.clamp(1-(until-now)/4000,0,1) : .68);
    }
    if (until && now>=until && now>=burn.retry && (role!=="visitor" || localPhysics.ownsBurn(id))) {
      burn.retry=now+3000;
      void applyInteract(id,"burnout",20).catch(console.warn);
    }
  }
}

const restingOn = new Map<string, string>();

const docks: WorldObject[] = [];
const motion = new BodyMotion();
const seated = new StackContacts();
const bottomOffsets = new Map<string, number>();

function resetBodies() {
  docks.length = 0;
  for (const object of state?.objects ?? []) if (object.templateId === "dock" || object.templateId===BRIDGE || fortressSite(object.templateId)) docks.push(object);
  seated.clear();
  bottomOffsets.clear();
}

function topSurfaceExists(supportId: string) {
  const support = state?.objects.find((object) => object.id === supportId);
  return Boolean(support && !support.props.destroyed);
}

function bodyMesh(id: string) {
  return objectGroup.children.find(child => child.userData.objectId === id)
    ?? christmasWorld?.group.children.find(child => child.userData.objectId === id);
}

function fadeCrushed() {
  const now = performance.now();
  for (const group of [objectGroup, christmasWorld?.group]) {
    if (!group) continue;
    for (const child of group.children) {
      const until = Number(child.userData.crushFade ?? 0);
      if (!until) continue;
      if (now < until) child.visible = true;
      else child.visible = false;
    }
  }
}

function tickBodies(dt: number, time: number) {
  if (!state) return;
  for (const object of state.objects) {
    const { id, templateId, position, rotation } = object;
    if (residentTemplates.has(templateId) || !motion.active(object, player)) continue;
    if (heldId === id || xrSystem.manipulating(id)) continue;
    if (object.props.destroyed || restingOn.has(id)) {
      motion.stop(id);
      continue;
    }
    // Docks provide a deck, and patrols sample water at their live coordinates
    // in settleWalker, independent of the saved home position.
    if (templateId === "dock" || templateId===BRIDGE || fortressSite(templateId) || (templateId === "village-grey" && bodyMesh(id)?.userData.patrol)) {
      motion.stop(id);
      continue;
    }
    let offset = 0;
    if (rotation.x || rotation.z) {
      const mesh = bodyMesh(id);
      if (mesh) {
        offset = bottomOffsets.get(id) ?? (visibleBottom(mesh) - mesh.position.y);
        bottomOffsets.set(id, offset);
      }
    }
    const { x, y, z } = position;
    const next = motion.step(object, meshHeightAt(x,z), waterAt(x,z), state.objects, dt, time, offset);
    if (next === y) continue;
    position.y = next;
    const mesh = bodyMesh(id);
    if (mesh) {
      mesh.position.y = next;
      mesh.updateMatrix();
    }
  }
}

function wakeResting(dt: number) {
  if (!state || !restingOn.size) return;
  for (const [id, supportId] of restingOn) {
    const object = state.objects.find((item) => item.id === id);
    if (!object || object.props.destroyed) { restingOn.delete(id); seated.delete(id);continue; }
    if (heldId === id || xrSystem.manipulating(id)) { seated.delete(id); continue; }
    const mesh = bodyMesh(id);
    const supportMesh = bodyMesh(supportId);
    if (seated.resolve(id, topSurfaceExists(supportId), mesh, supportMesh)) {
      if (mesh && supportMesh) object.position.y = mesh.position.y;
      continue;
    }
    const { x, y, z } = object.position;
    const ground = groundY(x, z, y);
    const level = waterAt(x, z);
    const floor = ground < level ? equilibriumY(object, level, ground) : ground;
    const bottom = mesh ? visibleBottom(mesh) : object.position.y;
    const gap = Math.max(0, bottom - floor);
    const fall = Math.min(gap, Math.max(1.2, gap * 8) * dt);
    const nextY = object.position.y - fall;
    object.position.y = nextY;
    if (mesh) { mesh.position.y = nextY; mesh.updateMatrix(); }
    if (fall === gap) {
      restingOn.delete(id);
      motion.wake(id);
      const drop = { x: object.position.x, y: nextY, z: object.position.z };
      if (role === "visitor") localPhysics.move(id, drop);
      else void api("/api/objects/move", { id, position: drop, rotation: object.rotation, worldId: state.worldId });
    }
  }
}

async function applyInteract(objectId: string, kind: ForceKind, force: number, direction?: {x:number;y:number;z:number}, impact?: THREE.Vector3, crusherId?: string) {
  const worldId=state?.worldId;
  const input={kind,force,direction:direction??{x:-Math.sin(player.yaw),y:.25,z:-Math.cos(player.yaw)}};
  if(hobbits.hit(objectId,input) || gandalf.hit(objectId,input) || orcs.hit(objectId,input))return;
  if (kind==="torch" && burns.get(objectId)?.until) return;
  if (kind==="crush") {
    const crusher = state?.objects.find((object) => object.id === crusherId);
    const target = state?.objects.find((object) => object.id === objectId);
    if (!crusher || !target) return;
    force = crushForce(crusher, target, force);
    if (force <= 0) return;
  }
  if (role === "visitor") {
    if (!state) return;
    localPhysics.hit(state, objectId, {kind, force, direction, point:impact},groundY);
    renderLocalChanges();
    return;
  }
  const source = /^veg:[a-z]+:(-?[\d.]+),(-?[\d.]+)$/.exec(objectId);
  const x = Number(source?.[1]), z = Number(source?.[2]);
  const point = kind!=="torch" && source && !state?.objects.some(o=>o.id===objectId) ? {x,y:groundY(x,z),z} : impact;
  await api("/api/physics/force", {
    worldId, point,
    objectId,
    force,
    kind,
    direction: direction ?? { x: -Math.sin(player.yaw), y: 0.25, z: -Math.cos(player.yaw) },
  });
  if (worldId!==state?.worldId) return;
  const world = await api("/api/world");
  if (state && world.worldId===worldId && state.worldId===worldId && world.revision>=state.revision) applyState(world, world.waterPaths, true);
}

function bindInteractBar() {
  document.querySelectorAll<HTMLButtonElement>("#interact-bar button").forEach((button) => {
    button.onclick = async () => {
      const act = button.dataset.act ?? "punch";
      if (act === "restore") {
        if (role === "visitor") return;
        await api("/api/physics/restore", {});
        const world = await api("/api/world");
        applyState(world, world.waterPaths, true);
        return;
      }
      interact = act as typeof interact;
      document.querySelectorAll("#interact-bar button").forEach((item) => item.classList.toggle("active", item === button));
    };
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "f" || event.key === "F") {
      const target = nearestInteractable();
      if (target) void applyInteract(target, "punch", 16);
    }
  });
}

function nearestInteractable(): string | null {
  if (!state) return null;
  let best: { id: string; d: number } | null = null;
  for (const object of state.objects) {
    if (object.props.destroyed === true) continue;
    const live=residentRoot(object.id);
    if(live && !live.visible)continue;
    const d = live?Math.hypot(live.position.x+origin.x-player.x,live.position.z+origin.z-player.z)
      :Math.hypot(object.position.x - player.x, object.position.z - player.z);
    if (d < 4.5 && (!best || d < best.d)) best = { id: object.id, d };
  }
  return best?.id ?? null;
}

async function handlePhysicsClick(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...objectGroup.children, ...hobbits.group.children, ...gandalf.group.children, ...orcs.group.children, ...christmasGroup.children, ...vegGroup.children], true);
  const hit = hits.find(h=>targetId(h));
  if(interact!=="grab" && interact!=="throw" && collapse.targets.length){
    const shard=raycaster.intersectObjects(collapse.targets,false)[0];
    if(shard && shard.distance<(hit?.distance??Infinity) &&
        shard.distance<(raycaster.intersectObjects(terrainGroup.children,true)[0]?.distance??Infinity))
      return collapse.strike(shard.object,raycaster.ray.direction,origin);
  }
  if (!hit) return false;
  let id = targetId(hit) ?? objectIdFromHit(hit.object);
  const vegHit = hit.object.parent === vegGroup || hit.object.parent?.parent === vegGroup;
  if (!id && vegHit) {
    const wx = hit.point.x + origin.x;
    const wz = hit.point.z + origin.z;
    id = `veg:${wx.toFixed(1)},${wz.toFixed(1)}`;
  }
  if (interact === "grab") {
    if (id) heldId = await takeMallCopy(id);
    return true;
  }
  if (interact === "throw") {
    const target = id ?? nearestInteractable();
    if (heldId && target && target !== heldId) await applyInteract(target, "throw", 28);
    else if (heldId) await applyInteract(heldId, "throw", 18);
    heldId = null;
    return true;
  }
  if (!id) return false;
  const kind: ForceKind = interact === "blast" || interact === "slash" || interact === "heat" ? interact : "punch";
  const force = kind === "blast" ? 48 : kind === "slash" ? 22 : kind === "heat" ? 18 : 14;
  const impact=hit.point.clone();
  impact.x+=origin.x;
  impact.z+=origin.z;
  await applyInteract(id, kind, force, undefined, impact);
  return true;
}

const details: Record<string, THREE.Mesh> = {
  tuft: new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 4), new THREE.MeshStandardMaterial({ color: "#3f7a34", roughness: 0.9 })),
  rock: new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: "#7a756e", roughness: 0.92 })),
  flower: new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshStandardMaterial({ color: "#e7d36a", roughness: 0.7 })),
};
function rebuildGroundDetail(excluded: Set<string>) {
  if (!state) return;
  const { chunkX, chunkZ } = worldToChunk(player.x, player.z);
  const tufts: THREE.Matrix4[] = [];
  const rocks: THREE.Matrix4[] = [];
  const flowers: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let z = chunkZ - 2; z <= chunkZ + 2; z++) {
    for (let x = chunkX - 2; x <= chunkX + 2; x++) {
      for (let i = 0; i < 16; i++) {
        const wx = x * CHUNK_SIZE + hash2(x * 11 + i, z * 7, state.biomeRules.seed + 5) * CHUNK_SIZE;
        const wz = z * CHUNK_SIZE + hash2(x * 3, z * 19 + i, state.biomeRules.seed + 8) * CHUNK_SIZE;
        if (christmasMask(wx, wz) > 0.1 || (state.biomeRules.preset==="starter-island" && Math.hypot(wx-cafe.x,wz-cafe.z)<42)) continue;
        if (gate && inApproach(wx,wz,gate,2)) continue;
        const height = sampleHeight(wx, wz, state.biomeRules, deltas);
        const biome = biomeAt(wx, wz, state.biomeRules, deltas).biome;
        const ash = mordorCoverage(state.biomeRules.preset, wx, wz);
        if (ash > 0.2) {
          if (i % 3 !== 0) continue;
          dummy.position.set(wx - origin.x, height, wz - origin.z);
          dummy.rotation.set(0, hash2(i, x + z, 2) * Math.PI, 0);
          dummy.scale.setScalar(0.55 + hash2(i, z, 4) * 0.5);
          dummy.updateMatrix();
          rocks.push(dummy.matrix.clone());
          continue;
        }
        if (biome !== "grass" && biome !== "forest") continue;
        dummy.position.set(wx - origin.x, height, wz - origin.z);
        dummy.rotation.set(0, hash2(i, x + z, 2) * Math.PI, 0);
        dummy.scale.setScalar(0.7 + hash2(i, z, 4) * 0.6);
        dummy.updateMatrix();
        if (i % 5 === 0) rocks.push(dummy.matrix.clone());
        else if (i % 4 === 0) flowers.push(dummy.matrix.clone());
        else tufts.push(dummy.matrix.clone());
      }
    }
  }
  const addInstances = (input: THREE.Matrix4[], kind: string) => {
    const {geometry,material} = details[kind];
    const ids: string[] = [];
    const matrices = input.filter(m=>{
      const id = `veg:${kind}:${(m.elements[12]+origin.x).toFixed(1)},${(m.elements[14]+origin.z).toFixed(1)}`;
      if (excluded.has(id)) return false;
      ids.push(id);
      return true;
    });
    if (!matrices.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.userData.ids = ids;
    mesh.userData.offsets = matrices.map(()=>new THREE.Vector3());
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.foliage = false;
    mesh.userData.structure = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    vegGroup.add(mesh);
  };
  addInstances(tufts,"tuft");
  addInstances(rocks,"rock");
  addInstances(flowers,"flower");
}

function maybeShiftOrigin() {
  if (Math.hypot(player.x - origin.x, player.z - origin.z) < 256) return;
  const previous = { ...origin };
  origin = { x: Math.round(player.x / CHUNK_SIZE) * CHUNK_SIZE, z: Math.round(player.z / CHUNK_SIZE) * CHUNK_SIZE };
  if (renderer.xr.isPresenting) {
    xrRig.position.x -= origin.x - previous.x;
    xrRig.position.z -= origin.z - previous.z;
    xrRig.updateMatrixWorld(true);
  }
  ocean.position.set(-origin.x, state?.biomeRules.waterLevel ?? 1.6, -origin.z);
  ocean.updateMatrix();
  refreshChunks(!onIsland());
  rebuildObjects();
  rebuildWater();
}

function meshHeightAt(x: number, z: number) {
  if (!state) return 0;
  const sampled = sampleHeight(x, z, state.biomeRules, deltas);
  if(onIsland())return sampled;
  const chunkX=Math.floor(x/CHUNK_SIZE),chunkZ=Math.floor(z/CHUNK_SIZE);
  const mesh = chunks.get(`${chunkX},${chunkZ}`);
  const position = mesh?.geometry.getAttribute("position");
  const res = Number(mesh?.userData.res ?? 0);
  if (!mesh || !position || res < 1) return sampled;
  const localX = x - chunkX * CHUNK_SIZE;
  const localZ = z - chunkZ * CHUNK_SIZE;
  const gx = (localX / CHUNK_SIZE) * res;
  const gz = (localZ / CHUNK_SIZE) * res;
  const x0 = Math.max(0, Math.min(res - 1, Math.floor(gx)));
  const z0 = Math.max(0, Math.min(res - 1, Math.floor(gz)));
  const tx = gx - x0;
  const tz = gz - z0;
  const verts = res + 1;
  const i=z0*verts+x0;
  const a=position.getY(i)*(1-tx)+position.getY(i+1)*tx;
  const b=position.getY(i+verts)*(1-tx)+position.getY(i+verts+1)*tx;
  const meshY = a * (1 - tz) + b * tz;
  return Number.isFinite(meshY) ? Math.max(sampled, meshY) : sampled;
}

function groundY(x: number, z: number, currentY = player.y) {
  if (!state) return 0;
  return supportHeight(x, z, currentY, meshHeightAt(x, z), waterAt(x,z), state.objects);
}

let playerVy = 0;
const walkerVy = new Map<string, number>();

function standOnGround() {
  player.y = groundY(player.x, player.z, Math.max(player.y, groundY(player.x, player.z, player.y + 2)));
  playerVy = 0;
}

function settlePlayer(dt: number) {
  if (!state) return;
  const support = groundY(player.x, player.z, player.y);
  const next = stepWalker(player.y, playerVy, support, dt, waterAt(player.x,player.z));
  player.y = next.y;
  playerVy = next.vy;
}

function settleWalker(id: string, x: number, z: number, y: number, dt: number) {
  if (!state) return y;
  const support = groundY(x, z, y);
  const next = stepWalker(y, walkerVy.get(id) ?? 0, support, dt, waterAt(x,z));
  walkerVy.set(id, next.vy);
  return next.y;
}

function resetMapView() {
  mapPan = { x: 0, z: 0 };
  mapScale = onIsland()?280/island!.grid.size:0.65;
  drawMap();
}

function updateCamera() {
  const eye = 1.62;
  avatar.visible = rig.mode === "third" && !renderer.xr.isPresenting;
  avatar.position.set(player.x - origin.x, player.y, player.z - origin.z);
  avatar.rotation.y = player.yaw;
  if (renderer.xr.isPresenting) {
    avatar.visible = false;
    return;
  }
  const watched = watchSession().pose;
  if (watchSession().enabled && watched) {
    avatar.visible = false;
    camera.position.set(watched.x - origin.x, watched.y, watched.z - origin.z);
    camera.rotation.set(watched.pitch, watched.yaw, 0, "YXZ");
    return;
  }
  xrRig.position.set(0, 0, 0);
  xrRig.rotation.set(0, 0, 0);
  if (rig.mode === "first") {
    camera.position.set(player.x - origin.x, player.y + eye, player.z - origin.z);
    camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
  } else {
    const dist = rig.distance;
    const yaw = player.yaw + rig.azimuth;
    const cx = player.x - origin.x + Math.sin(yaw) * dist + Math.cos(player.yaw) * rig.shoulder;
    const cz = player.z - origin.z + Math.cos(yaw) * dist - Math.sin(player.yaw) * rig.shoulder;
    const desiredY = player.y + eye + rig.elevation * 2.4;
    const cy=onIsland()?Math.max(desiredY,meshHeightAt(cx+origin.x,cz+origin.z)+.65):desiredY;
    camera.position.set(cx, cy, cz);
    camera.lookAt(player.x - origin.x, player.y + (onIsland()?eye+rig.elevation*2.4+dist*.24:1.35), player.z - origin.z);
  }
}

function sizeMapCanvas(map: HTMLCanvasElement) {
  const cssWidth = Math.round(map.getBoundingClientRect().width || map.clientWidth || 0);
  if (cssWidth < 8) return false;
  const cssHeight = Math.max(8, Math.round(cssWidth * 420 / 640));
  if (map.width !== cssWidth || map.height !== cssHeight) {
    map.width = cssWidth;
    map.height = cssHeight;
  }
  map.style.height = `${cssHeight}px`;
  return true;
}

let mapCache:ImageData|undefined;
let mapKey="";
function drawMap() {
  if (!state) return;
  const map = $("jump-map") as HTMLCanvasElement;
  if (!sizeMapCanvas(map)) {
    if (mapDrawTries < 40) {
      mapDrawTries += 1;
      requestAnimationFrame(() => drawMap());
    }
    return;
  }
  mapDrawTries = 0;
  const ctx = map.getContext("2d");
  if (!ctx) return;
  const w = map.width;
  const h = map.height;
  if (w < 2 || h < 2) return;
  const span = 280 / mapScale;
  const key=[w,h,mapView,mapPan.x,mapPan.z,span].join(",");
  if(!mapCache || mapKey!==key){
    mapKey=key;
    const image=mapCache=ctx.createImageData(w,h);
    const waterLevel = state.biomeRules.waterLevel;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const wx = mapPan.x + ((px / w) - 0.5) * span;
        const wz = mapPan.z + ((py / h) - 0.5) * span;
        const info = biomeAt(wx, wz, state.biomeRules, deltas);
        if(onIsland() && info.height<waterAt(wx,wz))info.biome="water";
        let r = 13, g = 61, b = 110;
        if (mapView === "satellite") {
          if (info.biome === "water") {
            const deep = info.height < waterLevel - 2.2;
            r = deep ? 13 : 31; g = deep ? 61 : 143; b = deep ? 110 : 154;
          } else if (info.biome === "sand") { r = 226; g = 201; b = 138; }
          else if (info.biome === "grass") { r = 111; g = 154; b = 74; }
          else if (info.biome === "forest") { r = 44; g = 90; b = 52; }
          else if (info.biome === "alpine" || info.biome === "rock") { r = 125; g = 117; b = 108; }
          else if (info.biome === "snow") { r = 238; g = 243; b = 247; }
          else { r = 90; g = 120; b = 70; }
        } else if (mapView === "terrain") {
          const t = THREE.MathUtils.clamp((info.height + 4) / (onIsland()?island!.grid.max:60), 0, 1);
          r = 40 + t * 180; g = 70 + t * 80; b = 50 + (1 - t) * 40;
          if (info.biome === "water") { r = 20; g = 80; b = 130; }
        } else if (info.biome === "water") {
          r = 110; g = 160; b = 190;
        } else {
          r = 228; g = 220; b = 200;
        }
        const i = (py * w + px) * 4;
        image.data[i] = r;
        image.data[i + 1] = g;
        image.data[i + 2] = b;
        image.data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(mapCache, 0, 0);
  if (mapView === "terrain") {
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    for (let py = 0; py < h; py += 8) {
      for (let px = 0; px < w; px += 8) {
        const wx = mapPan.x + ((px / w) - 0.5) * span;
        const wz = mapPan.z + ((py / h) - 0.5) * span;
        const h0 = sampleHeight(wx, wz, state.biomeRules, deltas);
        if (Math.abs(h0 % 4) < 0.35) ctx.rect(px, py, 1.5, 1.5);
      }
    }
    ctx.stroke();
    ctx.fillStyle = "#4aa3d8";
    for (const path of waterPaths) {
      for (const p of path.points) {
        const px = ((p.x - mapPan.x) / span + 0.5) * w;
        const py = ((p.z - mapPan.z) / span + 0.5) * h;
        ctx.fillRect(px, py, 2, 2);
      }
    }
  }
  if (mapView === "street") {
    ctx.fillStyle = "#8a3b2a";
    for (const mark of state.landmarks) {
      const px = ((mark.position.x - mapPan.x) / span + 0.5) * w;
      const py = ((mark.position.z - mapPan.z) / span + 0.5) * h;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#222";
      ctx.fillText(mark.name, px + 6, py - 4);
      ctx.fillStyle = "#8a3b2a";
    }
  }
  const px = ((player.x - mapPan.x) / span + 0.5) * w;
  const py = ((player.z - mapPan.z) / span + 0.5) * h;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-player.yaw);
  ctx.fillStyle = "#f4d27a";
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function currentTeleportPlaces() {
  if (!state) return [];
  return teleportDestinations(worldTeleportInput({
    landmarks: state.landmarks,
    objects: state.objects,
    biomeRules: state.biomeRules,
    terrain: deltas,
  }));
}

function teleportToPlace(id: string) {
  if (!state) return;
  const input = worldTeleportInput({
    landmarks: state.landmarks,
    objects: state.objects,
    biomeRules: state.biomeRules,
    terrain: deltas,
  });
  const destination = teleportDestinations(input).find((place) => place.id === id);
  if (!destination) return;
  const pose = resolveTeleport(destination, input);
  if(state.biomeRules.preset==="middle-earth" && morgulArrivals.some(a=>a.id===id)){
    player.y=pose.y;
    if(!renderer.xr.isPresenting)player.pitch=id==="minas-morgul"?.39:.36;
  }
  teleportTo(pose.x, pose.z, pose.yaw);
  setStatus("Teleported to " + destination.name);
}

function openTeleportMenu() {
  const list = $("teleport-list");
  list.replaceChildren();
  for (const place of currentTeleportPlaces()) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = place.name;
    button.onclick = () => {
      teleportToPlace(place.id);
      ($("teleport-dialog") as HTMLDialogElement).close();
    };
    list.append(button);
  }
  ($("teleport-dialog") as HTMLDialogElement).showModal();
}

function teleportTo(x: number, z: number, yaw?: number) {
  player.x = x;
  player.z = z;
  if (typeof yaw === "number" && Number.isFinite(yaw)) player.yaw = yaw;
  playerVy = 0;
  glide = null;
  standOnGround();
  if (renderer.xr.isPresenting) {
    const head = renderer.xr.getCamera();
    const next = teleportRigXZ(player.x - origin.x, player.z - origin.z, head.position.x, head.position.z, player.yaw);
    xrRig.rotation.set(0, player.yaw, 0);
    xrRig.position.set(next.x, groundedRigY(groundY(player.x, player.z), 0, xrLocalFloor), next.z);
  }
  mapPan = { x, z };
  maybeShiftOrigin();
  refreshChunks();
  sendPose(true);
}

function pick(event: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  if(mode==="building" && tool==="place") return raycaster.intersectObjects(terrainGroup.children,true)[0] ?? null;
  const signs = tool === "select" ? arcade.children.filter(c=>c.userData.objectId) : [];
  const hits = raycaster.intersectObjects([...objectGroup.children, ...hobbits.group.children, ...gandalf.group.children, ...orcs.group.children, ...christmasGroup.children, ...vegGroup.children, ...signs, ...terrainGroup.children], true);
  return hits[0] ?? null;
}

function worldFromHit(hit: THREE.Intersection): Vec3 {
  return { x: hit.point.x + origin.x, y: hit.point.y, z: hit.point.z + origin.z };
}

function showToolHint() {
  const text = mode === "building" ? toolHint(tool, "desktop") : "Playing: click doors, lanterns, and the shore.";
  if ($("tool-hint")) $("tool-hint").textContent = text;
  if ($("tool-hint-bar")) $("tool-hint-bar").textContent = text;
}

async function refreshWorld() {
  const world = await api("/api/world");
  if (!state || world.worldId === state.worldId) applyState(world, world.waterPaths, true);
}

function noteLocalEdit() {
  if (role === "visitor") setStatus("Local edit on this device");
}

let carvePrecision=1;
let carveAim = { y: 0, dx: 0, dy: -0.2, dz: 1, fill: false };
let strokeLive = false;
const pendingStroke: Array<{ precision?:number; x: number; y: number; z: number; amount: number; mode: string; dx: number; dy: number; dz: number }> = [];

function patchSculpt(x: number, z: number, radius:number) {
  if (!state) return;
  if(onIsland()){
    landscape?.terrain.patch(x,z,radius,deltas);
    lawnDirty=true;
    return;
  }
  const brush = { x, z, radius };
  for (const mesh of chunks.values()) {
    const cx = Number(mesh.userData.chunkX) * CHUNK_SIZE;
    const cz = Number(mesh.userData.chunkZ) * CHUNK_SIZE;
    if (x + brush.radius < cx || x - brush.radius > cx + CHUNK_SIZE || z + brush.radius < cz || z - brush.radius > cz + CHUNK_SIZE) continue;
    const res=heightResolution(deltas.get(chunkKey(mesh.userData.chunkX,mesh.userData.chunkZ)));
    if(mesh.userData.res===lodResolution(0) && res>mesh.userData.res){
      const old=mesh.geometry;
      mesh.geometry=buildChunkGeometry(mesh.userData.chunkX,mesh.userData.chunkZ,state.biomeRules,deltas,res,origin.x,origin.z,mesh.userData.neighbors ?? {});
      mesh.userData.res=res;
      old.dispose();
      continue;
    }
    if (!patchChunkMesh(mesh, state.biomeRules, deltas, origin.x, origin.z, brush, mesh.userData.neighbors ?? {})) {
      refreshChunks(true);
      break;
    }
  }
}

function settleSculptedObjects(previousGround?: (x: number, z: number) => number) {
  if (!state) return;
  const held = new Set<string>();
  for (const object of state.objects) if (xrSystem.manipulating(object.id)) held.add(object.id);
  const priorY = new Map(state.objects.map((object) => [object.id, object.position.y]));
  const before = previousGround ?? ((x: number, z: number) => groundY(x, z));
  followTerrain(state.objects, before, (x, z) => groundY(x, z), held);
  for (const object of state.objects) {
    const mesh = objectGroup.children.find((child) => child.userData.objectId === object.id)
      ?? christmasWorld?.group.children.find((child) => child.userData.objectId === object.id);
    if (mesh) {mesh.position.y = object.position.y;mesh.updateMatrix();}
    if (role === "visitor" && Math.abs((priorY.get(object.id) ?? object.position.y) - object.position.y) > 0.001) localPhysics.move(object.id, object.position, object.rotation);
  }
}

async function flushSculpt() {
  strokeLive = false;
  const samples = pendingStroke.splice(0);
  if (role === "visitor" || !samples.length) return;
  for (const sample of samples) {
    if (sample.mode === "carve" || sample.mode === "fill") {
      await api("/api/terrain/sculpt", { x: sample.x, y: sample.y, z: sample.z, dx: sample.dx, dy: sample.dy, dz: sample.dz, amount: sample.amount, mode: sample.mode, precision: sample.precision });
    } else {
      await api("/api/terrain/sculpt", { x: sample.x, z: sample.z, radius: 6, amount: sample.amount, mode: sample.mode });
    }
  }
  await refreshWorld();
}

async function placeTemplate(point: Vec3) {
  if(!state)return;
  const templateId=($("template-select") as HTMLSelectElement).value;
  const position=placementAt(point,snapGrid,groundY);
  if(role==="visitor"){
    localBuild.place(localObject(templateId,templateId,position));
    state=localBuild.merge(state);
    resetBodies();
    hotSyncObjects(state);
    noteLocalEdit();
  }else{
    await api("/api/objects",{templateId,position});
    await refreshWorld();
  }
}

function applyLocalTool(x: number, z: number, modeName: string, amount = 1.3) {
  if (!state) return;
  const prior = new Map(state.objects.map((object) => [`${object.position.x}:${object.position.z}`, groundY(object.position.x, object.position.z)]));
  const previousGround = (px: number, pz: number) => prior.get(`${px}:${pz}`) ?? groundY(px, pz);
  if (modeName === "carve" || modeName === "fill") {
    localBuild.carve(state, { x, y: carveAim.y || groundY(x, z), z }, { x: carveAim.dx, y: carveAim.dy, z: carveAim.dz }, amount, modeName === "fill" || carveAim.fill, carvePrecision);
  } else if (modeName === "raise" || modeName === "lower" || modeName === "smooth") {
    localBuild.sculpt(state, x, z, modeName, state.biomeRules, amount);
  } else if (modeName === "paint") {
    localBuild.paint(state, x, z, ($("paint-select") as HTMLSelectElement).value as PaintKind);
  } else if (modeName === "water") {
    localBuild.addWater({ id: `local-water-${Date.now()}`, x, z, flow: 1 });
  }
  const merged = localBuild.merge(state);
  state = merged;
  resetBodies();
  mapCache=undefined;
  deltas = new Map(merged.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), chunk]));
  const carving=modeName==="carve" || modeName==="fill";
  if(onIsland() || (strokeLive && (carving || modeName==="raise" || modeName==="lower")))
    patchSculpt(x,z,carving ? carveRadius(carvePrecision) : 6);
  else {
    refreshChunks(true);
  }
  if (modeName === "raise" || modeName === "lower" || modeName === "smooth" || modeName === "carve" || modeName === "fill") settleSculptedObjects(previousGround);
  if (modeName === "water") {
    waterPaths = computeAllFlows(merged.waterSources, merged.biomeRules, deltas);
    rebuildWater();
  }
}

async function persistTool(x: number, z: number, modeName: string, amount = 1.3) {
  if (modeName === "raise" || modeName === "lower" || modeName === "smooth") {
    await api("/api/terrain/sculpt", { x, z, radius: 6, amount, mode: modeName });
  } else if (modeName === "carve" || modeName === "fill") {
    await api("/api/terrain/sculpt", { x, y: carveAim.y, z, dx: carveAim.dx, dy: carveAim.dy, dz: carveAim.dz, amount, mode: modeName, precision:carvePrecision });
  } else if (modeName === "paint") {
    await api("/api/terrain/paint", { x, z, radius: 5, paint: ($("paint-select") as HTMLSelectElement).value });
  } else if (modeName === "water") {
    await api("/api/water", { x, z, flow: 1 });
  }
  await refreshWorld();
}

async function handleBuildClick(event: PointerEvent) {
  if (!state) return;
  if (mode !== "building") {
    setStatus("Switch to Building to use this tool");
    return;
  }
  const hit = pick(event);
  if (!hit) {
    setStatus("Aim at the ground");
    return;
  }
  const point = worldFromHit(hit);
  if (tool === "select") {
    let obj: THREE.Object3D | null = hit.object;
    while (obj && !obj.userData.objectId) obj = obj.parent;
    selectObject(obj?.userData.objectId ?? null);
    if (obj?.parent === arcade) dragging = false;
    return;
  }
  if (tool === "carve") {
    carveAim = { y: point.y, dx: -Math.sin(player.yaw), dy: -0.15, dz: -Math.cos(player.yaw), fill: event.shiftKey };
    applyLocalTool(point.x, point.z, event.shiftKey ? "fill" : "carve");
    noteLocalEdit();
    if (role !== "visitor") await persistTool(point.x, point.z, event.shiftKey ? "fill" : "carve");
    setStatus(event.shiftKey ? "Filled cut" : "Carved");
    return;
  }
  if(tool==="place"){
    await placeTemplate(point);
    setStatus("Placed");
    return;
  }
  if (tool === "raise" || tool === "lower" || tool === "paint" || tool === "water") {
    applyLocalTool(point.x, point.z, tool);
    noteLocalEdit();
    if (role !== "visitor") await persistTool(point.x, point.z, tool);
    setStatus(tool === "water" ? "Water source added" : `${tool} applied`);
    return;
  }
  if (tool === "speak") {
    speakPoint = { x: point.x, y: groundY(point.x, point.z), z: point.z };
    $("speak-status").textContent = `Target ${speakPoint.x.toFixed(1)}, ${speakPoint.y.toFixed(1)}, ${speakPoint.z.toFixed(1)}`;
    startSpeech();
  }
}

function startSpeech() {
  const Speech = (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null; start: () => void }; SpeechRecognition?: new () => { lang: string; onresult: ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null; start: () => void } }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null; start: () => void } }).webkitSpeechRecognition;
  if (!Speech) {
    $("speak-status").textContent = "Speech is unavailable. Type what to build, then Queue build request.";
    return;
  }
  const rec = new Speech();
  rec.lang = "en-US";
  rec.onresult = (event) => {
    const text = event.results[0][0].transcript;
    ($("speak-text") as HTMLTextAreaElement).value = text;
    const position = speakPoint ?? { x: player.x, y: player.y, z: player.z };
    void api("/api/build-requests", { text, position }).then(() => {
      $("speak-status").textContent = "Build request queued for Grok.";
      setStatus("Build request queued");
    }).catch((error: Error) => setStatus(error.message));
  };
  rec.start();
  $("speak-status").textContent = "Listening… say what to build here.";
}

async function interactPlay(event: PointerEvent) {
  if (mode !== "playing" || !state) return;
  const hit = pick(event);
  if (!hit) return;
  let obj: THREE.Object3D | null = hit.object;
  while (obj && !obj.userData.objectId) obj = obj.parent;
  const id = obj?.userData.objectId as string | undefined;
  if (!id) return;
  const object = state.objects.find((item) => item.id === id);
  if (!object) return;
  await audio.unlock();
  if (object.templateId === "door" || morgulSite(object.templateId,id)?.id===morgulGate) {
    await api("/api/objects/update", { id, patch: { props: { ...object.props, open: !object.props.open } } });
    audio.ping(object.position.x, object.position.y, object.position.z, 220);
  } else if (object.templateId === "switch" || object.templateId === "lantern") {
    const lantern = state.objects.find((item) => item.templateId === "lantern");
    if (lantern) {
      await api("/api/objects/update", { id: lantern.id, patch: { props: { ...lantern.props, on: lantern.props.on === false } } });
    }
    audio.ping(object.position.x, object.position.y, object.position.z, 520);
  } else if (object.templateId === "crate") {
    await api("/api/objects/move", { id, position: { ...object.position, x: object.position.x + 0.4 } });
  }
}

function connectSocket() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  socket = new WebSocket(`${proto}://${location.host}/ws?role=${role}&name=${encodeURIComponent(role)}`);
  socket.onopen = () => {
    socketRetryMs = 1000;
    setStatus("Live sync");
    sendPose(true);
  };
  socket.onclose = () => {
    setStatus("Polling");
    window.clearTimeout(socketRetryTimer);
    socketRetryTimer = window.setTimeout(connectSocket, socketRetryMs);
    socketRetryMs = Math.min(8000, socketRetryMs * 2);
    sendPose(true);
  };
  socket.onerror = () => {
    setStatus("Polling");
  };
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (play.active && message.state) return;
    if (!switching && message.state && (!state || message.state.revision>=state.revision)) {
      applyState(message.state, message.waterPaths);
    }
    if (message.type === "teleport" && message.position) teleportTo(message.position.x, message.position.z, message.yaw);
    if (message.vrControllerConfig) applyVrControllerConfig(message.vrControllerConfig);
    if (message.type === "vr-controller-config" && message.config) applyVrControllerConfig(message.config);
    if (message.type === "presence") $("status-presence").textContent = `${message.presence.length} here`;
    if (message.type === "capture") {
      socket?.send(JSON.stringify({ type: "capture-result", requestId: message.requestId, imageDataUrl: captureFlatView() }));
    }
    if (message.type === "bug-report-request" && typeof message.requestId === "string") {
      pendingBugReport = { requestId: message.requestId, description: typeof message.description === "string" ? message.description : "" };
    }
  };
}

let worldPreview: WorldPreview | null = null;
let selectedWorldId = "";

function captureThumb(): string {
  renderer.render(scene, camera);
  return canvas.toDataURL("image/jpeg", 0.55);
}

let lastAtmosphereAt = 0;
let lastLightning = 0;

async function renderGrants() {
  const list = $("grant-list");
  list.hidden = false;
  list.replaceChildren();
  const title = document.createElement("p");
  title.textContent = "Co-builders";
  list.append(title);
  try {
    const data = await api("/api/grants");
    const grants = (data.grants as Array<{ sub: string; role: string }>).filter((item) => item.role === "cobuilder");
    if (!grants.length) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "No co-builders yet.";
      list.append(empty);
      return;
    }
    for (const grant of grants) {
      const row = document.createElement("p");
      const label = document.createElement("span");
      label.textContent = grant.sub;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.onclick = async () => {
        await api("/api/grants", { sub: grant.sub }, "DELETE");
        await renderGrants();
      };
      row.append(label, remove);
      list.append(row);
    }
  } catch {
    const failed = document.createElement("p");
    failed.className = "hint";
    failed.textContent = "Could not load co-builders.";
    list.append(failed);
  }
}

async function switchWorld(request:()=>Promise<WorldState>) {
  if (switching) return;
  switching=true;
  travelEpoch++;
  setStatus("Travelling…");
  try {
    const next=await request();
    if(next.biomeRules.preset==="middle-earth")await ensureIsland();
    applyState(next,undefined,false,true);
    sendPose(true);
    setStatus((next.worldName ?? "World opened") + (play.active ? " • Solo" : ""));
    ($("world-manager") as HTMLDialogElement).close();
  } catch (error) {
    $("world-preview-label").textContent=String(error);
    setStatus("Travel failed • "+String(error));
    throw error;
  } finally {
    switching=false;
    travelEpoch++;
  }
}

function faceShire(){
  player.yaw=shireArrival.yaw;
  player.pitch=shireArrival.pitch;
  rig.mode="first";
  avatar.visible=false;
  document.body.classList.remove("third","map-open");
  setPanelCollapsed("comfort-panel",true);
  $("camera-toggle").textContent="1st Person";
}

async function visitShire(){
  if(switching || !state)return;
  if(!onIsland())await visit("middle-earth");
  if(!onIsland() || !island?.grid.shire)throw Error("The Shire is unavailable on this map");
  glide=null;
  keys.clear();
  faceShire();
  teleportTo(shireArrival.x,shireArrival.z);
  xrSystem.arrive();
  ($("world-manager") as HTMLDialogElement).close();
  setStatus("The Shire • Bag End");
  sendPose(true);
}

async function visitCafe(){
  if (switching || !state) return;
  if (state.biomeRules.preset!=="starter-island") await visit("starter-island");
  if (state.biomeRules.preset!=="starter-island") return;
  glide=null;
  keys.clear();
  player.yaw=Math.PI;
  player.pitch=.045;
  teleportTo(cafe.x,cafe.entryZ);
  standOnGround();
  xrSystem.arrive();
  if(!renderer.xr.isPresenting){
    rig.mode="first";
    document.body.classList.remove("third");
    $("camera-toggle").textContent="1st Person";
  }
  // Find blue hour for the actual date, including the long summer evenings.
  let lo=15,hi=23.99;
  for(let i=0;i<10;i++){
    const h=(lo+hi)/2;
    if(sunElevation(h)>-4)lo=h;else hi=h;
  }
  atmosphere={...atmosphere,timeOfDay:hi,weather:"snow_flurry",targetWeather:"snow_flurry",blend:1,untilChange:180};
  applyEnvironment();
  ($("world-manager") as HTMLDialogElement).close();
  setStatus(cafeName);
  sendPose(true);
}

function visit(destination:Destination,carry:PortalGrip[]=[]) {
  return switchWorld(async()=>{
    if (!state) throw new Error("World still loading");
    if(destination==="middle-earth")await ensureIsland();
    if (owner) {
      try {
        return await api("/api/worlds/travel",{destination,from:state.worldId,carry});
      } catch (error) {
        // A hosted browser may not have retained its owner session cookie.
        if (![401,403].includes((error as {status:number}).status)) throw error;
      }
    }
    const next = await play.visit(state,destination,carry,
      preset=>api("/api/play/preset?destination="+preset));
    if (play.active) {
      owner=false;
      role="visitor";
      document.body.classList.add("visitor");
      $("btn-close-world").hidden=$("new-world-form").hidden=true;
      $("world-gallery").replaceChildren();
      // The cached scene already includes all local damage and placements.
      localPhysics=new LocalPhysics(false);
    }
    return next;
  });
}

let portalView:PortalView|undefined;
let previewPending=false,previewRetry=0;
const portalEye=new THREE.Vector3(),portalLook=new THREE.Vector3(),toDoor=new THREE.Vector3();

async function preparePreview(entry:ReturnType<typeof buildDoor>) {
  const epoch=travelEpoch;
  previewPending=true;
  try {
    const url="/api/play/preset?destination="+entry.target;
    const destination=play.preview(entry.target) ?? await (owner
      ? api(url+"&saved=1").catch(()=>api(url))
      : api(url));
    if (epoch!==travelEpoch || door!==entry) return;
    portalView=new PortalView(entry,destination,{
      sky,keyLight,fillLight,hemi,terrain:terrainMaterial,water:waterMaterial,trees:plantTrees,
      model:(world,o)=>{
        const template=world.templates.find(t=>t.id===o.templateId);
        if (!template && o.templateId!=="custom_composite") return null;
        const mesh=propModel(o,template,2);
        placeMesh(o,mesh,{x:0,z:0});
        if (framed(o)) syncPosts(mesh,Number(o.props.brokenPosts ?? 0));
        return mesh;
      }
    });
  } catch (error) {
    previewRetry=performance.now()+10000;
    console.warn("Portal preview unavailable",error);
  } finally {
    if (entry===door) previewPending=false;
  }
}

function drawPortal(clock:number) {
  if (!door || !gate || switching || Math.hypot(player.x-gate.x,player.z-gate.z)>18) return;
  camera.getWorldPosition(portalEye);
  camera.getWorldDirection(portalLook);
  toDoor.copy(door.root.position).sub(portalEye);
  toDoor.y+=1.6;
  if (toDoor.dot(portalLook)<-1.5) return;
  if (!portalView) {
    if (!previewPending && performance.now()>=previewRetry) void preparePreview(door);
    return;
  }
  door.root.worldToLocal(portalEye);
  try {
    portalView.draw(renderer,portalEye,clock,scene);
  } catch (error) {
    portalView.dispose();
    portalView=undefined;
    previewRetry=performance.now()+30000;
    console.warn("Portal rendering paused",error);
  }
}

function checkDoor(time:number) {
  if (!door || !gate || !state) return;
  door.time.value=time*.001;
  if (switching || ($("world-manager") as HTMLDialogElement).open) return;
  if (!enteredDoor(player,gate)) {
    if (time-arrivalTime>300) armed=true;
    return;
  }
  const destination=portalTarget(state.biomeRules.preset);
  if (!armed || !destination) return;
  armed=false;
  const carry=xrSystem.beginPortal();
  void visit(destination,carry).catch(xrSystem.travelError).finally(xrSystem.endPortal);
}

async function takeMallCopy(id: string): Promise<string> {
  if (!isMallDisplay(id, state?.biomeRules.preset) || !state) return id;
  const source = state.objects.find((object) => object.id === id);
  if (!source || source.props.destroyed) return id;
  if (role === "visitor") {
    const now = new Date().toISOString();
    const copy = {
      ...structuredClone(source),
      id: `local-mall-${Math.random().toString(36).slice(2, 10)}`,
      createdAt: now,
      updatedAt: now,
    };
    localBuild.place(copy);
    const merged = localBuild.merge(state);
    state = merged;
    resetBodies();
    hotSyncObjects(merged);
    noteLocalEdit();
    return copy.id;
  }
  const copy = await api("/api/objects/clone-exhibit", { id }) as WorldObject;
  const world = await api("/api/world");
  if (state?.worldId === world.worldId) applyState(world, world.waterPaths, true);
  return copy.id;
}

function setWireframeView(on: boolean) {
  setWireframe(scene, on);
  const button = document.getElementById("btn-wireframe");
  if (button) button.textContent = on ? "Wireframe: On" : "Wireframe: Off";
}

function setHeadlamp(on: boolean) {
  headlampOn = on;
  headlamp.intensity = on ? 9.2 : 0;
  headlampFill.intensity = on ? 1.15 : 0;
  const button = document.getElementById("btn-headlamp");
  if (button) button.textContent = on ? "Headlamp: On" : "Headlamp: Off";
}

const lampPosition=new THREE.Vector3(),lampDirection=new THREE.Vector3();
const avatarHead=new THREE.Vector3();
function updateViewPose() {
  const position = lampPosition;
  const direction = lampDirection;
  if (renderer.xr.isPresenting) {
    const head = renderer.xr.getCamera();
    position.copy(head.position).applyQuaternion(xrRig.quaternion).add(xrRig.position);
    direction.set(0, 0, -1).applyQuaternion(head.quaternion).applyQuaternion(xrRig.quaternion).normalize();
  } else {
    camera.getWorldPosition(position);
    camera.getWorldDirection(direction);
  }
}
function updateHeadlamp() {
  if (!headlampOn) return;
  const position=lampPosition,direction=lampDirection;
  headlamp.position.copy(position);
  headlampFill.position.copy(position);
  headlamp.target.position.copy(position).addScaledVector(direction, 10);
  headlamp.target.updateMatrixWorld();
}

function saveLabel(name: string) {
  const trimmed = name.trim();
  return trimmed || `Save ${new Date().toLocaleString()}`;
}

function showSaveToast(message: string) {
  const dialog = $("save-dialog") as HTMLDialogElement;
  const toast = $("save-toast");
  if (!dialog.open && "showPopover" in toast) {
    toast.textContent = message;
    toast.showPopover();
    window.setTimeout(() => { if (toast.matches(":popover-open")) toast.hidePopover(); }, 2200);
  }
  audio.ping(player.x, player.y + 1.4, player.z, 660);
}

async function collectSaves(): Promise<SaveMeta[]> {
  if (role !== "visitor") {
    try {
      const data = await api("/api/snapshots", undefined, "GET");
      return (data.snapshots ?? []) as SaveMeta[];
    } catch {
      // Fall through to the on-device save list.
    }
  }
  return listLocalSaves();
}

async function refreshSaveSlots() {
  const saves = await collectSaves().catch(() => [] as SaveMeta[]);
  document.querySelectorAll("[data-save-slot]").forEach((button) => {
    const slot = (button as HTMLElement).dataset.saveSlot ?? "Slot 1";
    const save = slotSave(saves, slot);
    button.textContent = slotLabel(slot, save);
    button.classList.toggle("used", Boolean(save));
    button.classList.toggle("empty", !save);
  });
  return saves;
}

async function saveLocally(label: string, replace: boolean) {
  if (!state) throw new Error("World still loading");
  await writeLocalSave(label, state, replace);
}

async function saveProgress(name: string, replace = false) {
  const label = saveLabel(name);
  if (role !== "visitor") {
    try {
      await api("/api/snapshots", { name: label, replace });
    } catch {
      await saveLocally(label, replace);
    }
  } else {
    await saveLocally(label, replace);
  }
  const status = $("save-status");
  const message = replace ? `Saved to ${label}` : "Game saved";
  if (status) status.textContent = message;
  showSaveToast(replace ? `Saved to ${label}` : `Game saved · ${label}`);
  await refreshSaveSlots();
}

async function loadProgress(id: string) {
  let world: WorldState & { waterPaths?: WaterPath[] };
  const localSlot = role === "visitor" || id.startsWith("local-snap-");
  if (!localSlot) {
    try {
      world = await api("/api/snapshots/restore", { id });
    } catch {
      world = await readLocalSave(id);
    }
  } else {
    world = await readLocalSave(id);
  }
  if(world.biomeRules.preset==="middle-earth"){await ensureIsland();seedMiddleEarth(world);}
  if(localSlot && world.worldId!==state?.worldId && (world.biomeRules.preset==="middle-earth" || onIsland())){
    const destination=world.biomeRules.preset;
    if(destination!=="middle-earth" && destination!=="starter-island" && destination!=="object-mall")
      throw Error("Open the saved world before loading this slot");
    await visit(destination);
  }
  collapse.clear();
  localBuild = new LocalBuild();
  localPhysics = new LocalPhysics(role === "visitor" || localSlot);
  if (role === "visitor" || localSlot) {
    const shared = sharedSnapshot?.worldId===world.worldId && sharedSnapshot ? sharedSnapshot : world;
    localPhysics.clear(world.worldId);
    localBuild.adopt(world, shared);
    localPhysics.adopt(world, shared);
    applyState(shared, world.waterPaths, false, true);
  } else {
    applyState(world, world.waterPaths, false, true);
  }
  const status = $("load-status");
  if (status) status.textContent = "Save restored";
}

function openSaveDialog() {
  ($("save-status") as HTMLElement).textContent = "";
  ($("save-dialog") as HTMLDialogElement).showModal();
  void refreshSaveSlots().catch(() => undefined);
}

async function openLoadDialog() {
  const list = $("save-list");
  const status = $("load-status");
  list.replaceChildren();
  status.textContent = "Loading saves…";
  ($("load-dialog") as HTMLDialogElement).showModal();
  try {
    const saves = await collectSaves();
    if (!saves.length) status.textContent = "No saves yet";
    else status.textContent = "";
    for (const save of saves) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${save.name} · ${new Date(save.createdAt).toLocaleString()}`;
      button.onclick = () => void loadProgress(save.id).then(() => {
        status.textContent = `Restored ${save.name}`;
      }).catch((error: Error) => {
        status.textContent = error.message;
      });
      list.append(button);
    }
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Could not list saves";
  }
}

async function openWorldManager() {
  const manager = $("world-manager") as HTMLDialogElement;
  if (!manager.open) manager.showModal();
  $("world-preview").hidden=true;
  if (role==="visitor") {
    $("world-preview-label").textContent="Travel in this tab. Reload to rejoin the shared world.";
    return;
  }
  $("world-preview-label").textContent="Loading saved worlds…";
  const data = await api("/api/worlds").catch(()=>null);
  if (!manager.open || play.active) return;
  if (!data) {
    $("world-preview-label").textContent="Saved worlds unavailable. Choose a destination to travel.";
    return;
  }
  selectedWorldId = data.activeId;
  renderWorldGallery(data.worlds, data.activeId);
  $("world-preview").hidden=false;
  if (!worldPreview) {
    try { worldPreview = new WorldPreview($("world-preview") as HTMLCanvasElement); }
    catch { $("world-preview").hidden=true; }
  }
  await showWorldPreview(selectedWorldId);
}

async function showWorldPreview(id: string) {
  const state = await api(`/api/worlds/preview?id=${encodeURIComponent(id)}`);
  if (id!==selectedWorldId || !($("world-manager") as HTMLDialogElement).open) return;
  if(state.biomeRules.preset==="middle-earth")await ensureIsland();
  if(id!==selectedWorldId)return;
  worldPreview?.show(state);
  $("world-preview-label").textContent = `${state.worldName ?? "World"} · ${state.objects?.length ?? 0} objects`;
}

function renderWorldGallery(worlds: Array<{ id: string; name: string; preset: string; updatedAt: string; thumbnail: string | null; objectCount: number }>, activeId: string) {
  const gallery = $("world-gallery");
  gallery.replaceChildren();
  for (const world of worlds) {
    const card = document.createElement("article");
    card.className = `world-card${world.id === selectedWorldId ? " active" : ""}`;
    if (world.thumbnail?.startsWith("data:image/")) {
      const img = document.createElement("img");
      img.src = world.thumbnail;
      img.alt = "";
      card.append(img);
    } else {
      const fallback = document.createElement("div");
      fallback.className = "world-fallback";
      card.append(fallback);
    }
    const meta = document.createElement("div");
    meta.className = "meta";
    const title = document.createElement("h3");
    title.textContent = world.name;
    const info = document.createElement("p");
    info.textContent = `${world.preset} · ${world.objectCount} objects · ${new Date(world.updatedAt).toLocaleString()}`;
    const actions = document.createElement("div");
    actions.className = "world-actions";
    if (owner) {
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = world.id===activeId ? "Return to spawn" : "Open";
      open.onclick = async (event) => {
        event.stopPropagation();
        await switchWorld(()=>api("/api/worlds/open",{id:world.id})).catch(console.error);
      };
      title.onclick = event => { event.stopPropagation(); open.click(); };
      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = "Rename";
      rename.onclick = async (event) => {
        event.stopPropagation();
        const name = prompt("Rename world", world.name);
        if (!name) return;
        await api("/api/worlds/rename", { id: world.id, name });
        await openWorldManager();
      };
      const dup = document.createElement("button");
      dup.type = "button";
      dup.textContent = "Duplicate";
      dup.onclick = async (event) => {
        event.stopPropagation();
        await api("/api/worlds/duplicate", { id: world.id });
        await openWorldManager();
      };
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "Delete";
      del.onclick = async (event) => {
        event.stopPropagation();
        if (!confirm(`Delete ${world.name}?`)) return;
        await api("/api/worlds/delete", { id: world.id });
        await openWorldManager();
      };
      actions.append(open, rename, dup, del);
    }
    meta.append(title, info, actions);
    card.append(meta);
    card.onclick = async () => {
      selectedWorldId = world.id;
      renderWorldGallery(worlds, activeId);
      await showWorldPreview(world.id);
    };
    gallery.append(card);
  }
}

async function closeWorld() {
  if (!owner) {
    await openWorldManager();
    return;
  }
  await api("/api/worlds/close", { thumbnail: captureThumb() });
  await openWorldManager();
}

async function boot() {
  $("version-badge").textContent = `v${APP_VERSION}`;
  $("mcp-url").textContent = `${location.origin}/mcp`;
  const session = await api(`/api/session${invite ? `?invite=${encodeURIComponent(invite)}` : ""}`);
  role = session.role;
  owner = session.owner === true;
  document.body.classList.toggle("visitor", role === "visitor" || session.canWrite === false);
  ($("btn-close-world") as HTMLButtonElement).hidden = !owner;
  ($("new-world-form") as HTMLFormElement).hidden = !owner;
  const version = await api("/api/version");
  $("version-badge").textContent = `v${version.version}`;
  const world = await api("/api/world");
  if(world.biomeRules.preset==="middle-earth")await ensureIsland().catch(error=>setStatus(String(error)));
  applyState(world, world.waterPaths);
  if (!owner && world.biomeRules.preset !== "middle-earth") {
    await visit("middle-earth").catch((error) => setStatus(String(error)));
  }
  try {
    applyVrControllerConfig(await api("/api/vr-controller-config"));
  } catch {
    applyVrControllerConfig(defaultVrControllerConfig());
  }
  rig.azimuth = 0.18;
  rig.distance = mobile ? 5.6 : 4.6;
  resetMapView();
  const prefs = await api("/api/prefs");
  rig = { ...defaultCameraRig(), ...prefs, mode: "third" };
  document.body.classList.toggle("third", true);
  $("camera-toggle").textContent = "3rd Person";
  avatar.visible = true;
  if(onIsland() && island?.grid.shire)faceShire();
  syncRigInputs();
  const notes = await api("/api/release-notes");
  $("notes-body").textContent = notes.markdown;
  const mcp = await api("/api/mcp-info");
  $("mcp-auth-state").textContent = mcp.auth === "bearer"
    ? "The MCP bearer token is configured server-side in app secrets and is never sent to the browser."
    : "Local/dev mode: MCP is open on this origin.";
  if (session.owner) await renderGrants();
  connectSocket();
  bindMoveRing();
  bindInteractBar();
  startWatchMode();
  const pollWorld = async () => {
    if (switching) return;
    if (play.active) {
      sendPose(true);
      return;
    }
    const epoch=travelEpoch;
    try {
      let revision: { revision?: number; updatedAt?: string; activeWorldId?: string; peers?: unknown[]; vrControllerConfig?: unknown } | null = null;
      try {
        revision = await api(`/api/world/revision?clientId=${encodeURIComponent(presenceId)}&deviceId=${encodeURIComponent(deviceId)}`);
      } catch {
        revision = await api(`/api/revision?clientId=${encodeURIComponent(presenceId)}&deviceId=${encodeURIComponent(deviceId)}`);
      }
      if (epoch!==travelEpoch) return;
      const changed = !state || revision?.revision !== state.revision || revision?.updatedAt !== lastWorldStamp || revision?.activeWorldId !== state.worldId;
      lastWorldStamp = revision?.updatedAt ?? lastWorldStamp;
      if (changed) {
        const world = await api("/api/world");
        if (epoch!==travelEpoch || (state && world.revision<state.revision)) return;
        applyState(world, world.waterPaths, true);
      }
      applyPeers((revision?.peers ?? []) as never[]);
      if (revision?.vrControllerConfig) applyVrControllerConfig(revision.vrControllerConfig);
      noteBugReportRequest(revision);
    } catch {
      try {
        const world = await api("/api/world");
        if (epoch!==travelEpoch || (state && world.revision<state.revision)) return;
        if (!state || world.revision !== state.revision || world.worldId !== state.worldId) {
          applyState(world, world.waterPaths, true);
        }
      } catch {
        // polling keeps the open scene current when sockets are unavailable
      }
    }
    sendPose(true);
  };
  setInterval(() => {
    const socketDown = !socket || socket.readyState !== WebSocket.OPEN;
    if (socketDown || renderer.xr.isPresenting) void pollWorld();
    else void pollWorld();
  }, 1000);
  void pollWorld();
}

function setPanelCollapsed(id: string, collapsed: boolean) {
  const panel = $(id);
  panel.classList.toggle("collapsed", collapsed);
  const button = panel.querySelector<HTMLButtonElement>("[data-collapse]");
  if (button) {
    button.textContent = collapsed ? "Expand" : "Collapse";
    button.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }
}

function syncRigInputs() {
  ($("rig-azimuth") as HTMLInputElement).value = String(rig.azimuth);
  ($("rig-elevation") as HTMLInputElement).value = String(rig.elevation);
  ($("rig-shoulder") as HTMLInputElement).value = String(rig.shoulder);
  ($("rig-distance") as HTMLInputElement).value = String(rig.distance);
}

function bindUi() {
  // Accommodate the toolbar wrapping after fonts load or the viewport changes.
  const topbar=$("topbar");
  new ResizeObserver(()=>{
    const top=(topbar.getBoundingClientRect().bottom+6)+"px";
    $("sky-badge").style.top=top;
    $("btn-hud").style.top=top;
  }).observe(topbar);
  $("random-time").onclick=()=>changeSky("time");
  $("random-weather").onclick=()=>changeSky("weather");
  const hudButton = $("btn-hud");
  const setHud = (on: boolean) => {
    document.body.classList.toggle("hud-hidden", !on);
    hudButton.setAttribute("aria-pressed", on ? "true" : "false");
    hudButton.title = on ? "Hide HUD" : "Show HUD";
    try { localStorage.setItem("quest.skyHud", on ? "on" : "off"); } catch {}
  };
  let skyHud = true;
  try { skyHud = localStorage.getItem("quest.skyHud") !== "off"; } catch {}
  setHud(skyHud);
  hudButton.onclick = () => setHud(document.body.classList.contains("hud-hidden"));
  $("mode-toggle").onclick = () => {
    mode = mode === "building" ? "playing" : "building";
    document.body.classList.toggle("playing", mode === "playing");
    $("mode-toggle").textContent = mode === "building" ? "Building" : "Playing";
    $("status-mode").textContent = mode === "building" ? "Building" : "Playing";
  };
  $("camera-toggle").onclick = async () => {
    rig.mode = rig.mode === "first" ? "third" : "first";
    document.body.classList.toggle("third", rig.mode === "third");
    $("camera-toggle").textContent = rig.mode === "first" ? "1st Person" : "3rd Person";
    if (rig.mode === "third" && mobile) setPanelCollapsed("camera-panel", true);
    avatar.visible = rig.mode === "third";
    await api("/api/prefs", { rig });
  };
  document.querySelectorAll<HTMLButtonElement>("[data-collapse]").forEach((button) => {
    button.onclick = () => {
      const id = button.dataset.collapse!;
      const panel = $(id);
      const collapsed = !panel.classList.contains("collapsed");
      setPanelCollapsed(id, collapsed);
      if (id === "map-card" && !collapsed) resetMapView();
    };
  });
  document.body.classList.add("map-open");
  setPanelCollapsed("map-card", false);
  requestAnimationFrame(() => resetMapView());
  if (mobile) {
    setPanelCollapsed("build-panel", true);
    setPanelCollapsed("comfort-panel", true);
    setPanelCollapsed("camera-panel", true);
  }
  $("btn-vr").onclick = async () => {
    if (!navigator.xr) return alert("WebXR is not available in this browser.");
    void audio.unlock().catch(console.warn);
    const session = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
    xrLocalFloor = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    try {
      await renderer.xr.setSession(session);
    } catch {
      xrLocalFloor = false;
      renderer.xr.setReferenceSpaceType("local");
      await renderer.xr.setSession(session);
    }
  };
  $("btn-ar").onclick = async () => {
    if (!navigator.xr) return alert("WebXR is not available in this browser.");
    void audio.unlock().catch(console.warn);
    const session = await navigator.xr.requestSession("immersive-ar", { optionalFeatures: ["local-floor", "anchors"] });
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
    sky.visible = false;
    await renderer.xr.setSession(session);
    session.addEventListener("end", () => {
      sky.visible = true;
      renderer.setClearColor(0x000000, 1);
    });
  };
  $("btn-watch").onclick = () => {
    const url = new URL(location.href);
    url.searchParams.set("watch", "1");
    location.href = url.toString();
  };
  $("btn-mute").onclick = async () => {
    await audio.unlock();
    audio.setMuted(!audio.muted);
    $("btn-mute").textContent = audio.muted ? "Unmute" : "Mute";
  };
  $("open-mall").onclick = () => visit("object-mall").catch(console.error);
  $("open-shire").onclick = () => visitShire().catch(error=>setStatus(String(error)));
  $("open-cafe").onclick = () => visitCafe().catch(error=>setStatus(String(error)));
  $("open-middle-earth").onclick = () => visit("middle-earth").catch(console.error);
  $("open-island").onclick = () => visit("starter-island").catch(console.error);
  $("btn-worlds").onclick = () => openWorldManager();
  $("btn-teleport").onclick = () => openTeleportMenu();
  $("btn-teleport-close").onclick = () => ($("teleport-dialog") as HTMLDialogElement).close();
  $("btn-worlds-close").onclick = () => {
    ($("world-manager") as HTMLDialogElement).close();
  };
  $("btn-close-world").onclick = () => closeWorld();
  $("new-world-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!owner) return;
    const name = ($("new-world-name") as HTMLInputElement).value;
    const preset = ($("new-world-preset") as HTMLSelectElement).value;
    await switchWorld(async()=>{
      await api("/api/worlds", { name, preset });
      return api("/api/world");
    }).catch(console.error);
  });
  $("btn-map").onclick = () => {
    document.body.classList.toggle("map-open");
    if (document.body.classList.contains("map-open")) {
      setPanelCollapsed("map-card", false);
      resetMapView();
    }
  };
  $("btn-tools").onclick = () => document.body.classList.toggle("tools-open");
  $("btn-headlamp").onclick = () => setHeadlamp(!headlampOn);
  $("btn-wireframe").onclick = () => setWireframeView(!wireframeOn());
  showToolHint();
  $("btn-notes").onclick = () => {
    const dialog = $("notes-dialog") as HTMLDialogElement;
    if (!dialog.open) dialog.showModal();
  };
  $("btn-share").onclick = async () => {
    const inviteInfo = await api("/api/invites", { role: "visitor" });
    const url = `${location.origin}${location.pathname}?invite=${encodeURIComponent(inviteInfo.token)}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    $("btn-share").textContent = "Visitor link copied";
  };
  document.querySelectorAll("[data-map]").forEach((button) => {
    button.addEventListener("click", () => {
      mapView = (button as HTMLElement).dataset.map as MapView;
      document.querySelectorAll("[data-map]").forEach((item) => item.classList.toggle("active", item === button));
      drawMap();
    });
  });
  document.querySelectorAll("[data-tool]").forEach((button) => {
    button.addEventListener("click", () => {
      tool = (button as HTMLElement).dataset.tool as Tool;
      mode = "building";
      document.body.classList.remove("playing");
      $("mode-toggle").textContent = "Building";
      $("status-mode").textContent = "Building";
      document.body.classList.add("tools-open");
      document.querySelectorAll("[data-tool]").forEach((item) => item.classList.toggle("active", item === button));
      showToolHint();
    });
  });
  $("map-zoom-in").onclick = () => { mapScale = Math.min(8, mapScale * 1.25); drawMap(); };
  $("map-zoom-out").onclick = () => { mapScale = Math.max(onIsland() ? .03 : .25, mapScale / 1.25); drawMap(); };
  $("map-center").onclick = () => resetMapView();
  $("btn-undo").onclick = async () => { await api("/api/undo"); await refreshWorld(); };
  $("btn-redo").onclick = async () => { await api("/api/redo"); await refreshWorld(); };
  $("btn-snapshot").onclick = () => api("/api/snapshots", { name: `Snapshot ${new Date().toLocaleTimeString()}` });
  $("btn-save").onclick = () => openSaveDialog();
  $("btn-load").onclick = () => void openLoadDialog();
  $("btn-save-close").onclick = () => ($("save-dialog") as HTMLDialogElement).close();
  $("btn-load-close").onclick = () => ($("load-dialog") as HTMLDialogElement).close();
  $("btn-save-now").onclick = () => void saveProgress(($("save-name") as HTMLInputElement).value).catch((error: Error) => {
    ($("save-status") as HTMLElement).textContent = error.message;
  });
  document.querySelectorAll("[data-save-slot]").forEach((button) => {
    button.addEventListener("click", () => void saveProgress((button as HTMLElement).dataset.saveSlot ?? "Slot 1", true).catch((error: Error) => {
      ($("save-status") as HTMLElement).textContent = error.message;
    }));
  });
  $("btn-dup").onclick = async () => {
    const object = state?.objects.find((item) => item.id === selectedId);
    if (!object) return;
    await api("/api/objects", { templateId: object.templateId, position: { ...object.position, x: object.position.x + 1.5 }, name: `${object.name} copy` });
  };
  $("btn-del").onclick = async () => {
    if (!selectedId || !state) return;
    localBuild.remove(selectedId);
    state = localBuild.merge(state);
    resetBodies();
    hotSyncObjects(state);
    noteLocalEdit();
    if (role !== "visitor") await api("/api/objects/delete", { id: selectedId });
  };
  $("btn-snap").onclick = () => { snapGrid = !snapGrid; $("btn-snap").textContent = snapGrid ? "Grid Snap" : "Free Move"; };
  $("btn-ground").onclick = async () => {
    const object = state?.objects.find((item) => item.id === selectedId);
    if (!object) return;
    await api("/api/objects/move", { id: object.id, position: { ...object.position, y: groundY(object.position.x, object.position.z) } });
  };
  $("btn-queue-speak").onclick = async () => {
    const text = ($("speak-text") as HTMLTextAreaElement).value.trim();
    const position = speakPoint ?? { x: player.x, y: player.y, z: player.z };
    if (!text) return;
    await api("/api/build-requests", { text, position });
    $("speak-status").textContent = "Build request queued for Grok.";
  };
  for (const id of ["rig-azimuth", "rig-elevation", "rig-shoulder", "rig-distance"]) {
    $(id).addEventListener("input", async () => {
      rig.azimuth = Number(($("rig-azimuth") as HTMLInputElement).value);
      rig.elevation = Number(($("rig-elevation") as HTMLInputElement).value);
      rig.shoulder = Number(($("rig-shoulder") as HTMLInputElement).value);
      rig.distance = Number(($("rig-distance") as HTMLInputElement).value);
      await api("/api/prefs", { user: userKey, rig });
    });
  }
  $("comfort-vignette").addEventListener("change", () => {
    $("vignette").hidden = !($("comfort-vignette") as HTMLInputElement).checked;
  });
  $("turn-mode").addEventListener("change", () => { turnMode = ($("turn-mode") as HTMLSelectElement).value as "smooth" | "snap"; });
  $("loco-mode").addEventListener("change", () => { loco = ($("loco-mode") as HTMLSelectElement).value as typeof loco; });

  const map = $("jump-map") as HTMLCanvasElement;
  map.addEventListener("pointerdown", (event) => {
    const rect = map.getBoundingClientRect();
    const span = 280 / mapScale;
    const x = mapPan.x + ((event.clientX - rect.left) / rect.width - 0.5) * span;
    const z = mapPan.z + ((event.clientY - rect.top) / rect.height - 0.5) * span;
    $("map-coords").textContent = `${x.toFixed(1)}, ${z.toFixed(1)}`;
    teleportTo(x, z);
  });

  canvas.addEventListener("pointerdown", async (event) => {
    await audio.unlock();
    if (watchSession().enabled) return;
    if (consumeDoubleTap(event.clientX, event.clientY)) {
      event.preventDefault();
      return;
    }
    dragging = true;
    lastPointer = { x: event.clientX, y: event.clientY };
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Look still follows the drag if capture is unavailable. */ }
    const physicsClick = mode === "playing" || interact === "blast" || interact === "slash" || interact === "heat" || interact === "grab" || interact === "throw";
    if (physicsClick && await handlePhysicsClick(event.clientX, event.clientY)) return;
    if (mode === "playing") await interactPlay(event);
    else {
      try {
        await handleBuildClick(event);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Build failed");
      }
    }
  });
  canvas.addEventListener("dblclick", (event) => {
    event.preventDefault();
    moveToScreen(event.clientX, event.clientY);
  });
  canvas.addEventListener("pointermove", async (event) => {
    if (!dragging) return;
    const dx = event.clientX - lastPointer.x;
    const dy = event.clientY - lastPointer.y;
    lastPointer = { x: event.clientX, y: event.clientY };
    const selected = selectedId ? state?.objects.find((item) => item.id === selectedId) : undefined;
    const movable = Boolean(selected && state?.templates.find((item) => item.id === selected.templateId)?.movable);
    if (selectionCapturesDrag({ mode, tool, selectedId, movable, buttons: event.buttons, altKey: event.altKey })) {
      const object = selected;
      if (object) {
        const next = {
          x: object.position.x + dx * 0.03,
          y: object.position.y,
          z: object.position.z + dy * 0.03,
        };
        if (snapGrid) {
          next.x = Math.round(next.x);
          next.z = Math.round(next.z);
        }
        next.y = groundY(next.x, next.z);
        await api("/api/objects/move", { id: object.id, position: next });
      }
      return;
    }
    const next = dragLook(player, dx, dy);
    player.yaw = next.yaw;
    player.pitch = next.pitch;
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", (event) => {
    if (rig.mode === "third") {
      rig.distance = THREE.MathUtils.clamp(rig.distance + event.deltaY * 0.01, 1.5, 12);
    }
  }, { passive: true });
}

function tickMove(dt: number) {
  if (watchSession().enabled) {
    const watched = tickWatch(dt);
    if (watched) {
      player.x = watched.x;
      player.y = watched.y;
      player.z = watched.z;
      player.yaw = watched.yaw;
      player.pitch = watched.pitch;
      maybeShiftOrigin();
      const pos = `${player.x.toFixed(1)}, ${player.y.toFixed(1)}, ${player.z.toFixed(1)}`;
      if ($("status-pos").textContent !== pos) $("status-pos").textContent = pos;
    }
    return;
  }
  if (glide) {
    const t = Math.min(1, (performance.now() - glide.start) / 300);
    player.x = glide.fromX + (glide.toX - glide.fromX) * t;
    player.z = glide.fromZ + (glide.toZ - glide.fromZ) * t;
    if (t >= 1) {
      glide = null;
      sendPose(true);
    }
  }
  const wading = Boolean(state && player.y < waterAt(player.x,player.z) - 0.05);
  const speed = (loco === "fly" || mode === "building" ? 10 : 6) * dt * (wading ? 0.48 : 1);
  const axes = desktopKeyAxes(keys, renderer.xr.isPresenting);
  let forward = axes.forward;
  let strafe = axes.strafe;
  forward += -stick.y;
  strafe += stick.x;
  if (axes.turn) player.yaw = applyDesktopTurn(player.yaw, axes.turn, dt);
  if (keys.has("KeyQ")) player.yaw += (turnMode === "snap" ? 0 : 1.6) * dt;
  if (keys.has("KeyE")) player.yaw -= (turnMode === "snap" ? 0 : 1.6) * dt;
  if (forward || strafe) {
    const x=player.x+(-Math.sin(player.yaw)*forward+Math.cos(player.yaw)*strafe)*speed;
    const z=player.z+(-Math.cos(player.yaw)*forward-Math.sin(player.yaw)*strafe)*speed;
    if((loco==="fly" && mode!=="playing") || !blockedAtFortress(x,player.y,z,docks)){player.x=x;player.z=z;}
  }
  avatar.userData.moving = Boolean(forward || strafe || glide);
  avatar.userData.speed = Math.hypot(forward, strafe) * (speed / Math.max(dt, 0.001));
  if (!renderer.xr.isPresenting && (loco !== "fly" || mode === "playing")) settlePlayer(dt);
  else if (keys.has("Space")) player.y += speed;
  else if (keys.has("ShiftLeft")) player.y -= speed;
  maybeShiftOrigin();
  if (!renderer.xr.isPresenting) {
    const pos = `${player.x.toFixed(1)}, ${player.y.toFixed(1)}, ${player.z.toFixed(1)}`;
    if ($("status-pos").textContent !== pos) $("status-pos").textContent = pos;
  }
}

addEventListener("keydown", (event) => {
  if (event.code.startsWith("Arrow") && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement) && !(event.target instanceof HTMLSelectElement)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.code === "KeyQ" && turnMode === "snap") player.yaw += Math.PI / 6;
  if (event.code === "KeyE" && turnMode === "snap") player.yaw -= Math.PI / 6;
});
addEventListener("keyup", (event) => keys.delete(event.code));
addEventListener("resize", resizeRenderer);
window.visualViewport?.addEventListener("resize", resizeRenderer);
new ResizeObserver(resizeRenderer).observe(document.documentElement);
resizeRenderer();

const interactionGroups=[christmasGroup,vegGroup,hobbits.group,gandalf.group,orcs.group];
function localTerrain(x:number,z:number){return meshHeightAt(x+origin.x,z+origin.z);}
const xrSystem = createXrSystem({
  debris:collapse,
  objectName:id=>state?.objects.find(o=>o.id===id)?.name,
  setPrecision:level=>{carvePrecision=level;},
  changeSky,
  menuStatus:()=>({
    location:state ? locationName(player.x,player.z,state.biomeRules,meshHeightAt(player.x,player.z)) : "Loading…",
    time:formatClock(atmosphere.timeOfDay),
    weather:weatherLabel(normalizeWeather(atmosphere.blend<1 ? atmosphere.targetWeather : atmosphere.weather)),
  }),
  renderer,
  scene,
  camera,
  xrRig,
  objectGroup,
  getMode: () => mode,
  setMode: (next) => {
    mode = next;
    document.body.classList.toggle("playing", mode === "playing");
    $("mode-toggle").textContent = mode === "building" ? "Building" : "Playing";
    $("status-mode").textContent = mode === "building" ? "Building" : "Playing";
  },
  getTool: () => tool,
  setTool: (next) => {
    tool = next;
    document.querySelectorAll("[data-tool]").forEach((item) => item.classList.toggle("active", (item as HTMLElement).dataset.tool === next));
    showToolHint();
  },
  getPlayer: () => player,
  setPlayer: (patch) => {
    Object.assign(player, patch);
  },
  getOrigin: () => origin,
  groundY,
  blockedAt:(x,y,z)=>blockedAtFortress(x,y,z,docks),
  getTurnMode: () => turnMode,
  getLoco: () => loco,
  getBuildMode: () => mode,
  isBuildingFly: () => loco === "fly" && mode === "building",
  comfortVignette: () => ($("comfort-vignette") as HTMLInputElement).checked,
  setVignette: (on) => {
    $("vignette").hidden = !on;
  },
  canWrite: () => role !== "visitor",
  templates: () => shelves(state?.templates ?? []).flatMap(group=>group.items.map(({id,name})=>({id,name,department:group.name}))),
  paints: () => ["grass", "rock", "snow", "sand", "asphalt"],
  getTemplateId: () => ($("template-select") as HTMLSelectElement).value,
  setTemplateId: (id) => {
    ($("template-select") as HTMLSelectElement).value = id;
  },
  getPaint: () => ($("paint-select") as HTMLSelectElement).value,
  setPaint: (paint) => {
    ($("paint-select") as HTMLSelectElement).value = paint;
  },
  snapGrid: () => snapGrid,
  toggleSnap: () => {
    snapGrid = !snapGrid;
    $("btn-snap").textContent = snapGrid ? "Grid Snap" : "Free Move";
  },
  selectedId: () => selectedId,
  setSelectedId: selectObject,
  displaySigns: () => arcade.children.filter(c=>c.userData.objectId),
  applyTool: async (point, _held, amount, aim, handTool=tool) => {
    if (!state) return;
    const originNow = origin;
    const x = point.x + originNow.x;
    const z = point.z + originNow.z;
    if(handTool==="place") return placeTemplate({x,y:point.y,z});
    const signed = typeof amount === "number" ? amount : 1.3;
    if (handTool === "carve") {
      carveAim = { y: point.y, dx: aim?.dx ?? 0, dy: aim?.dy ?? 0, dz: aim?.dz ?? 1, fill: signed < 0 };
      const modeName = signed < 0 ? "fill" : "carve";
      strokeLive = _held;
      const depth=Math.max(.08,Math.abs(signed));
      applyLocalTool(x, z, modeName, depth);
      noteLocalEdit();
      if (_held) pendingStroke.push({ x, y: point.y, z, amount: depth, mode: modeName, dx: carveAim.dx, dy: carveAim.dy, dz: carveAim.dz, precision:carvePrecision });
      else if (role !== "visitor") await persistTool(x, z, modeName, Math.abs(signed));
      return;
    }
    const modeName = handTool === "raise" && signed < 0 ? "lower" : handTool;
    const step = Math.abs(signed);
    strokeLive = _held;
    applyLocalTool(x, z, modeName, step);
    noteLocalEdit();
    if (_held) pendingStroke.push({ x, y: point.y, z, amount: step, mode: modeName, dx: 0, dy: 0, dz: 0 });
    else if (role !== "visitor") await persistTool(x, z, modeName, step);
  },
  flushSculpt: () => flushSculpt(),
  effect: (name, point) => audio.effect(name, point),
  applyForce: applyInteract,
  explode: async (point,direct) => {
    if (!state) return;
    const worldId=state.worldId;
    hobbits.explode(point,direct,origin);
    gandalf.explode(point,direct,origin);
    orcs.explode(point,direct,origin);
    const instances=new Set<string>();
    for (const child of vegGroup.children) {
      for (const id of child.userData.ids ?? []) {
        const [x,z]=id.split(":")[2].split(",").map(Number);
        if (id===direct || Math.hypot(x-point.x,z-point.z)<=BLAST_RADIUS) instances.add(id);
      }
    }
    if (role === "visitor") {
      localPhysics.explode(state, point, direct, instances, groundY);
      renderLocalChanges();
      return;
    }
    await api("/api/physics/explode",{point,direct,worldId,instances:[...instances].slice(0,512)});
    const world=await api("/api/world");
    if (world.worldId===worldId && state?.worldId===worldId && world.revision >= state.revision) applyState(world,world.waterPaths,true);
  },
  worldId: () => state?.worldId,
  unloadedInstance: (id,position) => {
    // The source chunk can leave the streaming radius while the player carries a tree.
    if (!state || state.destroyedVeg?.includes(id) || state.objects.some(o=>o.id===id)) return false;
    const kind = id.split(":")[1];
    const prototype = kind === "oak" || kind === "pine" ? treePrototype(kind,1) : details[kind];
    if (!prototype) return false;
    const mesh = prototype.clone();
    mesh.userData.objectId = id;
    mesh.position.copy(position);
    mesh.updateMatrix();
    vegGroup.add(mesh);
    return true;
  },
  rotationFor: id => {
    const live=residentRoot(id);
    if(live)return live.quaternion.clone();
    const q = state?.objects.find(o => o.id === id)?.rotation;
    return q ? new THREE.Quaternion(q.x,q.y,q.z,q.w) : new THREE.Quaternion();
  },
  takeMallCopy,
  headlampOn: () => headlampOn,
  toggleHeadlamp: () => setHeadlamp(!headlampOn),
  wireframeOn: () => wireframeOn(),
  toggleWireframe: () => setWireframeView(!wireframeOn()),
  commitMove: async (id,position,q,supported=false,supportId="", speed=0) => {
    if(residentRoot(id))return;
    const landed = state?.objects.find((object) => object.id === id);
    const raised = position.y > meshHeightAt(position.x, position.z) + 0.7;
    if (!supported && !raised && landed && state) {
      const mass = Number(landed.props.mass ?? 0);
      const mesh = objectGroup.children.find((child) => child.userData.objectId === id);
      const footprint = mesh ? contactFootprint(mesh) : Math.max(0.2, Math.min(landed.scale.x, landed.scale.z) * 0.35);
      const dent = impactDent(mass, speed, footprint, groundCrushability(position.x, position.z, state.biomeRules, deltas));
      if (dent) {
        if (role === "visitor") localBuild.sculpt(state, position.x, position.z, "lower", state.biomeRules, dent.depth, dent.radius);
        else await api("/api/terrain/dent", { x: position.x, z: position.z, mass, speed, footprint });
        position.y -= dent.depth * 0.65;
      }
    }
    seated.delete(id);
    bottomOffsets.delete(id);
    motion.wake(id);
    if (supported && supportId) restingOn.set(id, supportId);
    else if (!raised) restingOn.delete(id);
    quietArrivals.add(id);
    const held=state?.objects.find(o=>o.id===id);
    const resume = !supported && !raised && (id === runnerId || held?.templateId==="village-grey");
    const drop = { x: position.x, y: position.y, z: position.z };
    const rotation = resume && id === runnerId ? { x: 0, y: 0, z: 0, w: 1 } : {x:q.x,y:q.y,z:q.z,w:q.w};
    if (role === "visitor") {
      localPhysics.move(id, drop, rotation);
      renderLocalChanges();
    } else {
      const worldId = state?.worldId;
      await api("/api/objects/move",{id,position:drop,rotation,worldId});
      const world = await api("/api/world");
      if (state?.worldId === worldId && world.worldId === worldId && world.revision >= (state?.revision ?? 0))
        applyState(world, world.waterPaths, true);
    }
    if((supported || raised) && held?.templateId==="village-grey"){
      const mesh=objectGroup.children.find(c=>c.userData.objectId===id);
      if(mesh){mesh.userData.patrol=false;mesh.visible=true;restGrey(mesh);dropAlienBody(id);}
    }
    if (resume) {
      const runner = objectGroup.children.find((child) => child.userData.objectId === id);
      if (runner) {
        runner.userData.patrol = true;
        runner.userData.patrolHome = { x: drop.x, y: drop.y, z: drop.z };
        runner.quaternion.identity();
        dropAlienBody(id);
        const seconds=Date.now()/1000;
        driveAlien(runner, { id, templateId:"village-grey", position: drop }, seconds, 0.016);
      }
    }
  },
  refresh: async () => {
    const world = await api("/api/world");
    applyState(world, world.waterPaths, false);
  },
  restoreWorld: async () => {
    if (role === "visitor") return;
    await api("/api/physics/restore", {});
    const world = await api("/api/world");
    applyState(world, world.waterPaths, true);
  },
  interactRoots: () => {interactionGroups[0]=christmasWorld?.group??christmasGroup;return interactionGroups;},
  raycastGround: (ox,oy,oz,dx,dy,dz) => groundCrossing(ox,oy,oz,dx,dy,dz,localTerrain),
  localFloor: () => xrLocalFloor,
  playInteract: async (id) => {
    const object = state?.objects.find((item) => item.id === id);
    if (!object) return;
    if (object.templateId === "door" || morgulSite(object.templateId,id)?.id===morgulGate) {
      await api("/api/objects/update", { id, patch: { props: { ...object.props, open: !object.props.open } } });
    } else if (object.templateId === "switch" || object.templateId === "lantern") {
      const lantern = state?.objects.find((item) => item.templateId === "lantern");
      if (lantern) await api("/api/objects/update", { id: lantern.id, patch: { props: { ...lantern.props, on: lantern.props.on === false } } });
    } else if (object.templateId === "crate") {
      await api("/api/objects/move", { id, position: { ...object.position, x: object.position.x + 0.4 } });
    } else {
      await applyInteract(id, "punch", 16);
    }
  },
  moveSelected: async (position) => {
    if (!selectedId) return;
    await api("/api/objects/move", { id: selectedId, position });
  },
  duplicateSelected: async () => {
    const object = state?.objects.find((item) => item.id === selectedId);
    if (!object || !state) throw new Error("Select a placed object first");
    localBuild.place(localObject(object.templateId, `${object.name} copy`, { ...object.position, x: object.position.x + 1.5 }));
    state = localBuild.merge(state);
    resetBodies();
    hotSyncObjects(state);
    noteLocalEdit();
    if (role !== "visitor") await api("/api/objects", { templateId: object.templateId, position: { ...object.position, x: object.position.x + 1.5 }, name: `${object.name} copy` });
  },
  deleteSelected: async () => {
    if (!selectedId || !state) return;
    localBuild.remove(selectedId);
    state = localBuild.merge(state);
    resetBodies();
    hotSyncObjects(state);
    noteLocalEdit();
    if (role !== "visitor") await api("/api/objects/delete", { id: selectedId });
  },
  listSaves: async () => collectSaves(),
  saveWorld: async (name, replace = false) => {
    await saveProgress(name, replace);
  },
  loadSave: async (id) => {
    await loadProgress(id);
  },
  undo: async () => {
    await api("/api/undo", {});
  },
  redo: async () => {
    await api("/api/redo", {});
  },
  visitMall: ()=>visit("object-mall"),
  visitCafe, visitShire,
  visitMiddleEarth: ()=>visit("middle-earth"),
  teleportPlaces: () => currentTeleportPlaces().map((place) => ({ id: place.id, name: place.name })),
  teleportToPlace: (id) => teleportToPlace(id),
  visitIsland: ()=>visit("starter-island"),
  cycleWorld: () => !owner ? visit(portalTarget(state?.biomeRules.preset) ?? "starter-island") : switchWorld(async () => {
    const data = await api("/api/worlds");
    data.worlds.sort((a:{id:string},b:{id:string})=>a.id.localeCompare(b.id));
    const index = Math.max(0, data.worlds.findIndex((item: { id: string }) => item.id === data.activeId));
    const next = data.worlds[(index + 1) % data.worlds.length];
    if (!next || next.id === data.activeId) {
      return api("/api/worlds/travel",{destination:portalTarget(state?.biomeRules.preset) ?? "starter-island",from:state?.worldId});
    }
    return api("/api/worlds/open", { id: next.id });
  }),
  setSpeakPoint: (point) => {
    speakPoint = point;
    $("speak-status").textContent = `Target ${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ${point.z.toFixed(1)}`;
    startSpeech();
  },
});

function applyVrControllerConfig(raw: unknown) {
  const next = normalizeVrControllerConfig(raw, vrControllerConfig.updatedAt);
  if (next.updatedAt === vrControllerConfig.updatedAt && vrControllerConfig.updatedAt !== 0) return;
  vrControllerConfig = next;
  xrSystem.setVrConfig(next);
}

let last = performance.now();
let mapTimer = 0;
let lastChunkX=NaN,lastChunkZ=NaN;
let poseTimer = 0;
const knownObjects = new Set<string>();
const quietArrivals = new Set<string>();

const presenceId = sessionStorage.getItem("qxr-client") || crypto.randomUUID();
sessionStorage.setItem("qxr-client", presenceId);
const deviceId = localStorage.getItem("qxr-device") || crypto.randomUUID();
localStorage.setItem("qxr-device", deviceId);

function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/Quest|OculusBrowser/i.test(ua) || navigator.xr) {
    if (/Quest|OculusBrowser/i.test(ua)) return "Quest 3";
  }
  if (/iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  if (/iPhone/i.test(ua)) return "iPhone";
  return "Desktop";
}

function accentFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  return `hsl(${hue} 42% 42%)`;
}

function accentHex(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  return `#${(hash & 0xffffff).toString(16).padStart(6, "0")}`;
}

type PeerPose = {
  clientId: string;
  name: string;
  device: string;
  deviceId?: string;
  accent: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  updatedAt: number;
};

const peers = new Map<string, {
  avatar: THREE.Group;
  label: THREE.Sprite;
  from: PeerPose;
  to: PeerPose;
  receivedAt: number;
  lastX: number;
  lastZ: number;
}>();

function namePill(text: string, accent: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(12,16,22,0.72)";
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 48, 18);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(36, 32, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4f7fb";
  ctx.font = "600 26px sans-serif";
  ctx.fillText(text.slice(0, 16), 54, 40);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(1.4, 0.35, 1);
  sprite.position.y = 2.05;
  return sprite;
}

function applyPeers(list: PeerPose[]) {
  list = list.filter((peer) => peer.clientId !== presenceId && peer.deviceId !== deviceId);
  const seen = new Set(list.map((peer) => peer.clientId));
  for (const [id, peer] of peers) {
    if (seen.has(id)) continue;
    peerGroup.remove(peer.avatar);
    peers.delete(id);
  }
  for (const pose of list) {
    const existing = peers.get(pose.clientId);
    if (!existing) {
      const remote = createCharacter(pose.accent || accentHex(pose.clientId));
      const label = namePill(pose.name || pose.device, pose.accent || accentHex(pose.clientId));
      remote.add(label);
      peerGroup.add(remote);
      peers.set(pose.clientId, { avatar: remote, label, from: pose, to: pose, receivedAt: performance.now(), lastX: pose.x, lastZ: pose.z });
      continue;
    }
    existing.from = {
      ...existing.to,
      x: existing.avatar.position.x + origin.x,
      y: existing.avatar.position.y,
      z: existing.avatar.position.z + origin.z,
      yaw: existing.avatar.rotation.y,
    };
    existing.to = pose;
    existing.receivedAt = performance.now();
  }
  $("status-presence").textContent = play.active ? "Solo" : `${peers.size + 1} here`;
}

function lerpAngle(from: number, to: number, t: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return from + delta * t;
}

function updatePeers(dt: number, clock: number) {
  for (const peer of peers.values()) {
    const t = Math.min(1, (performance.now() - peer.receivedAt) / 800);
    const x = peer.from.x + (peer.to.x - peer.from.x) * t;
    const z = peer.from.z + (peer.to.z - peer.from.z) * t;
    const y = groundY(x, z);
    peer.avatar.position.set(x - origin.x, y, z - origin.z);
    peer.avatar.rotation.y = lerpAngle(peer.from.yaw, peer.to.yaw, t);
    const speed = Math.hypot(x - peer.lastX, z - peer.lastZ) / Math.max(dt, 0.001);
    peer.lastX = x;
    peer.lastZ = z;
    animateCharacter(peer.avatar, clock, speed > 0.15, speed);
    peer.avatar.visible = true;
  }
}

let lastPosePost = -Infinity;
let lastWorldStamp = "";
let lastTap = { t: 0, x: 0, y: 0 };
let glide: { fromX: number; fromZ: number; toX: number; toZ: number; start: number } | null = null;
const stick = { x: 0, y: 0 };

function noteBugReportRequest(body: unknown) {
  if (!body || typeof body !== "object") return;
  const request = (body as { bugReport?: { requestId?: string; description?: string } | null }).bugReport;
  if (!request || typeof request.requestId !== "string") return;
  pendingBugReport = { requestId: request.requestId, description: typeof request.description === "string" ? request.description : "" };
}

function captureFlatView(): string {
  if (renderer.xr.isPresenting) {
    const shot = headsetSpectatorCamera(xrRig, renderer.xr.getCamera(), camera.far);
    return spectatorJpeg(renderer, scene, shot);
  }
  renderer.render(scene, camera);
  const width = Math.max(1, Math.min(1280, canvas.width));
  const height = Math.max(1, Math.round(canvas.height * (width / Math.max(1, canvas.width))));
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas.toDataURL("image/jpeg", 0.62);
  ctx.drawImage(canvas, 0, 0, width, height);
  return out.toDataURL("image/jpeg", 0.62);
}

function captureBugScreenshot(): string {
  return captureFlatView();
}

function bugPose(object: THREE.Object3D | null | undefined) {
  if (!object) return null;
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  if (renderer.xr.isPresenting && object === renderer.xr.getCamera()) {
    xrRig.updateMatrixWorld(true);
    position.copy(object.position).applyQuaternion(xrRig.quaternion).add(xrRig.position);
    quaternion.copy(xrRig.quaternion).multiply(object.quaternion);
  } else {
    object.getWorldPosition(position);
    object.getWorldQuaternion(quaternion);
  }
  return { x: position.x + origin.x, y: position.y, z: position.z + origin.z, qx: quaternion.x, qy: quaternion.y, qz: quaternion.z, qw: quaternion.w };
}

function nearbyBugEntities() {
  const found: Array<{ id: string; name: string; kind: string; x: number; y: number; z: number; distance: number }> = [];
  const consider = (id: string, name: string, kind: string, x: number, y: number, z: number) => {
    const distance = Math.hypot(x - player.x, y - player.y, z - player.z);
    if (!id || distance > BUG_NEARBY_METERS) return;
    found.push({ id, name, kind, x, y, z, distance });
  };
  for (const object of state?.objects ?? []) consider(object.id, object.name, object.templateId, object.position.x, object.position.y, object.position.z);
  for (const group of [hobbits.group, gandalf.group, orcs.group]) {
    for (const child of group.children) {
      const id = String(child.userData.objectId ?? "");
      consider(id, id, "npc", child.position.x + origin.x, child.position.y, child.position.z + origin.z);
    }
  }
  return found.sort((a, b) => a.distance - b.distance).slice(0, 40);
}

function nearestBugLandmark() {
  let best: { id: string; name: string; distance: number } | null = null;
  for (const landmark of state?.landmarks ?? []) {
    const distance = Math.hypot(landmark.position.x - player.x, landmark.position.z - player.z);
    if (!best || distance < best.distance) best = { id: landmark.id, name: landmark.name, distance };
  }
  return best;
}

function bugUiState() {
  const dialogs = [...document.querySelectorAll("dialog")].filter((dialog) => dialog.open).map((dialog) => dialog.id);
  const panel = document.getElementById("build-panel");
  return {
    mode,
    camera: rig.mode,
    mapOpen: document.body.classList.contains("map-open"),
    buildPanelOpen: Boolean(panel && !panel.classList.contains("collapsed") && panel.getAttribute("hidden") == null),
    dialogs,
    vrMenu: xrSystem.menuState(),
  };
}

async function submitBugReport() {
  const request = pendingBugReport;
  if (!request || bugReportSending) return;
  bugReportSending = true;
  pendingBugReport = null;
  try {
    const presenting = renderer.xr.isPresenting;
    const head = presenting ? renderer.xr.getCamera() : null;
    const left = xrSystem.controllers.find((item) => item.handedness === "left");
    const right = xrSystem.controllers.find((item) => item.handedness === "right");
    const snap = atmosphereSnapshot(atmosphere);
    const nearby = nearbyBugEntities();
    const imageDataUrl = captureBugScreenshot();
    const report = {
      requestId: request.requestId,
      sessionId: presenceId,
      description: request.description,
      worldId: state?.worldId ?? "",
      worldName: state?.worldName ?? "",
      position: { x: player.x, y: player.y, z: player.z },
      yaw: player.yaw,
      pitch: player.pitch,
      nearestLandmark: nearestBugLandmark(),
      timeOfDay: snap.timeOfDay,
      clock: snap.clock,
      weather: weatherLabel(normalizeWeather(snap.weather)),
      device: deviceLabel(),
      mode: presenting ? "vr" : rig.mode === "third" ? "third" : mode === "playing" ? "playing" : rig.mode === "first" ? "first" : mode,
      vr: presenting ? {
        presenting: true,
        headset: bugPose(head),
        leftController: bugPose(left?.grip ?? left?.controller),
        rightController: bugPose(right?.grip ?? right?.controller),
      } : { presenting: false, headset: null, leftController: null, rightController: null },
      fps: Math.round(bugFps * 10) / 10,
      frameMs: Math.round(bugFrameMs * 10) / 10,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      version: APP_VERSION,
      ui: {
        ...bugUiState(),
        perf: {
          frameMs: Math.round(bugFrameMs * 10) / 10,
          fps: Math.round(bugFps * 10) / 10,
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          framebufferScale: renderer.xr.isPresenting ? xrFramebuffer : renderer.getPixelRatio(),
          foveation: renderer.xr.isPresenting ? XR_FOVEATION : 0,
          shadowMapSize,
          far: camera.far,
        },
      },
      nearby,
      console: bugConsole.slice(-BUG_CONSOLE_LIMIT),
      imageDataUrl,
      capturedAt: new Date().toISOString(),
    };
    await fetch("/api/bug-report", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(report),
    });
  } catch (error) {
    console.warn("Bug report capture failed", error);
  } finally {
    bugReportSending = false;
  }
}

function xrHeadsetWorld() {
  const head = renderer.xr.getCamera();
  xrRig.updateMatrixWorld(true);
  const scene = new THREE.Vector3().copy(head.position).applyQuaternion(xrRig.quaternion).add(xrRig.position);
  return { x: scene.x + origin.x, y: scene.y, z: scene.z + origin.z };
}

function sendPose(force = false) {
  if (watchSession().enabled) return;
  const gap = renderer.xr.isPresenting ? 0.04 : 0.35;
  if (!force && poseTimer < gap) return;
  let fx = -Math.sin(player.yaw);
  let fy = Math.sin(player.pitch);
  let fz = -Math.cos(player.yaw);
  let x = player.x;
  let y = player.y;
  let z = player.z;
  if (renderer.xr.isPresenting) {
    const xrCam = renderer.xr.getCamera();
    const forward = headsetWorldForward(xrCam.quaternion, xrRig.quaternion);
    const look = headsetWorldLook(xrCam.quaternion, xrRig.quaternion);
    fx = forward.x;
    fy = look.y;
    fz = forward.z;
    const head = xrHeadsetWorld();
    if ([head.x, head.y, head.z].every(Number.isFinite) && Math.hypot(head.x - player.x, head.z - player.z) <= 2.5) {
      x = head.x;
      y = head.y;
      z = head.z;
      player.x = x;
      player.z = z;
    }
  }
  const length = Math.hypot(fx, fz) || 1;
  const payload = {
    type: "pose",
    x,
    y,
    z,
    position: { x, y, z },
    yaw: renderer.xr.isPresenting ? Math.atan2(-fx, -fz) : player.yaw,
    pitch: renderer.xr.isPresenting ? Math.asin(Math.max(-1, Math.min(1, fy))) : player.pitch,
    fx: fx / length,
    fy,
    fz: fz / length,
    forward: { x: fx / length, y: fy, z: fz / length },
    worldId: state?.worldId ?? "",
    mode: renderer.xr.isPresenting ? "vr" : mode,
    clientId: presenceId,
    deviceId,
    name: deviceLabel(),
    device: deviceLabel(),
    accent: accentHex(presenceId),
  };
  if (socket?.readyState === 1) socket.send(JSON.stringify(payload));
  const now = performance.now();
  if (force || now - lastPosePost >= (renderer.xr.isPresenting ? 40 : 350)) {
    lastPosePost = now;
    const post = () => fetch("/api/pose", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    void post().then(async (res) => {
      if (res.ok) noteBugReportRequest(await res.json().catch(() => null));
      if (res.status !== 401) return;
      await fetch("/api/session", { credentials: "include" });
      const retry = await post();
      if (retry.ok) noteBugReportRequest(await retry.json().catch(() => null));
    }).catch(() => {
      window.setTimeout(() => sendPose(true), 600);
    });
  }
  poseTimer = 0;
}

function hitGround(clientX: number, clientY: number): { x: number; z: number } | null {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(terrainGroup.children, true);
  if (hits[0]) return { x: hits[0].point.x + origin.x, z: hits[0].point.z + origin.z };
  const originRay = raycaster.ray.origin;
  const dir = raycaster.ray.direction;
  for (let step = 1; step <= 80; step += 1) {
    const dist = step * 2;
    const x = originRay.x + dir.x * dist + origin.x;
    const z = originRay.z + dir.z * dist + origin.z;
    const y = originRay.y + dir.y * dist;
    if (y <= groundY(x, z) + 0.4) return { x, z };
  }
  return null;
}

function showRipple(clientX: number, clientY: number) {
  const ripple = document.createElement("div");
  ripple.id = "move-ripple";
  ripple.style.left = `${clientX}px`;
  ripple.style.top = `${clientY}px`;
  document.body.append(ripple);
  setTimeout(() => ripple.remove(), 480);
}

function moveToScreen(clientX: number, clientY: number) {
  const hit = hitGround(clientX, clientY);
  if (!hit) return;
  glide = { fromX: player.x, fromZ: player.z, toX: hit.x, toZ: hit.z, start: performance.now() };
  showRipple(clientX, clientY);
  sendPose(true);
}

function consumeDoubleTap(clientX: number, clientY: number): boolean {
  const now = performance.now();
  const doubled = now - lastTap.t < 320 && Math.hypot(clientX - lastTap.x, clientY - lastTap.y) < 28;
  lastTap = { t: doubled ? 0 : now, x: clientX, y: clientY };
  if (!doubled) return false;
  moveToScreen(clientX, clientY);
  return true;
}

function bindMoveRing() {
  const ring = document.querySelector<HTMLElement>("#move-ring");
  const knob = document.querySelector<HTMLElement>("#move-knob");
  if (!ring || !knob) return;
  const update = (event: PointerEvent) => {
    const rect = ring.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    let dx = (event.clientX - cx) / radius;
    let dy = (event.clientY - cy) / radius;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    stick.x = dx;
    stick.y = dy;
    knob.style.transform = `translate(${dx * radius * 0.42}px, ${dy * radius * 0.42}px)`;
  };
  const stop = (event: PointerEvent) => {
    stick.x = 0;
    stick.y = 0;
    knob.style.transform = "";
    if (ring.hasPointerCapture(event.pointerId)) ring.releasePointerCapture(event.pointerId);
  };
  ring.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    ring.setPointerCapture(event.pointerId);
    update(event);
  });
  ring.addEventListener("pointermove", (event) => {
    if (!ring.hasPointerCapture(event.pointerId)) return;
    event.preventDefault();
    event.stopPropagation();
    update(event);
  });
  ring.addEventListener("pointerup", stop);
  ring.addEventListener("pointercancel", stop);
}
const firePosition=new THREE.Vector3();
let nextFireUpdate=0;
let catalogFireCount=0;
function syncFireAudio(time:number) {
  if (time<nextFireUpdate) return;
  nextFireUpdate=time+50;
  let count=0;
  for (const root of objectGroup.children) {
    if (!root.userData.hearth || !root.visible) continue;
    const {x,y,z}=root.position;
    const distance=Math.hypot(x+origin.x-player.x,z+origin.z-player.z);
    if (distance<22 && count<6) audio.fire(-(++count),{x:x+origin.x,y:y+.5,z:z+origin.z},distance);
  }
  for (let i=count+1;i<=catalogFireCount;i++) audio.fire(-i,null,0);
  catalogFireCount=count;
  for (const {flame,slot} of burns.values()) {
    firePosition.copy(flame.position);
    firePosition.x+=origin.x;
    firePosition.z+=origin.z;
    audio.fire(slot,flame.visible ? firePosition : null,Math.hypot(firePosition.x-player.x,firePosition.y-player.y-1.6,firePosition.z-player.z));
  }
  for (let slot=0;slot<6;slot++) {
    const torch=slot>=4 ? xrSystem.torches[slot-4] : null;
    const pit=christmasWorld?.hearths[slot];
    const emitter=torch?.light ?? pit?.light;
    if (!emitter || !(torch?.visible ?? pit?.group.visible)) {
      audio.fire(slot,null,0);
      continue;
    }
    emitter.getWorldPosition(firePosition);
    firePosition.x+=origin.x;
    firePosition.z+=origin.z;
    audio.fire(slot,firePosition,Math.hypot(firePosition.x-player.x,firePosition.y-player.y-1.6,firePosition.z-player.z),!!torch);
  }
}

renderer.setAnimationLoop((time) => {
  const elapsed = (time - last) / 1000;
  const dt = Math.min(0.05, elapsed);
  last = time;
  tickMove(dt);
  xrSystem.update(dt);
  tickBodies(dt, time * 0.001);
  checkDoor(time);
  updateCamera();

  waterMaterial.uniforms.uTime.value = time * 0.001;
  const cam = camera;
  if (renderer.xr.isPresenting) {
    const head = renderer.xr.getCamera();
    const forward = headsetWorldForward(head.quaternion, xrRig.quaternion);
    audio.setListener(player.x, xrRig.position.y + head.position.y, player.z, forward.x, 0, forward.z);
  } else {
    audio.setListener(player.x, player.y + 1.6, player.z, -Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  }

  const clock = time * 0.001;
  atmosphere = stepAtmosphere(atmosphere, dt, Math.random, atmosphere);
  const patrolSeconds=Date.now()/1000;
  const winterDistance=christmasWorld ? Math.hypot(player.x-CHRISTMAS_ISLAND.x,player.z-CHRISTMAS_ISLAND.z) : Infinity;
  const cafeDistance=state?.biomeRules.preset==="starter-island"?Math.hypot(player.x-cafe.x,player.z-cafe.z):Infinity;
  tickLane(clock,player.x-origin.x,player.z-origin.z);
  cafeSnow.visible=cafeDistance<42;
  if(cafeSnow.visible){
    cafeSnow.position.set(cafe.x-origin.x,(state?.biomeRules.waterLevel??1.15)+2.9,cafe.z-origin.z);
    const uniforms=cafeSnow.material.uniforms;
    uniforms.time.value=clock;
    uniforms.drift.value=clock*.32;
    uniforms.intensity.value=atmosphere.weather==="snow_flurry"?1:.58;
    cafePowder.advance(dt,atmosphere.weather==="snow_flurry");
  }
  cafePowder.walk(player.x,player.z,cafeDistance<27 && !glide && Math.abs(player.y-groundY(player.x,player.z))<.09);
  const localSnow=winterDistance<30 || cafeSnow.visible;
  const flurry=atmosphere.weather==="snow_flurry" || atmosphere.targetWeather==="snow_flurry";
  worldSnow.visible=flurry && !localSnow;
  if(worldSnow.visible){
    worldSnow.position.set(player.x-origin.x,player.y,player.z-origin.z);
    const uniforms=worldSnow.material.uniforms;
    uniforms.time.value=clock;
    uniforms.drift.value=clock*.32;
    uniforms.intensity.value=atmosphere.weather==="snow_flurry"?1:.58;
  }
  const skyNow = skyRig.update(atmosphere, dt, clock, player.x - origin.x, player.y, player.z - origin.z,localSnow);
  const cover=sky.material.uniforms.cover;
  cover.value+=anduinMist.value*.66*(1-cover.value);
  const previousFlash=stormFlash;
  stormFlash=storm.update(onIsland()?state!.biomeRules.seed:undefined,clock,player,origin,
    sky.material.uniforms.sunDir.value.y,sky.material.uniforms.horizon.value,meshHeightAt,localThunder);
  const localFlashChanged=stormFlash!==previousFlash && (stormFlash===0 || mordorCoverage(state?.biomeRules.preset,player.x,player.z)>0);
  const lightningChanged = localFlashChanged || Math.abs(skyNow.lightning - lastLightning) > 0.02 || (skyNow.lightning===0 && lastLightning>0);
  if (due(time, lastAtmosphereAt, ATMOSPHERE_INTERVAL_MS) || lightningChanged) {
    applyEnvironment(skyNow.lightning);
    lastAtmosphereAt = time;
    lastLightning = skyNow.lightning;
  } else if (skyNow.lightning > 0) {
    renderer.toneMappingExposure = atmosphereSnapshot(atmosphere).exposure + skyNow.lightning * 0.35;
  }
  setTreeWind(clock * skyNow.wind);
  if (christmasWorld && state) {
    const runner=objectGroup.children.find(o=>o.userData.objectId===runnerId);
    if (runner?.userData.patrol && !xrSystem.manipulating(runnerId)) {
      runner.visible=winterDistance<75;
      const saved=state.objects.find((object)=>object.id===runnerId);
      if (runner.visible && saved) driveAlien(runner, saved, patrolSeconds, dt);
    } else if (runner && !xrSystem.manipulating(runnerId)) {
      runner.visible=true;
    } else if (xrSystem.manipulating(runnerId)) dropAlienBody(runnerId);
    const flurry=atmosphere.weather==="snow_flurry" || atmosphere.weather==="rainstorm";
    if (winterDistance<70) powder.advance(dt,flurry);
    const onSnow=!glide && winterDistance<27 &&
      Math.abs(player.y-groundY(player.x,player.z))<.09 &&
      biomeAt(player.x,player.z,state.biomeRules,deltas).biome==="snow";
    powder.walk(player.x,player.z,onSnow);
    updateChristmas(christmasWorld,clock,dt,player.x,player.z,renderer.xr.isPresenting,powder.cover.value,skyNow.wind,flurry);
  }
  if (!renderer.xr.isPresenting) animateCharacter(avatar, clock, Boolean(avatar.userData.moving), Number(avatar.userData.speed ?? 0));
  updatePeers(dt, clock);
  collapse.tick(dt,origin,groundY);
  wakeResting(dt);
  fadeCrushed();
  if (state) {
    const seconds=patrolSeconds;
    for (const child of objectGroup.children) {
      const id=String(child.userData.objectId ?? "");
      if (id===runnerId) continue;
      if (!child.userData.patrol) {
        if (child.userData.patrolHome) child.visible=true;
        continue;
      }
      if (xrSystem.manipulating(id)) { dropAlienBody(id); continue; }
      const homeAt=child.userData.patrolHome as {x:number;y?:number;z:number} | undefined;
      if (!homeAt) continue;
      if((homeAt.x-player.x)**2+(homeAt.z-player.z)**2>96**2)continue;
      child.visible=true;
      driveAlien(child, {id, templateId:"village-grey", position:{x:homeAt.x, y:homeAt.y ?? 0, z:homeAt.z}}, seconds, dt);
    }
  }
  if (heldId) {
    const held = residentRoot(heldId) ?? objectGroup.children.find((child) => child.userData.objectId === heldId);
    if (held) {
      held.matrixAutoUpdate = true;
      held.position.set(player.x - origin.x - Math.sin(player.yaw) * 1.2, player.y + 1.1, player.z - origin.z - Math.cos(player.yaw) * 1.2);
    }
  }
  forgeHeat.value=pitHeat.value=0;
  searchStrength.value=cloudLight.value.w=0;
  for (const child of objectGroup.children) {
    const mallDistance = Math.hypot(child.position.x+origin.x-player.x,child.position.z+origin.z-player.z);
    if (child.userData.lane) laneDetail(child,mallDistance);
    if (state?.biomeRules.preset==="object-mall") {
      child.visible = mallDistance<36 || xrSystem.manipulating(String(child.userData.objectId ?? ""));
      if (!child.visible) continue;
    }
    if (state?.biomeRules.preset!=="object-mall" || mallDistance<20 || xrSystem.manipulating(String(child.userData.objectId ?? ""))) {
      modelTicks.get(child)?.(dt,clock,player.x-origin.x,player.z-origin.z);
      if(child.visible && child.userData.scanningEye){
        const eye:THREE.Object3D=child.userData.scanningEye();
        aimSearchlight(eye,origin,glow);
      }
      if(child.userData.objectId==="isengard-forges")forgeHeat.value=1-THREE.MathUtils.smoothstep(mallDistance,390,500);
      if(child.userData.objectId==="isengard-pits")pitHeat.value=1-THREE.MathUtils.smoothstep(mallDistance,390,500);
      if (child.userData.composite) animateComposite(child, clock);
      if (child.userData.festive) animateFigure(child, clock, mallDistance);
      if (child.userData.santa) animateSanta(child, clock, mallDistance);
    }
  }
  const terrainChanged=lawnDirty;
  if(onIsland() && island?.grid.shire && landscape){
    if(!shireLawn){
      shireLawn=new ShireLawn();
      shireBatches.group.add(shireLawn.mesh);
    }
    shireLawn.mesh.position.set(SHIRE_X-origin.x,0,SHIRE_Z-origin.z);
    shireLawn.update(player.x,player.z,(x,z)=>sampleHeight(x,z,state!.biomeRules,deltas),lawnDirty);
    lawnDirty=false;
  }else if(shireLawn){
    shireLawn.mesh.visible=false;
    lawnDirty=true;
  }
  shireBatches.update(objectGroup.children,player.x-origin.x,player.z-origin.z,clock,renderer.xr.isPresenting?renderer.xr.getCamera():cam,xrRig);
  updateBoundLods(player.x-origin.x,player.z-origin.z);
  tickFir(clock);
  animateBurns(clock);
  syncFireAudio(time);
  tickTransporters(performance.now(), scene);
  updateViewPose();
  const residentEye=renderer.xr.isPresenting?lampPosition:avatarHead.set(player.x-origin.x,player.y+1.62,player.z-origin.z);
  refreshStaticObstacles();
  hobbits.update(dt,sunAltitude,residentEye,residentGround,renderer.xr.isPresenting?renderer.xr.getCamera():cam,
    origin,id=>id===heldId || xrSystem.manipulating(id),xrRig,terrainChanged,staticObstacles);
  gandalf.update(elapsed,sunAltitude,residentEye,residentGround,renderer.xr.isPresenting?renderer.xr.getCamera():cam,
    origin,id=>id===heldId || xrSystem.manipulating(id),xrRig,terrainChanged,staticObstacles);
  orcs.update(dt,sunAltitude,residentEye,residentGround,renderer.xr.isPresenting?renderer.xr.getCamera():cam,
    origin,id=>id===heldId || xrSystem.manipulating(id),xrRig);
  shireLighting.update(objectGroup.children,lampPosition,lampDirection,clock,glow,origin,meshHeightAt,terrainChanged);
  applyCaveLighting();
  updateHeadlamp();
  drawPortal(clock);
  if (renderer.xr.isPresenting) {
    shadowFrame++;
    renderer.shadowMap.needsUpdate = shadowFrame % 2 === 0;
    const nextScale = nextFramebufferScale(xrFramebuffer, bugFrameMs);
    if (nextScale !== xrFramebuffer) {
      xrFramebuffer = nextScale;
      renderer.xr.setFramebufferScaleFactor(xrFramebuffer);
    }
  }
  renderer.render(scene, cam);
  bugFrameMs = Math.max(1, elapsed * 1000);
  bugFps = bugFps * 0.9 + (1000 / bugFrameMs) * 0.1;
  if (pendingBugReport && !bugReportSending) void submitBugReport();
  mapTimer += dt;
  poseTimer += dt;
  if (stick.x || stick.y) sendPose();
  if (!renderer.xr.isPresenting && mapTimer > 0.35 && mode === "building") {
    drawMap();
    mapTimer = 0;
  }
  const stride=onIsland()?6:CHUNK_SIZE;
  const cx=Math.floor(player.x/stride),cz=Math.floor(player.z/stride);
  if(cx!==lastChunkX || cz!==lastChunkZ){
    refreshChunks();
    lastChunkX=cx;lastChunkZ=cz;
  }
  sendPose();
});

bindUi();
boot().catch((error) => {
  console.error(error);
  setStatus("Failed to load world");
});
