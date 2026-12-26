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
import { alienAt, alienRuns, home, livePosition, nearRunnerPath, onRoute, resumeHome, runnerAt, runnerId } from "../shared/runner.ts";
import { alienPose, clearAlienBodies, collectObstacles, dropAlienBody, ensureAlienBody, stepAlien, type Obstacle } from "../shared/alienAvoidance.ts";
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
import {
  CHUNK_SIZE,
  defaultCameraRig,
  type CameraRig,
  type TerrainChunkDelta,
  type Vec3,
  type WorldObject,
  type WorldState,
} from "../shared/schema.ts";
import { locationName, CHRISTMAS_ISLAND, biomeAt, canGrowTrees, christmasMask, chunkKey, hash2, sampleHeight, worldToChunk } from "../shared/terrain.ts";
import { buildChristmasVillage, updateChristmas, type ChristmasWorld } from "./christmas.ts";
import { computeAllFlows, type WaterPath } from "../shared/water.ts";
import { SpatialAudio } from "./audio.ts";
import { createCharacter, createProp } from "./props.ts";
import { animateCharacter } from "./avatar.ts";
import { setTreeWind, treePrototype } from "./trees.ts";
import { buildChunkGeometry, buildWaterRibbon, lodResolution, patchChunkMesh } from "./terrainMesh.ts";
import { makeSurfaceMaps, makeTerrainMaterial } from "./textures.ts";
import { makeOceanMaterial } from "./waterMaterial.ts";
import { createXrSystem } from "./xr.ts";
import { beginTransporter, tickTransporters } from "./transporter.ts";
import { playArrival } from "./arrivals.ts";
import { defaultVrControllerConfig, normalizeVrControllerConfig, type VrControllerConfig } from "../shared/vrControllerConfig.ts";
import { WorldPreview } from "./worldPreview.ts";
import { animateComposite, createComposite } from "./composite.ts";
import { diffWorldObjects, type SceneObjectView } from "./sceneSync.ts";
import { DebrisField } from "./debris.ts";
import type { DebrisBody, ForceKind } from "../shared/physics.ts";
import { randomizeSky, atmosphereSnapshot, createAtmosphere, formatClock, normalizeWeather, stepAtmosphere, weatherLabel, type AtmosphereState } from "../shared/atmosphere.ts";
import { bodyDirection } from "../shared/ephemeris.ts";
import { headsetWorldForward } from "../shared/xrControls.ts";
import { createSkyRig, skyPalette } from "./sky.ts";
import type { CompositePart } from "../shared/composite.ts";
import {
  ATMOSPHERE_INTERVAL_MS,
  XR_FRAMEBUFFER_SCALE,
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
  preserveDrawingBuffer: false,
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
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  sendPose(true);
});
renderer.xr.addEventListener("sessionend", () => {
  xrRig.position.set(0, 0, 0);
  xrRig.rotation.set(0, 0, 0);
  standOnGround();
  avatar.visible = rig.mode === "third";
  applyXrPresentation(false);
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

const hemi = new THREE.HemisphereLight(0xffe2c4, 0x4d5c3a, 1.12);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd2a1, 2.45);
const headlamp = new THREE.SpotLight(0xfff4dc, 0, 48, Math.PI / 7.2, 0.42, 1.15);
headlamp.castShadow = false;
const headlampFill = new THREE.PointLight(0xffe6c2, 0, 10, 1.6);
scene.add(headlamp, headlamp.target, headlampFill);
let headlampOn = false;
sun.castShadow = true;
let shadowSpan = 65;
let shadowMapSize = 2048;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 8;
sun.shadow.camera.far = 320;
sun.shadow.camera.left = -shadowSpan;
sun.shadow.camera.right = shadowSpan;
sun.shadow.camera.top = shadowSpan;
sun.shadow.camera.bottom = -shadowSpan;
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 0.035;
scene.add(sun);
scene.add(sun.target);

const skyRig = createSkyRig(scene);
let atmosphere: AtmosphereState = createAtmosphere();
let seenAtmosphereEpoch = 0;
let atmosphereReady = false;
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(700, 48, 32),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color("#6f9ec8") },
      bottom: { value: new THREE.Color("#d7e6f2") },
      horizon: { value: new THREE.Color("#e7f1f8") },
      horizonStrength: { value: 0.28 },
    },
    vertexShader: `precision highp float; varying vec3 vView; void main(){ vec4 viewPos = modelViewMatrix * vec4(position, 1.0); vView = viewPos.xyz; gl_Position = projectionMatrix * viewPos; }`,
    fragmentShader: `precision highp float; varying vec3 vView; uniform vec3 top; uniform vec3 bottom; uniform vec3 horizon; uniform float horizonStrength; void main(){ vec3 viewDir = normalize(vView); vec3 dir = normalize(vec3(dot(viewDir, vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])), dot(viewDir, vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1])), dot(viewDir, vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])))); float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0); vec3 color = mix(bottom, top, smoothstep(0.42, 0.92, h)); float band = pow(1.0 - abs(dir.y), 3.4); color = mix(color, horizon, band * horizonStrength); gl_FragColor = vec4(color, 1.0); }`,
  }),
);
sky.frustumCulled = false;
scene.add(sky);

const maps = makeSurfaceMaps();
const powder=new Powder();
const cafeSnow=snowfall();
cafeSnow.visible=false;
scene.add(cafeSnow);
const cafePowder=new Powder(cafe);
const terrainMaterial = makeTerrainMaterial(maps,powder,cafePowder);
const waterMaterial = makeOceanMaterial();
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

const terrainGroup = new THREE.Group();
const objectGroup = new THREE.Group();
const waterGroup = new THREE.Group();
const ocean = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 48, 48), waterMaterial);
ocean.rotation.x = -Math.PI / 2;
ocean.updateMatrix();
ocean.matrixAutoUpdate = false;
ocean.receiveShadow = false;
ocean.castShadow = false;
const vegGroup = new THREE.Group();
const christmasGroup = new THREE.Group();
scene.add(arcade, terrainGroup, objectGroup, waterGroup, vegGroup, christmasGroup, ocean);
let christmasWorld: ChristmasWorld | null = null;
const debrisField = new DebrisField();
scene.add(debrisField.group);
let interact: ForceKind | "grab" | "throw" | "restore" = "punch";
let heldId: string | null = null;
const seenDestroyed = new Set<string>();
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
let snapGrid = true;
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

function resizeRenderer() {
  const width = viewportWidth();
  const height = viewportHeight();
  camera.aspect = width / height;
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
  mesh.userData.lane = object.templateId.startsWith("cafe-");
  if (object.templateId==="village-grey") {
    const patrol=alienRuns(object);
    if (mesh.userData.patrol && !patrol) restGrey(mesh);
    mesh.userData.patrol=patrol;
    mesh.userData.patrolHome={...object.position};
    mesh.visible=true;
  }
  mesh.position.set(object.position.x - base.x, object.position.y, object.position.z - base.z);
  mesh.quaternion.set(object.rotation.x, object.rotation.y, object.rotation.z, object.rotation.w);
  if (mesh.userData.restRotation) mesh.quaternion.multiply(mesh.userData.restRotation);
  if (object.props.lean) mesh.rotateZ(Number(object.props.lean) * 0.35);
  mesh.scale.set(object.scale.x, object.scale.y, object.scale.z);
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
  if (villageOnly(object) || object.props.destroyed === true) return null;
  const mesh=propModel(object,template,lod);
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
  const diff = diffWorldObjects(sceneViews(), next.objects.filter(o => !o.props.destroyed && !villageOnly(o)));
  for (const id of diff.removed) {
    const mesh = objectGroup.children.find((child) => child.userData.objectId === id);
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

function applyState(next: WorldState, paths?: WaterPath[], hot = false, respawn=false) {
  if (play.active && !respawn && next!==sharedSnapshot) return;
  const arriving=respawn || !state || state.worldId!==next.worldId;
  if (arriving) {
    // Build chunks at the destination, even when arriving by socket or polling.
    travelEpoch++;
    const spawn=next.landmarks.find(mark=>mark.id==="spawn") ?? next.landmarks[0];
    player.x=spawn?.position.x ?? 0;
    player.z=spawn?.position.z ?? 8;
    player.yaw=Math.PI;
    player.pitch=-.12;
    glide=null;
    dragging=false;
    heldId=selectedId=null;
    speakPoint=null;
    if (state?.worldId!==next.worldId) {
      seenDestroyed.clear();
      debrisField.clear();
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
    next = localBuild.merge(localPhysics.merge(next));
  }
  const previous = state;
  if (previous?.worldId !== next.worldId || previous?.biomeRules.preset !== next.biomeRules.preset) {powder.reset();cafePowder.reset();clearAlienBodies();}
  if (previous && previous.worldId === next.worldId) {
    const old = new Map(previous.objects.map(o=>[o.id,o]));
    for (const o of next.objects) {
      const prior=old.get(o.id);
      if (hot && prior && !o.props.destroyed && !villageOnly(o) && ((o.id===runnerId && onRoute(prior.position)!==onRoute(o.position)) ||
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
      if (o.props.destroyed && !prior.props.destroyed) collapse.drop(root,mask,origin);
      else if (prior.props.destroyed && !o.props.destroyed) collapse.clear();
      syncPosts(root,mask);
    }
  } else collapse.clear();
  if (previous?.worldId !== next.worldId) {
    selectedId = null;
    $("mall-help").textContent = "Select an exhibit or its sign. Switch worlds and use Place to make a copy.";
  }
  state = { ...next, tunnels: [] };
  terrainMaterial.userData.laneEnabled.value=next.biomeRules.preset==="starter-island";
  syncArcade(next);
  $("mall-help").hidden = next.biomeRules.preset !== "object-mall";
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
  syncDestruction(previous, next);
  if (!terrainChanged && previous) {
    const vegetation = (w: WorldState) => JSON.stringify([w.portalAway,w.destroyedVeg,w.objects.filter(o=>o.id.startsWith("veg:")).map(o=>o.id)]);
    if (vegetation(previous) !== vegetation(next)) rebuildVegetation();
    else syncVillage();
  }
  if (!hot || terrainChanged) {
    rebuildWater();
    refreshChunks(true);
  } else if (previous && previous.waterSources.length !== next.waterSources.length) {
    rebuildWater();
  }
  if (arriving) {
    standOnGround();
    xrSystem.arrive();
    resetMapView();
  }
  syncBurns(next);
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
    sun.castShadow = false;
  } else {
    renderer.shadowMap.enabled = true;
  }
}

function applyXrPresentation(presenting: boolean) {
  const quality = xrQuality(presenting, desktopPixelRatio);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.xr.setFoveation(quality.foveation);
  renderer.shadowMap.type = quality.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  shadowMapSize = quality.shadowMapSize;
  shadowSpan = quality.shadowSpan;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  if (sun.shadow.map) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.camera.updateProjectionMatrix();
  applyShadowQuality(presenting);
  applyMallQuality();
  applyEnvironment();
}

const flashTint=new THREE.Color("#c5deff");
function applyEnvironment(lightning = 0) {
  const snap = atmosphereSnapshot(atmosphere);
  const weather = normalizeWeather(snap.weather);
  const useMoon = snap.sunAltitude < 0 && snap.moonAltitude > 0;
  const sourceAlt = useMoon ? snap.moonAltitude : snap.sunAltitude;
  const sourceAz = useMoon ? snap.moonAzimuth : snap.sunAzimuth;
  const toward = bodyDirection(Math.max(sourceAlt, 6), sourceAz);
  const texel = (shadowSpan * 2) / shadowMapSize;
  const sx = Math.round((player.x - origin.x) / texel) * texel;
  const sz = Math.round((player.z - origin.z) / texel) * texel;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + toward.x * 140, toward.y * 140, sz + toward.z * 140);
  sun.shadow.camera.updateProjectionMatrix();
  const night = snap.sunAltitude <= 0;
  const weatherDim = 1 - snap.cloudCover * 0.72;
  sun.castShadow = snap.directional > 0.05 || lightning > 0;
  sun.intensity = (useMoon ? snap.moonIllumination * Math.max(0, snap.moonAltitude) / 90 : Math.max(0, snap.sunAltitude) / 55) * 2.4 * weatherDim + lightning * 1.4;
  if (!useMoon && snap.sunAltitude <= 0) sun.intensity = lightning * 1.4;
  sun.color.set(useMoon ? "#c5d4ea" : snap.sunAltitude < 8 ? "#ff9a4a" : "#fff1d2");
  const fogDensity = weather === "misty_fog" ? 0.03 : weather === "rainstorm" ? 0.016 : weather === "light_rain" ? 0.012 : weather === "snow_flurry" ? 0.011 : night ? 0.004 : 0.0065;
  (scene.fog as THREE.FogExp2).density = fogDensity;
  renderer.toneMappingExposure = snap.exposure + lightning * 0.35;
  hemi.intensity = snap.ambient;
  hemi.color.set(night ? "#1c2740" : "#ffe6c8");
  hemi.groundColor.set(night ? "#0c1016" : "#4d5c3a");
  applyMallQuality();
  if(state?.biomeRules.preset==="starter-island" && Math.hypot(player.x-cafe.x,player.z-cafe.z)<42 && night){
    hemi.color.set(0xabbbe2);
    hemi.groundColor.set(0xffc694);
    hemi.intensity=1.08;
    (scene.fog as THREE.FogExp2).density=.018;
  }
  const palette = skyPalette(snap.sunAltitude, weather, snap.cloudCover);
  const top = sky.material as THREE.ShaderMaterial;
  top.uniforms.top.value.set(palette.top);
  top.uniforms.bottom.value.set(palette.bottom);
  top.uniforms.horizon.value.set(palette.horizon);
  top.uniforms.horizonStrength.value = palette.horizonStrength;
  if (lightning>0) {
    sun.color.lerp(flashTint,lightning);
    top.uniforms.top.value.lerp(flashTint,lightning*.16);
    top.uniforms.horizon.value.lerp(flashTint,lightning*.24);
  }
  (scene.fog as THREE.FogExp2).color.set(palette.horizon);
  if (!renderer.xr.isPresenting) {
    const time=formatClock(atmosphere.timeOfDay), label=weatherLabel(weather);
    if ($("sky-time").textContent!==time) $("sky-time").textContent=time;
    if ($("sky-weather").textContent!==label) $("sky-weather").textContent=label;
  }
}

function changeSky(field:"time"|"weather") {
  atmosphere=randomizeSky(atmosphere,field);
  applyEnvironment();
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
  waterGroup.clear();
  const allPoints: Vec3[] = [];
  for (const path of waterPaths) {
    const ribbon = new THREE.Mesh(buildWaterRibbon(path.points, origin.x, origin.z), streamMaterial);
    ribbon.receiveShadow = false;
    ribbon.castShadow = false;
    ribbon.matrixAutoUpdate = false;
    ribbon.updateMatrix();
    waterGroup.add(ribbon);
    allPoints.push(...path.points);
    if (path.basin) {
      const pond = new THREE.Mesh(new THREE.CircleGeometry(2.4 + path.points.length * 0.02, 28), streamMaterial);
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(path.basin.x - origin.x, path.basin.y + 0.05, path.basin.z - origin.z);
      waterGroup.add(pond);
    }
  }
  audio.setWater(allPoints);
}

function refreshChunks(force = false) {
  if (!state) return;
  if (state.biomeRules.preset === "object-mall") {
    for (const mesh of chunks.values()) {
      terrainGroup.remove(mesh);
      mesh.geometry.dispose();
    }
    chunks.clear();
    rebuildVegetation();
    if (wireframeOn()) applyWireframe(arcade);
    return;
  }
  const { chunkX, chunkZ } = worldToChunk(player.x, player.z);
  const needed = new Set<string>();
  for (let z = chunkZ - 4; z <= chunkZ + 4; z++) {
    for (let x = chunkX - 4; x <= chunkX + 4; x++) {
      const key = `${x},${z}`;
      needed.add(key);
      const dist = Math.max(Math.abs(x - chunkX), Math.abs(z - chunkZ));
      const res = lodResolution(dist);
      const existing = chunks.get(key);
      if (existing && !force && existing.userData.res === res && existing.userData.originX === origin.x) continue;
      if (existing) {
        terrainGroup.remove(existing);
        existing.geometry.dispose();
      }
      const geometry = buildChunkGeometry(x, z, state.biomeRules, deltas, res, origin.x, origin.z);
      const mesh = new THREE.Mesh(geometry, terrainMaterial);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.userData = { res, originX: origin.x, chunkX: x, chunkZ: z };
      mesh.frustumCulled = false;
      terrainGroup.add(mesh);
      chunks.set(key, mesh);
      if (wireframeOn()) applyWireframe(mesh);
    }
  }
  for (const [key, mesh] of chunks) {
    if (!needed.has(key)) {
      terrainGroup.remove(mesh);
      mesh.geometry.dispose();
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
  if (state.biomeRules.preset === "object-mall") {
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
  for (const object of state.objects) {
    signature = (signature * 33 + Math.round(object.position.x * 10) + Math.round(object.position.z * 10) * 7 + (object.props.destroyed === true ? 1 : 0)) | 0;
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
    const pose = alienPose(object.id);
    const live = pose ?? (object.id === runnerId ? runnerAt(Date.now() / 1000) : alienAt(object, Date.now() / 1000));
    alienScratch.push({ id: object.id, x: live.x, z: live.z, radius: 0.4 });
  }
  return alienScratch;
}

function pathHeading(object: { id: string; templateId?: string; position: { x: number; y: number; z: number } }, seconds: number) {
  const here = object.id === runnerId ? runnerAt(seconds) : alienAt(object, seconds);
  const next = object.id === runnerId ? runnerAt(seconds + 0.08) : alienAt(object, seconds + 0.08);
  return { heading: Math.atan2(next.x - here.x, next.z - here.z), speed: Math.hypot(next.x - here.x, next.z - here.z) / 0.08, x: here.x, z: here.z };
}

function driveAlien(mesh: THREE.Object3D, object: { id: string; templateId?: string; position: { x: number; y: number; z: number } }, seconds: number, dt: number) {
  refreshStaticObstacles();
  const path = pathHeading(object, seconds);
  const body = ensureAlienBody(object.id, path.x, path.z, path.heading, object.position.x, object.position.z);
  const pull = Math.hypot(path.x - body.x, path.z - body.z);
  const desired = pull > 2.4 ? Math.atan2(path.x - body.x, path.z - body.z) : path.heading;
  stepAlien(body, dt, desired, path.speed, alienObstacles(object.id));
  const ahead = { x: body.x + Math.sin(body.heading) * 0.2, z: body.z + Math.cos(body.heading) * 0.2 };
  runGrey(mesh, seconds, origin.x, origin.z, groundY, { x: body.x, z: body.z }, ahead);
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

function syncDestruction(previous: WorldState | null, next: WorldState) {
  for (const object of next.objects) {
    if (object.props.destroyed !== true || seenDestroyed.has(object.id)) continue;
    seenDestroyed.add(object.id);
    if (previous && previous.worldId === next.worldId) {
      const position=livePosition(object,groundY);
      audio.effect("break", position);
      debrisField.spawn(localDebris({...object,position}), origin.x, origin.z, performance.now());
    }
  }
  for (const id of [...seenDestroyed]) {
    const object = next.objects.find((item) => item.id === id);
    if (object && object.props.destroyed !== true) seenDestroyed.delete(id);
  }
}

function localDebris(object: WorldObject): DebrisBody[] {
  const material = (typeof object.props.material === "string" ? object.props.material : "wood") as DebrisBody["material"];
  return Array.from({ length: 8 }, (_, i) => ({
    id: `${object.id}-local-${i}`,
    sourceId: object.id,
    material,
    position: { x: object.position.x, y: object.position.y + 0.6, z: object.position.z },
    velocity: { x: (i - 3.5) * 0.8, y: 3 + (i % 3), z: ((i % 3) - 1) * 1.2 },
    angular: { x: 2 + i, y: 1.4, z: -1.2 },
    size: 0.42,
  }));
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

async function applyInteract(objectId: string, kind: ForceKind, force: number, direction?: {x:number;y:number;z:number}, impact?: THREE.Vector3) {
  const worldId=state?.worldId;
  if (kind==="torch" && burns.get(objectId)?.until) return;
  if (role === "visitor") {
    if (!state) return;
    const hit = localPhysics.hit(state, objectId, {kind, force, direction, point:impact},groundY);
    if (hit && !hit.destroyed) debrisField.spawn(hit.debris, origin.x, origin.z, performance.now());
    if (!hit && impact && objectId.startsWith("veg:")) audio.effect("break", impact);
    renderLocalChanges();
    return;
  }
  const source = /^veg:[a-z]+:(-?[\d.]+),(-?[\d.]+)$/.exec(objectId);
  const x = Number(source?.[1]), z = Number(source?.[2]);
  const point = kind!=="torch" && source && !state?.objects.some(o=>o.id===objectId) ? {x,y:groundY(x,z),z} : impact;
  const result = await api("/api/physics/force", {
    worldId, point,
    objectId,
    force,
    kind,
    direction: direction ?? { x: -Math.sin(player.yaw), y: 0.25, z: -Math.cos(player.yaw) },
  });
  if (worldId!==state?.worldId) return;
  if (Array.isArray(result.debris)) debrisField.spawn(result.debris as DebrisBody[], origin.x, origin.z, performance.now());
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
        seenDestroyed.clear();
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
    const d = Math.hypot(object.position.x - player.x, object.position.z - player.z);
    if (d < 4.5 && (!best || d < best.d)) best = { id: object.id, d };
  }
  return best?.id ?? null;
}

async function handlePhysicsClick(clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...objectGroup.children, ...christmasGroup.children, ...vegGroup.children, ...debrisField.group.children], true);
  const hit = hits[0];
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
  await applyInteract(id, kind, force);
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
  origin = { x: Math.round(player.x / CHUNK_SIZE) * CHUNK_SIZE, z: Math.round(player.z / CHUNK_SIZE) * CHUNK_SIZE };
  ocean.position.set(-origin.x, state?.biomeRules.waterLevel ?? 1.6, -origin.z);
  ocean.updateMatrix();
  refreshChunks(true);
  rebuildObjects();
  rebuildWater();
}

function meshHeightAt(x: number, z: number) {
  if (!state) return 0;
  const sampled = sampleHeight(x, z, state.biomeRules, deltas);
  const { chunkX, chunkZ } = worldToChunk(x, z);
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
  const heightAt = (ix: number, iz: number) => position.getY(iz * verts + ix);
  const a = heightAt(x0, z0) * (1 - tx) + heightAt(x0 + 1, z0) * tx;
  const b = heightAt(x0, z0 + 1) * (1 - tx) + heightAt(x0 + 1, z0 + 1) * tx;
  const meshY = a * (1 - tz) + b * tz;
  return Number.isFinite(meshY) ? Math.max(sampled, meshY) : sampled;
}

function groundY(x: number, z: number, _currentY = player.y) {
  if (!state) return 0;
  return Math.max(meshHeightAt(x, z), state.biomeRules.waterLevel);
}

function standOnGround() {
  player.y = groundY(player.x, player.z, player.y);
}

function resetMapView() {
  mapPan = { x: 0, z: 0 };
  mapScale = 0.65;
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
    const cy = player.y + eye + rig.elevation * 2.4;
    camera.position.set(cx, cy, cz);
    camera.lookAt(player.x - origin.x, player.y + 1.35, player.z - origin.z);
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
  const image = ctx.createImageData(w, h);
  const span = 280 / mapScale;
  const waterLevel = state.biomeRules.waterLevel;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const wx = mapPan.x + ((px / w) - 0.5) * span;
      const wz = mapPan.z + ((py / h) - 0.5) * span;
      const info = biomeAt(wx, wz, state.biomeRules, deltas);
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
        const t = THREE.MathUtils.clamp((info.height + 4) / 60, 0, 1);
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
  ctx.putImageData(image, 0, 0);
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

function teleportTo(x: number, z: number) {
  player.x = x;
  player.z = z;
  standOnGround();
  mapPan = { x, z };
  maybeShiftOrigin();
  refreshChunks();
}

function pick(event: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const signs = tool === "select" ? arcade.children.filter(c=>c.userData.objectId) : [];
  const hits = raycaster.intersectObjects([...objectGroup.children, ...christmasGroup.children, ...vegGroup.children, ...signs, ...terrainGroup.children], true);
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

let carveAim = { y: 0, dx: 0, dy: -0.2, dz: 1, fill: false };
let strokeLive = false;
const pendingStroke: Array<{ x: number; y: number; z: number; amount: number; mode: string; dx: number; dy: number; dz: number }> = [];

function patchSculpt(x: number, z: number) {
  if (!state) return;
  const brush = { x, z, radius: 8 };
  for (const mesh of chunks.values()) {
    const cx = Number(mesh.userData.chunkX) * CHUNK_SIZE;
    const cz = Number(mesh.userData.chunkZ) * CHUNK_SIZE;
    if (x + brush.radius < cx || x - brush.radius > cx + CHUNK_SIZE || z + brush.radius < cz || z - brush.radius > cz + CHUNK_SIZE) continue;
    if (!patchChunkMesh(mesh, state.biomeRules, deltas, origin.x, origin.z, brush)) {
      refreshChunks(true);
      break;
    }
  }
  for (const object of state.objects) {
    if (Math.hypot(object.position.x - x, object.position.z - z) > 8) continue;
    const mesh = objectGroup.children.find((child) => child.userData.objectId === object.id);
    if (!mesh) continue;
    object.position.y = groundY(object.position.x, object.position.z);
    mesh.position.y = object.position.y;
  }
}

async function flushSculpt() {
  strokeLive = false;
  const samples = pendingStroke.splice(0);
  if (role === "visitor" || !samples.length) return;
  for (const sample of samples) {
    if (sample.mode === "carve" || sample.mode === "fill") {
      await api("/api/terrain/sculpt", { x: sample.x, y: sample.y, z: sample.z, dx: sample.dx, dy: sample.dy, dz: sample.dz, amount: sample.amount, mode: sample.mode });
    } else {
      await api("/api/terrain/sculpt", { x: sample.x, z: sample.z, radius: 6, amount: sample.amount, mode: sample.mode });
    }
  }
  await refreshWorld();
}

function applyLocalTool(x: number, z: number, modeName: string, amount = 1.3) {
  if (!state) return;
  if (modeName === "carve" || modeName === "fill") {
    localBuild.carve(state, { x, y: carveAim.y || groundY(x, z), z }, { x: carveAim.dx, y: carveAim.dy, z: carveAim.dz }, amount, modeName === "fill" || carveAim.fill);
  } else if (modeName === "place") {
    const templateId = ($("template-select") as HTMLSelectElement).value;
    const px = snapGrid ? Math.round(x) : x;
    const pz = snapGrid ? Math.round(z) : z;
    localBuild.place(localObject(templateId, templateId, { x: px, y: groundY(px, pz), z: pz }));
  } else if (modeName === "raise" || modeName === "lower" || modeName === "smooth") {
    localBuild.sculpt(state, x, z, modeName, state.biomeRules, amount);
  } else if (modeName === "paint") {
    localBuild.paint(state, x, z, ($("paint-select") as HTMLSelectElement).value as PaintKind);
  } else if (modeName === "water") {
    localBuild.addWater({ id: `local-water-${Date.now()}`, x, z, flow: 1 });
  }
  const merged = localBuild.merge(state);
  state = merged;
  deltas = new Map(merged.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), chunk]));
  if (strokeLive && (modeName === "raise" || modeName === "lower" || modeName === "carve" || modeName === "fill")) patchSculpt(x, z);
  else {
    refreshChunks(true);
  }
  if (modeName === "place") hotSyncObjects(merged);
  if (modeName === "water") {
    waterPaths = computeAllFlows(merged.waterSources, merged.biomeRules, deltas);
    rebuildWater();
  }
}

async function persistTool(x: number, z: number, modeName: string, amount = 1.3) {
  if (modeName === "place") {
    const templateId = ($("template-select") as HTMLSelectElement).value;
    const px = snapGrid ? Math.round(x) : x;
    const pz = snapGrid ? Math.round(z) : z;
    await api("/api/objects", { templateId, position: { x: px, y: groundY(px, pz), z: pz } });
  } else if (modeName === "raise" || modeName === "lower" || modeName === "smooth") {
    await api("/api/terrain/sculpt", { x, z, radius: 6, amount, mode: modeName });
  } else if (modeName === "carve" || modeName === "fill") {
    await api("/api/terrain/sculpt", { x, y: carveAim.y, z, dx: carveAim.dx, dy: carveAim.dy, dz: carveAim.dz, amount, mode: modeName });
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
  if (tool === "place" || tool === "raise" || tool === "lower" || tool === "paint" || tool === "water") {
    applyLocalTool(point.x, point.z, tool);
    noteLocalEdit();
    if (role !== "visitor") await persistTool(point.x, point.z, tool);
    setStatus(tool === "place" ? "Placed" : tool === "water" ? "Water source added" : `${tool} applied`);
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
  if (object.templateId === "door") {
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
  if (play.active) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  socket = new WebSocket(`${proto}://${location.host}/ws?role=${role}&name=${encodeURIComponent(role)}`);
  socket.onopen = () => {
    socketRetryMs = 1000;
    setStatus("Live sync");
    sendPose(true);
  };
  socket.onclose = () => {
    if (play.active) return;
    setStatus("Polling");
    window.clearTimeout(socketRetryTimer);
    socketRetryTimer = window.setTimeout(connectSocket, socketRetryMs);
    socketRetryMs = Math.min(8000, socketRetryMs * 2);
  };
  socket.onerror = () => {
    setStatus("Polling");
  };
  socket.onmessage = (event) => {
    if (play.active) return;
    const message = JSON.parse(event.data);
    if (!switching && message.state && (!state || message.state.revision>=state.revision)) {
      applyState(message.state, message.waterPaths);
    }
    if (message.type === "teleport" && message.position) teleportTo(message.position.x, message.position.z);
    if (message.vrControllerConfig) applyVrControllerConfig(message.vrControllerConfig);
    if (message.type === "vr-controller-config" && message.config) applyVrControllerConfig(message.config);
    if (message.type === "presence") $("status-presence").textContent = `${message.presence.length} here`;
    if (message.type === "capture") {
      renderer.render(scene, camera);
      socket?.send(JSON.stringify({ type: "capture-result", requestId: message.requestId, imageDataUrl: canvas.toDataURL("image/jpeg", 0.7) }));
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
      socket?.close();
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
      sky,sun,hemi,terrain:terrainMaterial,water:waterMaterial,trees:plantTrees,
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

function updateHeadlamp() {
  if (!headlampOn) return;
  const position = new THREE.Vector3();
  const direction = new THREE.Vector3();
  if (renderer.xr.isPresenting) {
    const head = renderer.xr.getCamera();
    position.copy(head.position).applyQuaternion(xrRig.quaternion).add(xrRig.position);
    direction.set(0, 0, -1).applyQuaternion(head.quaternion).applyQuaternion(xrRig.quaternion).normalize();
  } else {
    camera.getWorldPosition(position);
    camera.getWorldDirection(direction);
  }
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
  if (role !== "visitor" && !id.startsWith("local-snap-")) {
    try {
      world = await api("/api/snapshots/restore", { id });
    } catch {
      world = await readLocalSave(id);
    }
  } else {
    world = await readLocalSave(id);
  }
  localBuild = new LocalBuild();
  localPhysics = new LocalPhysics(role === "visitor");
  applyState(world, world.waterPaths, false, true);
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
  applyState(world, world.waterPaths);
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
  const pollWorld = async () => {
    if (switching || play.active) return;
    const epoch=travelEpoch;
    try {
      let revision: { revision?: number; updatedAt?: string; activeWorldId?: string; peers?: unknown[]; vrControllerConfig?: unknown } | null = null;
      try {
        revision = await api(`/api/world/revision?clientId=${encodeURIComponent(presenceId)}`);
      } catch {
        revision = await api(`/api/revision?clientId=${encodeURIComponent(presenceId)}`);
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
    $("sky-badge").style.top=(topbar.getBoundingClientRect().bottom+6)+"px";
  }).observe(topbar);
  $("random-time").onclick=()=>changeSky("time");
  $("random-weather").onclick=()=>changeSky("weather");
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
  $("btn-mute").onclick = async () => {
    await audio.unlock();
    audio.setMuted(!audio.muted);
    $("btn-mute").textContent = audio.muted ? "Unmute" : "Mute";
  };
  $("open-mall").onclick = () => visit("object-mall").catch(console.error);
  $("open-cafe").onclick = () => visitCafe().catch(error=>setStatus(String(error)));
  $("open-island").onclick = () => visit("starter-island").catch(console.error);
  $("btn-worlds").onclick = () => openWorldManager();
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
  $("map-zoom-out").onclick = () => { mapScale = Math.max(0.25, mapScale / 1.25); drawMap(); };
  $("map-center").onclick = () => resetMapView();
  $("btn-undo").onclick = () => api("/api/undo");
  $("btn-redo").onclick = () => api("/api/redo");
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
    if (consumeDoubleTap(event.clientX, event.clientY)) {
      event.preventDefault();
      return;
    }
    dragging = true;
    lastPointer = { x: event.clientX, y: event.clientY };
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
    if (mode === "building" && selectedId && tool === "select" && event.buttons === 1 && !event.altKey) {
      const object = state?.objects.find((item) => item.id === selectedId);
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
    player.yaw -= dx * 0.005;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.005, -1.2, 1.2);
  });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("wheel", (event) => {
    if (rig.mode === "third") {
      rig.distance = THREE.MathUtils.clamp(rig.distance + event.deltaY * 0.01, 1.5, 12);
    }
  }, { passive: true });
}

function tickMove(dt: number) {
  if (glide) {
    const t = Math.min(1, (performance.now() - glide.start) / 300);
    player.x = glide.fromX + (glide.toX - glide.fromX) * t;
    player.z = glide.fromZ + (glide.toZ - glide.fromZ) * t;
    if (t >= 1) {
      glide = null;
      sendPose(true);
    }
  }
  const speed = (loco === "fly" || mode === "building" ? 10 : 6) * dt;
  let forward = 0;
  let strafe = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) strafe -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) strafe += 1;
  forward += -stick.y;
  strafe += stick.x;
  if (keys.has("KeyQ")) player.yaw += (turnMode === "snap" ? 0 : 1.6) * dt;
  if (keys.has("KeyE")) player.yaw -= (turnMode === "snap" ? 0 : 1.6) * dt;
  if (forward || strafe) {
    player.x += (-Math.sin(player.yaw) * forward + Math.cos(player.yaw) * strafe) * speed;
    player.z += (-Math.cos(player.yaw) * forward - Math.sin(player.yaw) * strafe) * speed;
  }
  avatar.userData.moving = Boolean(forward || strafe || glide);
  avatar.userData.speed = Math.hypot(forward, strafe) * (speed / Math.max(dt, 0.001));
  if (!renderer.xr.isPresenting && (loco !== "fly" || mode === "playing")) standOnGround();
  else if (keys.has("Space")) player.y += speed;
  else if (keys.has("ShiftLeft")) player.y -= speed;
  maybeShiftOrigin();
  if (!renderer.xr.isPresenting) {
    const pos = `${player.x.toFixed(1)}, ${player.y.toFixed(1)}, ${player.z.toFixed(1)}`;
    if ($("status-pos").textContent !== pos) $("status-pos").textContent = pos;
  }
}

addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (event.code === "KeyQ" && turnMode === "snap") player.yaw += Math.PI / 6;
  if (event.code === "KeyE" && turnMode === "snap") player.yaw -= Math.PI / 6;
});
addEventListener("keyup", (event) => keys.delete(event.code));
addEventListener("resize", resizeRenderer);
window.visualViewport?.addEventListener("resize", resizeRenderer);
new ResizeObserver(resizeRenderer).observe(document.documentElement);
resizeRenderer();

const xrSystem = createXrSystem({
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
  terrainGroup,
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
  applyTool: async (point, _held, amount, aim) => {
    if (!state) return;
    const originNow = origin;
    const x = point.x + originNow.x;
    const z = point.z + originNow.z;
    const signed = typeof amount === "number" ? amount : 1.3;
    if (tool === "carve") {
      carveAim = { y: point.y, dx: aim?.dx ?? 0, dy: aim?.dy ?? 0, dz: aim?.dz ?? 1, fill: signed < 0 };
      const modeName = signed < 0 ? "fill" : "carve";
      strokeLive = _held;
      applyLocalTool(x, z, modeName, Math.abs(signed));
      noteLocalEdit();
      if (_held) pendingStroke.push({ x, y: point.y, z, amount: Math.abs(signed), mode: modeName, dx: carveAim.dx, dy: carveAim.dy, dz: carveAim.dz });
      else if (role !== "visitor") await persistTool(x, z, modeName, Math.abs(signed));
      return;
    }
    const modeName = tool === "raise" && signed < 0 ? "lower" : tool;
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
    const instances=new Set<string>();
    for (const child of vegGroup.children) {
      for (const id of child.userData.ids ?? []) {
        const [x,z]=id.split(":")[2].split(",").map(Number);
        if (Math.hypot(x-point.x,z-point.z)<=BLAST_RADIUS) instances.add(id);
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
    const q = state?.objects.find(o => o.id === id)?.rotation;
    return q ? new THREE.Quaternion(q.x,q.y,q.z,q.w) : new THREE.Quaternion();
  },
  takeMallCopy,
  headlampOn: () => headlampOn,
  toggleHeadlamp: () => setHeadlamp(!headlampOn),
  wireframeOn: () => wireframeOn(),
  toggleWireframe: () => setWireframeView(!wireframeOn()),
  commitMove: async (id,position,q) => {
    quietArrivals.add(id);
    const held=state?.objects.find(o=>o.id===id);
    const resume = id === runnerId || held?.templateId==="village-grey";
    const drop = id === runnerId ? resumeHome(groundY(home.x, home.z)) : { x: position.x, y: position.y, z: position.z };
    const rotation = id === runnerId ? { x: 0, y: 0, z: 0, w: 1 } : {x:q.x,y:q.y,z:q.z,w:q.w};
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
    if (resume) {
      const runner = objectGroup.children.find((child) => child.userData.objectId === id);
      if (runner) {
        runner.userData.patrol = true;
        runner.userData.patrolHome = { x: drop.x, y: drop.y, z: drop.z };
        runner.quaternion.identity();
        dropAlienBody(id);
        const seconds=Date.now()/1000;
        driveAlien(runner, { id, templateId: id===runnerId ? "village-grey" : "village-grey", position: drop }, seconds, 0.016);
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
  interactRoots: () => [christmasWorld?.group ?? christmasGroup, vegGroup],
  raycastGround: (ox, oy, oz, dx, dy, dz) => {
    for (let step = 1; step <= 48; step += 1) {
      const dist = step * 0.45;
      const x = ox + dx * dist;
      const y = oy + dy * dist;
      const z = oz + dz * dist;
      const ground = groundY(x + origin.x, z + origin.z);
      if (y <= ground + 0.08) return { x, y: ground, z, distance: dist };
    }
    return null;
  },
  localFloor: () => xrLocalFloor,
  playInteract: async (id) => {
    const object = state?.objects.find((item) => item.id === id);
    if (!object) return;
    if (object.templateId === "door") {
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
    hotSyncObjects(state);
    noteLocalEdit();
    if (role !== "visitor") await api("/api/objects", { templateId: object.templateId, position: { ...object.position, x: object.position.x + 1.5 }, name: `${object.name} copy` });
  },
  deleteSelected: async () => {
    if (!selectedId || !state) return;
    localBuild.remove(selectedId);
    state = localBuild.merge(state);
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
  visitCafe,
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
let lastChunk = "";
let poseTimer = 0;
const knownObjects = new Set<string>();
const quietArrivals = new Set<string>();

const presenceId = sessionStorage.getItem("qxr-client") || crypto.randomUUID();
sessionStorage.setItem("qxr-client", presenceId);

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

let lastPosePost = 0;
let lastWorldStamp = "";
let lastTap = { t: 0, x: 0, y: 0 };
let glide: { fromX: number; fromZ: number; toX: number; toZ: number; start: number } | null = null;
const stick = { x: 0, y: 0 };

function sendPose(force = false) {
  if (play.active) return;
  if (!force && poseTimer < 0.35) return;
  let fx = -Math.sin(player.yaw);
  let fz = -Math.cos(player.yaw);
  if (renderer.xr.isPresenting) {
    const xrCam = renderer.xr.getCamera();
    const forward = headsetWorldForward(xrCam.quaternion, xrRig.quaternion);
    fx = forward.x;
    fz = forward.z;
  }
  const length = Math.hypot(fx, fz) || 1;
  const payload = {
    type: "pose",
    x: player.x,
    y: player.y,
    z: player.z,
    position: { x: player.x, y: player.y, z: player.z },
    yaw: player.yaw,
    fx: fx / length,
    fz: fz / length,
    forward: { x: fx / length, z: fz / length },
    worldId: state?.worldId ?? "",
    mode: renderer.xr.isPresenting ? "vr" : mode,
    clientId: presenceId,
    name: deviceLabel(),
    device: deviceLabel(),
    accent: accentHex(presenceId),
  };
  if (socket?.readyState === 1) socket.send(JSON.stringify(payload));
  const now = performance.now();
  if (force || now - lastPosePost > 350) {
    lastPosePost = now;
    void fetch("/api/pose", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }).then(async (res) => {
      if (play.active || res.status !== 401) return;
      await fetch("/api/session", { credentials: "include" });
      await fetch("/api/pose", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
    }).catch(() => undefined);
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
  const dt = Math.min(0.05, (time - last) / 1000);
  last = time;
  tickMove(dt);
  xrSystem.update(dt);
  checkDoor(time);
  updateCamera();
  sky.position.copy(camera.getWorldPosition(sky.position));
  sun.target.position.set(player.x - origin.x, player.y, player.z - origin.z);
  waterMaterial.uniforms.uTime.value = time * 0.001;
  waterMaterial.uniforms.uWaterLevel.value = state?.biomeRules.waterLevel ?? 1.15;
  waterMaterial.uniforms.uSunDir.value.copy(sun.position).normalize();
  const boat = objectGroup.getObjectByName("rowboat");
  if (boat) {
    boat.matrixAutoUpdate = true;
    boat.position.y = 0.15 + Math.sin(time * 0.002) * 0.06;
  }
  const cam = camera;
  if (renderer.xr.isPresenting) {
    const head = renderer.xr.getCamera();
    const forward = headsetWorldForward(head.quaternion, xrRig.quaternion);
    audio.setListener(player.x, xrRig.position.y + head.position.y, player.z, forward.x, 0, forward.z);
  } else {
    audio.setListener(player.x, player.y + 1.6, player.z, -Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  }

  const clock = time * 0.001;
  atmosphere = stepAtmosphere(atmosphere, dt);
  const winterDistance=christmasWorld ? Math.hypot(player.x-CHRISTMAS_ISLAND.x,player.z-CHRISTMAS_ISLAND.z) : Infinity;
  const cafeDistance=state?.biomeRules.preset==="starter-island"?Math.hypot(player.x-cafe.x,player.z-cafe.z):Infinity;
  tickLane(clock);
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
  const skyNow = skyRig.update(atmosphere, dt, clock, player.x - origin.x, player.y, player.z - origin.z,winterDistance<30 || cafeSnow.visible);
  const lightningChanged = Math.abs(skyNow.lightning - lastLightning) > 0.02 || (skyNow.lightning===0 && lastLightning>0);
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
      if (runner.visible && saved) driveAlien(runner, saved, Date.now()/1000, dt);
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
  debrisField.tick(dt, performance.now(), origin.x, origin.z, state?.biomeRules.waterLevel ?? 1.15, groundY, (x, z, speed) => {
    const target = state?.objects.find((object) => object.props.destroyed !== true && Math.hypot(object.position.x - x, object.position.z - z) < 1.6);
    if (target && speed > 4) void applyInteract(target.id, "crush", Math.min(40, speed * 3));
  });
  if (state) {
    const seconds=Date.now()/1000;
    for (const child of objectGroup.children) {
      const id=String(child.userData.objectId ?? "");
      if (!child.userData.patrol || id===runnerId) continue;
      if (xrSystem.manipulating(id)) { dropAlienBody(id); continue; }
      const homeAt=child.userData.patrolHome as {x:number;y?:number;z:number} | undefined;
      if (!homeAt) continue;
      child.visible=true;
      driveAlien(child, {id, templateId:"village-grey", position:{x:homeAt.x, y:homeAt.y ?? 0, z:homeAt.z}}, seconds, dt);
    }
  }
  if (heldId) {
    const held = objectGroup.children.find((child) => child.userData.objectId === heldId);
    if (held) {
      held.matrixAutoUpdate = true;
      held.position.set(player.x - origin.x - Math.sin(player.yaw) * 1.2, player.y + 1.1, player.z - origin.z - Math.cos(player.yaw) * 1.2);
    }
  }
  for (const child of objectGroup.children) {
    if (child.userData.lane) {
      const distance=Math.hypot(child.position.x+origin.x-player.x,child.position.z+origin.z-player.z);
      child.visible=distance<52;
      if(child.visible)laneDetail(child,distance);
      if(!child.visible) continue;
    }
    const mallDistance = Math.hypot(child.position.x+origin.x-player.x,child.position.z+origin.z-player.z);
    if (state?.biomeRules.preset==="object-mall") {
      child.visible = mallDistance<36 || xrSystem.manipulating(String(child.userData.objectId ?? ""));
      if (!child.visible) continue;
    }
    if (state?.biomeRules.preset!=="object-mall" || mallDistance<20 || xrSystem.manipulating(String(child.userData.objectId ?? ""))) {
      modelTicks.get(child)?.(dt,clock,player.x-origin.x,player.z-origin.z);
      if (child.userData.composite) animateComposite(child, clock);
      if (child.userData.festive) animateFigure(child, clock, mallDistance);
      if (child.userData.santa) animateSanta(child, clock, mallDistance);
    }
  }
  tickFir(clock);
  animateBurns(clock);
  syncFireAudio(time);
  tickTransporters(performance.now(), scene);
  updateHeadlamp();
  drawPortal(clock);
  renderer.render(scene, cam);
  mapTimer += dt;
  poseTimer += dt;
  if (stick.x || stick.y) sendPose();
  if (!renderer.xr.isPresenting && mapTimer > 0.35 && mode === "building") {
    drawMap();
    mapTimer = 0;
  }
  const chunk = worldToChunk(player.x, player.z);
  const chunkId = `${chunk.chunkX},${chunk.chunkZ},${origin.x},${origin.z}`;
  if (chunkId !== lastChunk) {
    refreshChunks();
    lastChunk = chunkId;
  }
  sendPose();
});

bindUi();
boot().catch((error) => {
  console.error(error);
  setStatus("Failed to load world");
});
