import { fortressSite } from "../shared/fortress.ts";
import { seedMiddleEarth } from "../shared/middleEarthSeed.ts";
import { cafe, cafeLayout, cafeName } from "../shared/cafe.ts";
import { clearApproach, destinations, portalId, portalTarget, type PortalGrip } from "../shared/portal.ts";
import { island } from "../shared/heightmap.ts";
import { createHash } from "node:crypto";
import { catalog, design, layout } from "../shared/catalog.ts";
import { home, livePosition, runnerId } from "../shared/runner.ts";
import { followTerrain } from "../shared/followTerrain.ts";
import { groundCrushability, impactDent } from "../shared/groundCrush.ts";
import {market} from "../shared/market.ts";
import { blastDistance, BLAST_RADIUS } from "../shared/structure.ts";
import {
  CHUNK_SIZE,
  PAINT_INDEX,
  defaultBiomeRules,
  defaultEnvironment,
  defaultScale,
  identityQuat,
  type AssetTemplate,
  type BiomeRules,
  type BuildRequest,
  type CameraRig,
  type EnvironmentState,
  type Landmark,
  type WorldPresetId,
  type PaintKind,
  type SnapshotMeta,
  type TerrainChunkDelta,
  type Tunnel,
  type Vec3,
  type WaterSource,
  type WorldObject,
  type WorldState,
} from "../shared/schema.ts";
import { SCHEMA_VERSION } from "../shared/version.ts";
import { randomBytes } from "node:crypto";
import { createId, nowIso } from "../shared/ids.ts";
import { festivePlacements } from "./festivePlacement.ts";
import { DEFAULT_TEMPLATES, FESTIVE_TEMPLATES, SANTA_TEMPLATE } from "../shared/templates.ts";
import {
  biomeAt,
  canGrowTrees,
  chunkKey,
  paintAt,
  sampleHeight,
  carveRadius, sculptAt,
  worldToChunk,
} from "../shared/terrain.ts";
import { computeAllFlows, downhillFlow } from "../shared/water.ts";
import { validateQuat, validateScale, validateVec3 } from "../shared/validate.ts";
import { validateCompositeParts } from "../shared/composite.ts";
import { applyPhysicalForce, defaultPhysics, nearbyIds, readPhysics, writePhysics, type ForceInput, type ForceResult } from "../shared/physics.ts";
import type { WorldStore } from "./store.ts";

const MAX_OBJECTS = 4000;
const MAX_UNDO = 40;
const MAX_SNAPSHOTS = 30;
const MAX_TERRAIN_CHUNKS = 256;
const WORLD_PRESET = "island-v4";
const MAX_LANDMARKS = 200;
const MAX_WATER = 64;
const MAX_TEMPLATES = 128;
const MAX_BUILD_REQUESTS = 200;
const STARTER_NAMES = new Set([
  "Trail Cabin",
  "Shore Cabin",
  "Cabin Door",
  "Porch Lantern",
  "Porch Switch",
  "Supply Crate",
  "Camp Rock",
  "Shore Rock",
  "Shore Dock",
  "Cove Rowboat",
  "Pine",
  "Oak",
]);
const COORD_LIMIT = 100_000;

export interface ViewpointCapture {
  requestId: string;
  imageDataUrl?: string;
}

type Listener = (event: { type: string; payload: unknown }) => void;

export class WorldEngine {
  revision = 1;
  environment = defaultEnvironment();
  biomeRules = defaultBiomeRules();
  templates = new Map<string, AssetTemplate>();
  objects = new Map<string, WorldObject>();
  landmarks = new Map<string, Landmark>();
  waterSources = new Map<string, WaterSource>();
  terrain = new Map<string, TerrainChunkDelta>();
  tunnels: Tunnel[] = [];
  buildRequests = new Map<string, BuildRequest>();
  prefs = new Map<string, CameraRig>();
  invites = new Map<string, { role: "visitor" | "cobuilder"; expiresAt: number; uses: number; maxUses: number }>();
  roleGrants = new Map<string, "builder" | "visitor" | "cobuilder">();
  ownerSub = "";
  worldId = "";
  worldName = "Starter Island";
  thumbnail = "";
  destroyedVeg = new Set<string>();
  portalAway = new Set<string>();
  private listeners = new Set<Listener>();
  pendingCaptures = new Map<string, (value: ViewpointCapture) => void>();

  constructor(private db: WorldStore) {}

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(type: string, payload: unknown): void {
    for (const listener of this.listeners) listener({ type, payload });
  }

  load(): void {
    const meta = this.db.prepare("select key, value from world_meta").all() as Array<{ key: string; value: string }>;
    const metaMap = new Map(meta.map((row) => [row.key, row.value]));
    this.revision = Number(metaMap.get("revision") ?? "1");
    if (metaMap.get("environment")) this.environment = JSON.parse(metaMap.get("environment")!);
    if (metaMap.get("biomeRules")) this.biomeRules = JSON.parse(metaMap.get("biomeRules")!);
    this.portalAway = new Set(JSON.parse(metaMap.get("portalAway") ?? "[]"));
    this.destroyedVeg = new Set(metaMap.get("destroyedVeg") ? JSON.parse(metaMap.get("destroyedVeg")!) as string[] : []);
    this.tunnels = JSON.parse(metaMap.get("tunnels") ?? "[]") as Tunnel[];

    this.templates.clear();
    for (const row of this.db.prepare("select payload from asset_templates").all() as Array<{ payload: string }>) {
      const template = JSON.parse(row.payload) as AssetTemplate;
      this.templates.set(template.id, template);
    }
    this.objects.clear();
    for (const row of this.db.prepare("select payload from world_objects").all() as Array<{ payload: string }>) {
      const object = JSON.parse(row.payload) as WorldObject;
      writePhysics(object,readPhysics(object));
      this.objects.set(object.id, object);
    }
    this.landmarks.clear();
    for (const row of this.db.prepare("select payload from landmarks").all() as Array<{ payload: string }>) {
      const landmark = JSON.parse(row.payload) as Landmark;
      this.landmarks.set(landmark.id, landmark);
    }
    this.waterSources.clear();
    for (const row of this.db.prepare("select payload from water_sources").all() as Array<{ payload: string }>) {
      const source = JSON.parse(row.payload) as WaterSource;
      this.waterSources.set(source.id, source);
    }
    this.terrain.clear();
    for (const row of this.db.prepare("select payload from terrain_chunks").all() as Array<{ payload: string }>) {
      const chunk = JSON.parse(row.payload) as TerrainChunkDelta;
      this.terrain.set(chunkKey(chunk.chunkX, chunk.chunkZ), chunk);
    }
    this.buildRequests.clear();
    for (const row of this.db.prepare("select payload from build_requests").all() as Array<{ payload: string }>) {
      const request = JSON.parse(row.payload) as BuildRequest;
      this.buildRequests.set(request.id, request);
    }
    this.prefs.clear();
    for (const row of this.db.prepare("select user_key, payload from user_prefs").all() as Array<{ user_key: string; payload: string }>) {
      this.prefs.set(row.user_key, JSON.parse(row.payload) as CameraRig);
    }

    const preset = (this.db.prepare("select value from world_meta where key = ?").get("worldPreset") as { value: string } | undefined)?.value;
    if (this.templates.size === 0) this.seed();
    else if (preset !== WORLD_PRESET) this.migrateToIsland();
    this.ensureCompositeTemplate();
    const addedFigures = this.ensureFestiveFigures();
    const addedActors = this.ensureVillageActors();
    const addedSanta = this.ensureSanta();
    const separated = this.separateShoreCraft();
    if (this.installDesigns() || addedActors || addedFigures || addedSanta || separated) this.persistAll();
    this.loadAccess();
  }

  private rememberRecipe(object: WorldObject) {
    if (object.templateId !== "custom_composite" || this.templates.size >= MAX_TEMPLATES) return;
    try {
      const parts = validateCompositeParts(object.props?.parts);
      const id = "recipe-" + createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 20);
      if (!this.templates.has(id)) this.templates.set(id, { ...design(id,object.name), parts });
    } catch {
      // Legacy incomplete builds are still preserved in the source world.
    }
  }

  private installDesigns() {
    const before = this.templates.size;
    for (const t of catalog) {
      if (!this.templates.has(t.id) && this.templates.size < MAX_TEMPLATES) this.templates.set(t.id, structuredClone(t));
    }
    for (const object of this.objects.values()) this.rememberRecipe(object);
    if(this.biomeRules.preset==="middle-earth"){
      const state=this.getState();
      if(seedMiddleEarth(state)){
        for(const t of state.templates)this.templates.set(t.id,t);
        for(const o of state.objects)this.objects.set(o.id,o);
        for(const m of state.landmarks)this.landmarks.set(m.id,m);
        return true;
      }
    }
    const installed=this.installCafe();
    return installed || before !== this.templates.size;
  }

  private installCafe() {
    if (this.biomeRules.preset!=="starter-island" || this.landmarks.has("holly-lane")) return false;
    const height=(x:number,z:number)=>sampleHeight(x,z,this.biomeRules,this.terrain);
    const missing=cafeLayout().filter(o=>!this.objects.has(o.id) && !this.portalAway.has(o.id));
    if (missing.length+this.objects.size>MAX_OBJECTS || missing.some(o=>!this.templates.has(o.templateId))) return false;
    for (const {id,templateId,x,z,yaw,scale} of missing) {
      const o=this.makeObject(templateId,this.templates.get(templateId)!.name,{x,z,y:height(x,z)});
      o.id=id;
      o.rotation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
      o.scale={x:scale,y:scale,z:scale};
      this.putObject(o);
    }
    this.landmarks.set("holly-lane",{id:"holly-lane",name:cafeName,
      position:{x:cafe.x,y:height(cafe.x,cafe.entryZ),z:cafe.entryZ}});
    return true;
  }

  shareDesigns(states: WorldState[]) {
    this.installDesigns();
    for (const state of states) {
      for (const t of state.templates ?? []) {
        if (t.id.startsWith("shire-") || t.id==="mordor-orc") continue;
        if (this.templates.size >= MAX_TEMPLATES || this.templates.has(t.id)) continue;
        this.templates.set(t.id, structuredClone(t));
      }
      for (const object of state.objects ?? []) this.rememberRecipe(object);
    }
    this.stockMall();
    this.installPortal();
    this.persistAll();
  }

  private installPortal() {
    const destination=portalTarget(this.biomeRules.preset);
    const spawn=this.landmarks.get("spawn")?.position;
    if (!destination || !spawn) return;
    const ground=(x:number,z:number)=>sampleHeight(x,z,this.biomeRules,this.terrain);
    const x=spawn.x+3,z=spawn.z+3;
    const prior=this.landmarks.get(portalId)?.position;
    if (prior && prior.x===x && prior.z===z) return;
    const position={x,y:ground(x,z),z};
    clearApproach([...this.objects.values()],position,ground,this.biomeRules.waterLevel);
    this.landmarks.set(portalId,{id:portalId,name:"Portal to "+destinations[destination],position});
  }

  private stockMall() {
    if (this.biomeRules.preset === "object-mall") {
      for (const {name,start,bays} of layout([...this.templates.values()])) {
        const id = "aisle-"+start;
        if (!this.landmarks.has(id)) this.landmarks.set(id,{id,name,position:{x:0,y:5,z:start-3}});
        for (const {item,x,z,yaw} of bays) {
          const exhibitId = "exhibit-"+item.id;
          if (this.portalAway.has(exhibitId) || this.objects.has(exhibitId) || this.objects.size >= MAX_OBJECTS) continue;
          const exhibit = this.makeObject(item.id,item.name,{x,y:5,z});
          exhibit.id = exhibitId;
          exhibit.rotation = {x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)};
          this.putObject(exhibit);
        }
      }
    }
  }

  private seed(includeFigures = true): void {
    this.templates.clear();
    this.portalAway.clear();
    this.destroyedVeg.clear();
    this.objects.clear();
    this.landmarks.clear();
    this.waterSources.clear();
    this.terrain.clear();
    this.tunnels = [];
    this.buildRequests.clear();
    const preset = this.biomeRules.preset ?? "starter-island";
    this.biomeRules = { ...defaultBiomeRules(), preset, seed: preset === "starter-island" ? 1337 : 2000 + preset.length * 17 };
    this.environment = defaultEnvironment();
    for (const template of DEFAULT_TEMPLATES) this.templates.set(template.id, structuredClone(template));
    if (preset==="middle-earth" && island) {
      Object.assign(this.biomeRules,{waterLevel:island.grid.sea,treeLine:360,snowLine:570});
      for(const mark of island.landmarks)this.landmarks.set(mark.id,structuredClone(mark));
      this.persistAll();
      return;
    }
    if (preset !== "starter-island") {
      const spawnY = sampleHeight(0, 8, this.biomeRules, this.terrain);
      this.landmarks.set("spawn", { id: "spawn", name: "Start", position: { x: 0, y: spawnY, z: 8 } });
      if (preset === "alpine-valley") {
        this.waterSources.set("spring-1", { id: "spring-1", x: 0, z: -40, flow: 1 });
      }
      this.persistAll();
      return;
    }
    const spawn = this.findSpawn();
    const cabinY = sampleHeight(-2, 46, this.biomeRules, this.terrain);
    const dockY = Math.max(sampleHeight(0, 84, this.biomeRules, this.terrain), this.biomeRules.waterLevel + 0.2);
    this.putObject(this.makeObject("cabin", "Shore Cabin", { x: -2, y: cabinY, z: 46 }));
    this.putObject(this.makeObject("door", "Cabin Door", { x: -2, y: cabinY + 1.1, z: 48.4 }));
    this.putObject(this.makeObject("lantern", "Porch Lantern", { x: -3.8, y: cabinY + 1.6, z: 48.5 }));
    this.putObject(this.makeObject("switch", "Porch Switch", { x: -0.4, y: cabinY + 1.2, z: 48.5 }));
    this.putObject(this.makeObject("crate", "Supply Crate", { x: 2.2, y: spawn.y + 0.4, z: 54 }));
    this.putObject(this.makeObject("granite-rock", "Shore Rock", { x: 8, y: sampleHeight(8, 74, this.biomeRules, this.terrain), z: 74 }));
    this.putObject(this.makeObject("dock", "Shore Dock", { x: 0, y: dockY, z: 84 }));
    this.putObject(this.makeObject("rowboat", "Cove Rowboat", { x: 3.4, y: this.biomeRules.waterLevel - 0.18, z: 86 }));
    this.scatterStarterTrees();
    this.landmarks.set("spawn", { id: "spawn", name: "Island Overlook", position: spawn });
    this.landmarks.set("cabin", { id: "cabin", name: "Shore Cabin", position: { x: -2, y: cabinY, z: 46 } });
    this.landmarks.set("dock", { id: "dock", name: "Shore Dock", position: { x: 0, y: dockY, z: 84 } });
    const overlook = this.findElevation(this.biomeRules.treeLine + 6);
    this.landmarks.set("overlook", { id: "overlook", name: "Alpine Peak", position: overlook });
    this.landmarks.set("christmas", { id: "christmas", name: "Christmas Village", position: { x: 6, y: sampleHeight(6, 158, this.biomeRules, this.terrain), z: 158 } });
    this.ensureChristmasDecor();
    if (includeFigures) this.ensureFestiveFigures();
    const spring = { id: "spring-1", x: 18, z: -6, flow: 1.2 };
    this.waterSources.set(spring.id, spring);
    this.persistAll();
    this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
      "worldPreset",
      WORLD_PRESET,
    );
  }

  private findSpawn(): Vec3 {
    let best = { x: -10, y: sampleHeight(-10, 58, this.biomeRules, this.terrain), z: 58 };
    for (let z = 52; z <= 68; z += 2) {
      for (let x = -20; x <= 6; x += 2) {
        const y = sampleHeight(x, z, this.biomeRules, this.terrain);
        if (y > this.biomeRules.waterLevel + 2.5 && y < this.biomeRules.waterLevel + 7) {
          best = { x, y, z };
        }
      }
    }
    return best;
  }

  private scatterStarterTrees(): void {
    let planted = 0;
    for (let z = -48; z <= 48 && planted < 46; z += 7) {
      for (let x = -48; x <= 48 && planted < 46; x += 7) {
        if (Math.hypot(x + 2, z - 46) < 10) continue;
        if (Math.hypot(x + 10, z - 58) < 8) continue;
        if (Math.hypot(x, z) > 70) continue;
        const height = sampleHeight(x, z, this.biomeRules, this.terrain);
        if (!canGrowTrees(height, this.biomeRules)) continue;
        const biome = biomeAt(x, z, this.biomeRules, this.terrain);
        if (biome.biome !== "forest" && biome.biome !== "grass") continue;
        const jitterX = x + ((x * 13 + z * 7) % 5) * 0.3;
        const jitterZ = z + ((x * 3 + z * 11) % 5) * 0.3;
        const y = sampleHeight(jitterX, jitterZ, this.biomeRules, this.terrain);
        if (!canGrowTrees(y, this.biomeRules)) continue;
        const templateId = planted % 3 === 0 ? "oak-tree" : "pine-tree";
        this.putObject(this.makeObject(templateId, templateId === "oak-tree" ? "Oak" : "Pine", { x: jitterX, y, z: jitterZ }));
        planted++;
      }
    }
  }

  private findElevation(target: number): Vec3 {
    let best = { x: 40, y: sampleHeight(40, -40, this.biomeRules, this.terrain), z: -40 };
    let bestDelta = Math.abs(best.y - target);
    for (let z = -120; z <= 120; z += 8) {
      for (let x = -120; x <= 120; x += 8) {
        const y = sampleHeight(x, z, this.biomeRules, this.terrain);
        const delta = Math.abs(y - target);
        if (delta < bestDelta) {
          best = { x, y, z };
          bestDelta = delta;
        }
      }
    }
    return best;
  }

  private makeObject(templateId: string, name: string, position: Vec3): WorldObject {
    const stamp = nowIso();
    return {
      id: createId("obj"),
      templateId,
      name,
      position,
      rotation: identityQuat(),
      scale: defaultScale(),
      props: { starter: true, ...defaultPhysics(templateId, name) },
      createdAt: stamp,
      updatedAt: stamp,
    };
  }

  private putObject(object: WorldObject): void {
    this.objects.set(object.id, object);
  }

  getState(): WorldState {
    return {
      schemaVersion: SCHEMA_VERSION,
      worldPreset: WORLD_PRESET,
      worldId: this.worldId,
      worldName: this.worldName,
      startPreset: this.biomeRules.preset ?? "starter-island",
      thumbnail: this.thumbnail,
      updatedAt: nowIso(),
      revision: this.revision,
      environment: this.environment,
      biomeRules: this.biomeRules,
      templates: [...this.templates.values()],
      objects: [...this.objects.values()],
      landmarks: [...this.landmarks.values()],
      waterSources: [...this.waterSources.values()],
      terrainChunks: [...this.terrain.values()],
      tunnels: this.tunnels,
      buildRequests: [...this.buildRequests.values()],
      destroyedVeg: [...this.destroyedVeg],
      portalAway: [...this.portalAway],
    };
  }

  snapshotPayload(): string {
    return JSON.stringify(this.getState());
  }

  resetToPreset(preset: WorldPresetId): void {
    if(preset==="middle-earth" && !island)throw Error("Middle-earth assets unavailable");
    this.biomeRules = { ...defaultBiomeRules(), preset };
    this.terrain.clear();
    this.tunnels = [];
    this.seed();
    if(this.installDesigns() && preset==="middle-earth")this.persistAll();
  }

  restoreFromState(state: WorldState): void {
    this.restorePayload(JSON.stringify(state));
    this.ensureCompositeTemplate();
    this.revision = Number.isFinite(state.revision) ? state.revision : this.revision;
    this.worldId = state.worldId ?? this.worldId;
    this.worldName = state.worldName ?? this.worldName;
    this.thumbnail = state.thumbnail ?? "";
    if (!this.biomeRules.preset) this.biomeRules.preset = state.startPreset ?? "starter-island";
    const addedFigures = this.ensureFestiveFigures();
    const addedActors = this.ensureVillageActors();
    const addedSanta = this.ensureSanta();
    if (this.installDesigns() || addedActors || addedFigures || addedSanta) this.persistAll();
    if (state.worldPreset) {
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "worldPreset",
        state.worldPreset,
      );
    } else {
      this.db.prepare("delete from world_meta where key = ?").run("worldPreset");
    }
  }

  ensureIslandPreset(): void {
    const preset = (this.db.prepare("select value from world_meta where key = ?").get("worldPreset") as { value: string } | undefined)?.value;
    if (this.biomeRules.preset === "object-mall") return;
    if (preset !== WORLD_PRESET) this.migrateToIsland();
    this.repairStarterIsland();
  }

  repairStarterIsland(): void {
    const preset = this.biomeRules.preset;
    if (preset === "object-mall") return;
    if (this.worldName && this.worldName !== "Starter Island") return;
    if (this.worldName !== "Starter Island" && preset && preset !== "starter-island") return;
    const seed = Number.isFinite(this.biomeRules.seed) ? this.biomeRules.seed : 1337;
    const rulesBroken =
      preset !== "starter-island" ||
      this.biomeRules.waterLevel !== 1.15 ||
      !Number.isFinite(this.biomeRules.seed) ||
      !Number.isFinite(this.biomeRules.treeLine);
    if (rulesBroken) {
      this.biomeRules = { ...defaultBiomeRules(), seed, preset: "starter-island", waterLevel: 1.15 };
    }
    const probes: Array<[number, number]> = [[0, 0], [6, 68], [18, 20], [-16, 24], [0, 48], [28, -8]];
    const dry = probes.filter(([x, z]) => {
      const height = sampleHeight(x, z, this.biomeRules, this.terrain);
      return Number.isFinite(height) && height >= this.biomeRules.waterLevel + 1.2;
    }).length;
    const center = sampleHeight(0, 0, this.biomeRules, this.terrain);
    if (dry < 3 || !Number.isFinite(center) || center < this.biomeRules.waterLevel + 2) {
      this.biomeRules = { ...defaultBiomeRules(), seed: 1337, preset: "starter-island", waterLevel: 1.15 };
      this.terrain.clear();
    this.tunnels = [];
    }
    const spawn = this.landmarks.get("spawn");
    const spawnHeight = spawn ? sampleHeight(spawn.position.x, spawn.position.z, this.biomeRules, this.terrain) : Number.NaN;
    if (!spawn || !Number.isFinite(spawnHeight) || spawnHeight < this.biomeRules.waterLevel + 2.5) {
      const next = this.findSpawn();
      this.landmarks.set("spawn", { id: "spawn", name: "Island Overlook", position: next });
    } else if (spawn) {
      spawn.position.y = spawnHeight;
    }
    if (!this.landmarks.has("christmas")) {
      const y = sampleHeight(6, 158, this.biomeRules, this.terrain);
      this.landmarks.set("christmas", { id: "christmas", name: "Christmas Village", position: { x: 6, y, z: 158 } });
    }
    this.ensureChristmasDecor();
    this.ensureFestiveFigures();
    this.ensureSanta();
    this.installPortal();
    for (const object of this.objects.values()) {
      if (!object.props) object.props = {};
      if (object.props.hp == null) writePhysics(object, readPhysics(object));
    }
    this.separateShoreCraft();
    this.persistAll();
  }

  separateShoreCraft(): boolean {
    let changed = false;
    if (!this.templates.has("rowboat")) {
      const boat = catalog.find((item) => item.id === "rowboat");
      if (boat) this.templates.set("rowboat", structuredClone(boat));
    }
    for (const object of this.objects.values()) {
      if (object.name === "Cove Rowboat" && object.templateId !== "rowboat") {
        object.templateId = "rowboat";
        object.position.y = this.biomeRules.waterLevel - 0.18;
        writePhysics(object, defaultPhysics("rowboat", object.name));
        changed = true;
      }
    }
    const boats = [...this.objects.values()].filter((object) => object.templateId === "rowboat" && object.props.destroyed !== true);
    for (const dock of this.objects.values()) {
      if (dock.templateId !== "dock" || dock.props.destroyed === true) continue;
      const beside = boats.some((boat) => Math.hypot(boat.position.x - dock.position.x, boat.position.z - dock.position.z) < 8);
      if (beside || this.objects.size >= MAX_OBJECTS) continue;
      const boat = this.makeObject("rowboat", "Cove Rowboat", {
        x: dock.position.x + 3.4,
        y: this.biomeRules.waterLevel - 0.18,
        z: dock.position.z + 2,
      });
      this.putObject(boat);
      boats.push(boat);
      changed = true;
    }
    return changed;
  }

  private ensureFestiveFigures(): boolean {
    if (this.biomeRules.preset !== "starter-island") return false;
    // Template registration marks an upgraded save. Respect later user deletions.
    if (FESTIVE_TEMPLATES.every(template => this.templates.has(template.id))) return false;
    const installed = new Set(this.templates.keys());
    let changed = false;
    for (const template of FESTIVE_TEMPLATES) {
      if (this.templates.has(template.id) || this.templates.size >= MAX_TEMPLATES) continue;
      this.templates.set(template.id, structuredClone(template));
      changed = true;
    }
    const height = (x: number, z: number) => sampleHeight(x, z, this.biomeRules, this.terrain);
    for (const { id, template, position, yaw } of festivePlacements(this.objects, height, this.biomeRules.waterLevel)) {
      if (installed.has(template.id)) continue;
      if (this.objects.size >= MAX_OBJECTS || !this.templates.has(template.id)) continue;
      const figure = this.makeObject(template.id, template.name, position);
      figure.id = id;
      figure.rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
      this.putObject(figure);
      changed = true;
    }
    return changed;
  }

  private ensureSanta(): boolean {
    let changed = false;
    if (!this.templates.has(SANTA_TEMPLATE.id) && this.templates.size < MAX_TEMPLATES) {
      this.templates.set(SANTA_TEMPLATE.id, structuredClone(SANTA_TEMPLATE));
      changed = true;
    }
    for (const object of this.objects.values()) {
      if (object.templateId !== "custom_composite" || !/^santa claus$/i.test(object.name.trim())) continue;
      object.templateId = "santa_claus";
      if (object.props) delete object.props.parts;
      object.updatedAt = nowIso();
      changed = true;
    }
    return changed;
  }

  private ensureVillageActors(): boolean {
    if ((this.biomeRules.preset ?? "starter-island") !== "starter-island") return false;
    let changed=false;
    const templateId="village-grey";
    if (!this.templates.has(templateId) && this.templates.size<MAX_TEMPLATES && this.objects.size<MAX_OBJECTS) {
      this.templates.set(templateId,{id:templateId,name:"Grey Alien",version:1,category:"prop",
        lod:[{level:0,maxDistance:80,primitive:"box"}],color:"#989e99",roughness:.54,metalness:0,interactive:false,movable:true});
      if (!this.objects.has(runnerId)) {
        const actor=this.makeObject(templateId,"Christmas Island Grey",{...home,y:sampleHeight(home.x,home.z,this.biomeRules,this.terrain)});
        actor.id=runnerId;
        actor.props.material="organic";
        this.putObject(actor);
      }
      changed=true;
    }
    for (const {id,name,x,z} of market) {
      if (this.portalAway.has(id) || this.objects.has(id) || this.objects.size>=MAX_OBJECTS) continue;
      const y=sampleHeight(x,z,this.biomeRules,this.terrain);
      const stall=this.makeObject("cabin",name+" Stall",{x,y,z});
      stall.id=id;
      stall.props.decor=true;
      this.putObject(stall);
      changed=true;
    }
    return changed;
  }

  private ensureChristmasDecor(): void {
    this.ensureVillageActors();
    if ((this.biomeRules.preset ?? "starter-island") !== "starter-island") return;
    const pieces: Array<{ id: string; name: string; templateId: string; x: number; z: number }> = [
      { id: "xmas-tree", name: "Village Christmas Tree", templateId: "pine-tree", x: 6, z: 158 },
      { id: "xmas-cottage-0", name: "Village Cottage", templateId: "cabin", x: -2, z: 152 },
      { id: "xmas-cottage-1", name: "Village Cottage", templateId: "cabin", x: 14, z: 153 },
      { id: "xmas-cottage-2", name: "Village Cottage", templateId: "cabin", x: -3, z: 164 },
      { id: "xmas-cottage-3", name: "Village Cottage", templateId: "cabin", x: 14.5, z: 164.5 },
      { id: "xmas-cottage-4", name: "Village Cottage", templateId: "cabin", x: 6.5, z: 148 },
      { id: "xmas-fire-0", name: "Village Fire Pit", templateId: "granite-rock", x: 2.8, z: 160.4 },
      { id: "xmas-fire-1", name: "Village Fire Pit", templateId: "granite-rock", x: 9.4, z: 160.2 },
      { id: "xmas-fire-2", name: "Village Fire Pit", templateId: "granite-rock", x: 6.2, z: 162.6 },
      { id: "xmas-fire-3", name: "Village Fire Pit", templateId: "granite-rock", x: 1.5, z: 155.8 },
    ];
    for (let i=0; i<10; i++) {
      const angle = i * Math.PI / 5;
      const x = 6 + 16*Math.cos(angle), z = 158 + 16*Math.sin(angle);
      if (sampleHeight(x,z,this.biomeRules,this.terrain) >= this.biomeRules.waterLevel + 1.6)
        pieces.push({ id: "xmas-lamp-"+i, name: "Village Lamp", templateId: "lantern", x, z });
    }
    for (const piece of pieces) {
      if (this.portalAway.has(piece.id) || this.objects.has(piece.id)) continue;
      const y = sampleHeight(piece.x, piece.z, this.biomeRules, this.terrain);
      const object = this.makeObject(piece.templateId, piece.name, { x: piece.x, y, z: piece.z });
      object.id = piece.id;
      object.props = { ...object.props, decor: true, starter: true };
      this.objects.set(object.id, object);
    }
  }

  private migrateToIsland(): void {
    if(this.biomeRules.preset==="middle-earth")return;
    const custom = [...this.objects.values()].filter((object) => object.props?.starter !== true && !STARTER_NAMES.has(object.name));
    this.biomeRules = defaultBiomeRules();
    this.seed(false);
    for (const object of custom) {
      this.objects.set(object.id, object);
    }
    this.persistAll();
  }

  private restoreHistory(payload: string) {
    const previous = this.templates;
    this.restorePayload(payload);
    this.installPortal();
    this.installDesigns();
    for (const [id,t] of previous) {
      if (!this.templates.has(id) && t.parts && this.templates.size < MAX_TEMPLATES) this.templates.set(id,t);
    }
    this.persistAll();
  }

  private restorePayload(payload: string): void {
    const state = JSON.parse(payload) as WorldState;
    seedMiddleEarth(state);
    this.portalAway = new Set(state.portalAway ?? []);
    this.destroyedVeg = new Set(state.destroyedVeg ?? []);
    this.environment = state.environment ?? defaultEnvironment();
    this.biomeRules = state.biomeRules ?? defaultBiomeRules();
    this.templates = new Map((state.templates ?? []).map((item) => [item.id, item]));
    this.objects = new Map((state.objects ?? []).map((item) => [item.id, item]));
    for(const o of this.objects.values()) writePhysics(o,readPhysics(o));
    this.landmarks = new Map((state.landmarks ?? []).map((item) => [item.id, item]));
    this.waterSources = new Map((state.waterSources ?? []).map((item) => [item.id, item]));
    this.terrain = new Map((state.terrainChunks ?? []).map((item) => [chunkKey(item.chunkX, item.chunkZ), item]));
    this.tunnels = state.tunnels ?? [];
    this.buildRequests = new Map((state.buildRequests ?? []).map((item) => [item.id, item]));
    this.persistAll();
  }

  announce(): void {
    this.bump();
  }

  private bump(): void {
    this.revision += 1;
    this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
      "revision",
      String(this.revision),
    );
    this.emit("world", { revision: this.revision });
  }

  private persistAll(): void {
    const tx = this.db.transaction(() => {
      this.db.prepare("delete from asset_templates").run();
      this.db.prepare("delete from world_objects").run();
      this.db.prepare("delete from landmarks").run();
      this.db.prepare("delete from water_sources").run();
      this.db.prepare("delete from terrain_chunks").run();
      this.db.prepare("delete from build_requests").run();
      const stamp = nowIso();
      const insertTemplate = this.db.prepare("insert into asset_templates(id, payload, updated_at) values (?, ?, ?)");
      for (const template of this.templates.values()) insertTemplate.run(template.id, JSON.stringify(template), stamp);
      const insertObject = this.db.prepare("insert into world_objects(id, payload, updated_at) values (?, ?, ?)");
      for (const object of this.objects.values()) insertObject.run(object.id, JSON.stringify(object), stamp);
      const insertLandmark = this.db.prepare("insert into landmarks(id, payload) values (?, ?)");
      for (const landmark of this.landmarks.values()) insertLandmark.run(landmark.id, JSON.stringify(landmark));
      const insertWater = this.db.prepare("insert into water_sources(id, payload) values (?, ?)");
      for (const source of this.waterSources.values()) insertWater.run(source.id, JSON.stringify(source));
      const insertChunk = this.db.prepare("insert into terrain_chunks(chunk_x, chunk_z, payload) values (?, ?, ?)");
      for (const chunk of this.terrain.values()) insertChunk.run(chunk.chunkX, chunk.chunkZ, JSON.stringify(chunk));
      const insertRequest = this.db.prepare("insert into build_requests(id, payload) values (?, ?)");
      for (const request of this.buildRequests.values()) insertRequest.run(request.id, JSON.stringify(request));
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "environment",
        JSON.stringify(this.environment),
      );
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "biomeRules",
        JSON.stringify(this.biomeRules),
      );
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "schemaVersion",
        String(SCHEMA_VERSION),
      );
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "revision",
        String(this.revision),
      );
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "portalAway", JSON.stringify([...this.portalAway]),
      );
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "destroyedVeg",
        JSON.stringify([...this.destroyedVeg]),
      );
      this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
        "tunnels",
        JSON.stringify(this.tunnels),
      );
    });
    tx();
  }

  private recordUndo(): void {
    this.db.prepare("insert into undo_log(payload, created_at) values (?, ?)").run(this.snapshotPayload(), nowIso());
    this.db.prepare("delete from redo_log").run();
    const count = (this.db.prepare("select count(*) as n from undo_log").get() as { n: number }).n;
    if (count > MAX_UNDO) {
      this.db.prepare("delete from undo_log where id in (select id from undo_log order by id asc limit ?)").run(count - MAX_UNDO);
    }
  }

  mutate<T>(fn: () => T): T {
    this.recordUndo();
    const count = this.templates.size;
    const result = fn();
    if (count !== this.templates.size) this.stockMall();
    this.persistAll();
    this.bump();
    return result;
  }

  cloneMallExhibit(id: string): WorldObject {
    if (this.biomeRules.preset !== "object-mall") throw new Error("Not in the Object Mall");
    if (!id.startsWith("exhibit-")) throw new Error("Not a mall display");
    const source = this.objects.get(id);
    if (!source || source.props.destroyed) throw new Error("Display unavailable");
    return this.addObject({
      templateId: source.templateId,
      name: source.name,
      position: { ...source.position },
      rotation: { ...source.rotation },
      scale: { ...source.scale },
      props: { ...source.props, destroyed: false },
    });
  }

  addObject(input: Partial<WorldObject> & { templateId: string; position: Vec3 }): WorldObject {
    if (this.objects.size >= MAX_OBJECTS) throw new Error("Object limit reached");
    if (!this.templates.has(input.templateId)) throw new Error(`Unknown template ${input.templateId}`);
    const position = validateVec3(input.position, "position");
    const rotation = input.rotation ? validateQuat(input.rotation) : undefined;
    const scale = input.scale ? validateScale(input.scale) : undefined;
    return this.mutate(() => {
      const object = this.makeObject(input.templateId, input.name ?? this.templates.get(input.templateId)!.name, position);
      if (rotation) object.rotation = rotation;
      if (scale) object.scale = scale;
      object.props = input.templateId === "custom_composite"
        ? { parts: validateCompositeParts(input.props?.parts), pop: true, ...defaultPhysics(input.templateId, object.name) }
        : { ...defaultPhysics(input.templateId, object.name), ...(input.props ?? {}) };
      writePhysics(object,readPhysics(object));
      this.rememberRecipe(object);
      if (input.anchor) object.anchor = input.anchor;
      if (input.id) object.id = input.id;
      this.objects.set(object.id, object);
      return object;
    });
  }

  updateObject(id: string, patch: Partial<WorldObject>): WorldObject {
    const current = this.objects.get(id);
    if (!current) throw new Error(`Object ${id} not found`);
    return this.mutate(() => {
      const next: WorldObject = {
        ...current,
        ...patch,
        id: current.id,
        position: patch.position ? validateVec3(patch.position, "position") : current.position,
        rotation: patch.rotation ? validateQuat(patch.rotation) : current.rotation,
        scale: patch.scale ? validateScale(patch.scale) : current.scale,
        props: patch.props
          ? (current.templateId === "custom_composite" ? { ...current.props, parts: validateCompositeParts(patch.props.parts ?? current.props.parts) } : patch.props)
          : current.props,
        updatedAt: nowIso(),
      };
      if (patch.props?.parts) this.rememberRecipe(next);
      writePhysics(next,readPhysics(next));
      this.objects.set(id, next);
      return next;
    });
  }

  // Stage incoming objects in a private world before touching either save.
  receiveGrip(source:WorldEngine, grip:PortalGrip) {
    const id=grip?.id;
    if (typeof id!=="string" || !id || this.objects.has(id) || this.objects.size>=MAX_OBJECTS) {
      throw new Error("Cannot fit this object in the destination");
    }
    const offset=validateVec3(grip.offset,"grip offset",40);
    const rotation=validateQuat(grip.rotation);
    const spawn=this.landmarks.get("spawn")?.position;
    if (!spawn) throw new Error("Missing destination spawn");
    const x=spawn.x+offset.x,z=spawn.z+offset.z;
    const position=validateVec3({x,z,y:Math.max(spawn.y+offset.y,sampleHeight(x,z,this.biomeRules,this.terrain))},"arrival");
    let object=structuredClone(source.objects.get(id));
    if (!object) {
      const kind=/^veg:(pine|oak|rock|tuft|flower):-?\d+\.\d,-?\d+\.\d$/.exec(id)?.[1];
      if (!kind || source.biomeRules.preset!=="starter-island" || source.destroyedVeg.has(id) || source.portalAway.has(id)) {
        throw new Error("Held object unavailable");
      }
      object=this.makeObject(kind==="oak" || kind==="pine" ? kind+"-tree" : "granite-rock",kind,position);
      object.id=id;
    }
    if (object.props.destroyed || !this.templates.has(object.templateId)) throw new Error("Held object unavailable");
    delete object.anchor;
    object.position=position;
    object.rotation=rotation;
    object.updatedAt=nowIso();
    this.portalAway.delete(id);
    this.putObject(object);
  }

  moveObject(id: string, position: Vec3, rotation?: WorldObject["rotation"]): WorldObject {
    // Promote one procedural instance without changing its neighbours or respawning its source.
    const match = /^veg:(pine|oak|rock|tuft|flower):(-?\d+\.\d,-?\d+\.\d)$/.exec(id);
    if (match && !this.objects.has(id)) {
      if (this.portalAway.has(id) || this.destroyedVeg.has(id) || this.objects.size >= MAX_OBJECTS) throw new Error("Instance unavailable");
      const pos = validateVec3(position, "position");
      const kind = match[1];
      const template = kind === "oak" || kind === "pine" ? kind+"-tree" : "granite-rock";
      return this.mutate(() => {
        const object = this.makeObject(template, kind, pos);
        object.id = id;
        if (rotation) object.rotation = validateQuat(rotation);
        this.putObject(object);
        return object;
      });
    }
    return this.updateObject(id, { position: validateVec3(position, "position"), rotation: rotation ? validateQuat(rotation) : undefined });
  }

  private livePosition(object:WorldObject) {
    return livePosition(object,(x,z)=>sampleHeight(x,z,this.biomeRules,this.terrain));
  }

  applyForce(id: string, input: ForceInput): ForceResult & { objectId: string; chained: string[] } {
    const instance=/^veg:(pine|oak|rock|tuft|flower):(-?\d+\.\d),(-?\d+\.\d)$/.exec(id);
    if (input.kind==="torch" && instance && !this.objects.has(id)) {
      if (this.portalAway.has(id) || this.destroyedVeg.has(id) || this.objects.size>=MAX_OBJECTS) throw new Error("Instance unavailable");
      const x=Number(instance[2]),z=Number(instance[3]),kind=instance[1];
      const template=kind==="oak" || kind==="pine" ? kind+"-tree" : "granite-rock";
      return this.mutate(()=>{
        const object=this.makeObject(template,kind,{x,y:sampleHeight(x,z,this.biomeRules,this.terrain),z});
        object.id=id;
        this.putObject(object);
        return {...applyPhysicalForce(object,input),objectId:id,chained:[]};
      });
    }
    if (id.startsWith("veg:") && !this.objects.has(id) && input.kind!=="burnout" && input.kind!=="torch") {
      return this.mutate(() => {
        const kind=instance?.[1]??"pine";
        const template=kind==="oak" || kind==="pine" ? kind+"-tree" : kind==="rock"?"granite-rock":kind;
        const fake = this.makeObject(template,kind, input.point ?? { x: 0, y: 0, z: 0 });
        fake.id = id;
        fake.props.hp=fake.props.maxHp=1;
        const result = applyPhysicalForce(fake,input);
        if(result.destroyed)this.destroyedVeg.add(id);
        return { ...result, objectId: id, chained: [] };
      });
    }
    const object = this.objects.get(id);
    if (!object) throw new Error(`Object ${id} not found`);
    // Multiple connected builders can observe the same deadline.
    if ((input.kind==="torch" || input.kind==="burnout") && object.props.destroyed) {
      return {body:readPhysics(object),damage:0,destroyed:true,debris:[],impulse:{x:0,y:0,z:0},objectId:id,chained:[]};
    }
    return this.mutate(() => {
      if (object.props.hp == null) writePhysics(object, readPhysics(object));
      const result = applyPhysicalForce(object, input);
      if (id===runnerId && input.kind==="torch" && input.point) {
        const p=this.livePosition(object);
        object.props.torchOffset={x:input.point.x-p.x,y:input.point.y-p.y,z:input.point.z-p.z};
      }
      const chained: string[] = [];
      if (result.destroyed) {
        const radius = object.templateId.includes("tree") || object.name.includes("Tree") ? 6 : 3.2;
        const centre=this.livePosition(object);
        const candidates=[...this.objects.values()].map(o=>o.id===runnerId ? {...o,position:this.livePosition(o)} : o);
        for (const otherId of nearbyIds(candidates, centre, radius, object.id)) {
          const other = this.objects.get(otherId);
          if (!other) continue;
          const point=this.livePosition(other);
          applyPhysicalForce(other, {
            force: Math.max(8, result.body.mass * 0.55),
            point,
            direction: {
              x: point.x - centre.x,
              y: 0.2,
              z: point.z - centre.z,
            },
            kind: "crush",
          });
          chained.push(otherId);
        }
      }
      return { ...result, objectId: id, chained };
    });
  }

  explode(center: Vec3, instances: unknown = [], direct?: string) {
    const point = validateVec3(center,"impact");
    if (!Array.isArray(instances) || instances.length > 512) throw new Error("Invalid vegetation batch");
    return this.mutate(() => {
      const hit: string[] = [];
      for (const o of this.objects.values()) {
        if (o.props.destroyed) continue;
        const position=this.livePosition(o);
        const x=position.x-point.x, y=position.y-point.y, z=position.z-point.z;
        const distance = blastDistance(o,point,Math.hypot(x,y,z));
        // A roaming alien's saved anchor can be on the far side of the island.
        const site=fortressSite(o.templateId,o.id);
        const reach=site ? site.radius*Math.max(o.scale.x,o.scale.y,o.scale.z) : 14;
        if (distance >= BLAST_RADIUS && !(o.id===direct && (distance<reach || o.templateId==="village-grey"))) continue;
        const force = 82*(1-(o.id===direct ? 0 : distance)/BLAST_RADIUS);
        applyPhysicalForce(o,{kind:"blast",force,point,area:true,direction:{x,y,z}});
        hit.push(o.id);
      }
      for (const id of new Set(instances)) {
        if (typeof id!=="string" || this.objects.has(id)) continue;
        const match = /^veg:(pine|oak|rock|tuft|flower):(-?\d+\.\d),(-?\d+\.\d)$/.exec(id);
        if (!match) continue;
        const x=Number(match[2]), z=Number(match[3]);
        if (Math.hypot(x-point.x,z-point.z)>(id===direct ? 14 : BLAST_RADIUS)) continue;
        const y=sampleHeight(x,z,this.biomeRules,this.terrain);
        if (Math.hypot(x-point.x,y-point.y,z-point.z)<BLAST_RADIUS || id===direct) {
          this.destroyedVeg.add(id);
          hit.push(id);
        }
      }
      return {hit};
    });
  }

  restoreDestroyedObjects(): { restored: number } {
    return this.mutate(() => {
      let restored = 0;
      for (const object of this.objects.values()) {
        const body = readPhysics(object);
        if (!body.destroyed && body.hp >= body.maxHp && !body.burning && body.lean === 0) continue;
        delete object.props.torchUntil;
        delete object.props.torchOffset;
        delete object.props.brokenPosts;
        writePhysics(object, { ...defaultPhysics(object.templateId, object.name), destroyed: false, burning: false, lean: 0 });
        object.updatedAt = nowIso();
        restored += 1;
      }
      restored += this.destroyedVeg.size;
      this.destroyedVeg.clear();
      return { restored };
    });
  }

  deleteObject(id: string): { id: string } {
    if (!this.objects.has(id)) throw new Error(`Object ${id} not found`);
    return this.mutate(() => {
      this.objects.delete(id);
      return { id };
    });
  }

  registerOrUpgradeTemplate(template: AssetTemplate): AssetTemplate {
    if (!this.templates.has(String(template.id ?? "")) && this.templates.size >= MAX_TEMPLATES) {
      throw new Error("Template limit reached");
    }
    const id = String(template.id ?? "").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 64);
    const name = String(template.name ?? "Template").replace(/[<>]/g, "").slice(0, 80);
    if (!id) throw new Error("Template id required");
    return this.mutate(() => {
      const existing = this.templates.get(id);
      const next = { ...template, id, name, version: existing ? existing.version + 1 : template.version || 1 };
      if (next.parts) next.parts = validateCompositeParts(next.parts);
      this.templates.set(next.id, next);
      return next;
    });
  }

  setEnvironment(patch: Partial<EnvironmentState>): EnvironmentState {
    return this.mutate(() => {
      this.environment = {
        ...this.environment,
        ...patch,
        atmosphereEpoch: (this.environment.atmosphereEpoch ?? 0) + 1,
      };
      return this.environment;
    });
  }

  setBiomeRules(patch: Partial<BiomeRules>): BiomeRules {
    return this.mutate(() => {
      this.biomeRules = { ...this.biomeRules, ...patch };
      return this.biomeRules;
    });
  }

  carveTerrain(input: { x: number; y?: number; z: number; dx?: number; dy?: number; dz?: number; amount?: number; fill?: boolean; precision?:number }): { chunks: TerrainChunkDelta[]; tunnels: Tunnel[] } {
    const point = validateVec3({ x: input.x, y: input.y ?? 0, z: input.z }, "carve");
    const amount = Math.min(2.4, Math.max(0.08, Number.isFinite(input.amount) ? Number(input.amount) : 1.1));
    return this.mutate(() => {
      this.tunnels = [];
      const prior = new Map([...this.objects.values()].map((object) => [`${object.position.x}:${object.position.z}`, sampleHeight(object.position.x, object.position.z, this.biomeRules, this.terrain)]));
      const chunks = sculptAt(this.terrain, point.x, point.z, carveRadius(input.precision), amount, input.fill ? "raise" : "lower", this.biomeRules);
      followTerrain([...this.objects.values()], (x, z) => prior.get(`${x}:${z}`) ?? sampleHeight(x, z, this.biomeRules, this.terrain), (x, z) => sampleHeight(x, z, this.biomeRules, this.terrain));
      this.compactTerrain();
      return { chunks, tunnels: [] };
    });
  }

  deformGround(x: number, z: number, mass: number, speed: number, footprint: number) {
    const crushability = groundCrushability(x, z, this.biomeRules, this.terrain);
    const dent = impactDent(mass, speed, footprint, crushability);
    if (!dent) return null;
    this.sculptTerrain(x, z, dent.radius, dent.depth, "lower");
    if (dent.rim > 0.01) this.sculptTerrain(x, z, dent.radius + 0.12, dent.rim, "raise");
    return dent;
  }

  sculptTerrain(x: number, z: number, radius: number, amount: number, mode: "raise" | "lower" | "smooth"): TerrainChunkDelta[] {
    const point = validateVec3({ x, y: 0, z }, "sculpt");
    const safeRadius = Math.min(24, Math.max(0.5, Number.isFinite(radius) ? radius : 6));
    const safeAmount = Math.min(8, Math.max(0.05, Number.isFinite(amount) ? amount : 1.4));
    this.assertTerrainBudget(point.x, point.z, safeRadius);
    return this.mutate(() => {
      const prior = new Map([...this.objects.values()].map((object) => [`${object.position.x}:${object.position.z}`, sampleHeight(object.position.x, object.position.z, this.biomeRules, this.terrain)]));
      const chunks = sculptAt(this.terrain, point.x, point.z, safeRadius, safeAmount, mode, this.biomeRules);
      followTerrain([...this.objects.values()], (x, z) => prior.get(`${x}:${z}`) ?? sampleHeight(x, z, this.biomeRules, this.terrain), (x, z) => sampleHeight(x, z, this.biomeRules, this.terrain));
      this.compactTerrain();
      return chunks;
    });
  }

  paintTerrain(x: number, z: number, radius: number, paint: PaintKind): TerrainChunkDelta[] {
    const point = validateVec3({ x, y: 0, z }, "paint");
    const safeRadius = Math.min(24, Math.max(0.5, Number.isFinite(radius) ? radius : 5));
    if (!(paint in PAINT_INDEX)) throw new Error("Unknown paint");
    this.assertTerrainBudget(point.x, point.z, safeRadius);
    return this.mutate(() => {
      const chunks = paintAt(this.terrain, point.x, point.z, safeRadius, PAINT_INDEX[paint]);
      this.compactTerrain();
      return chunks;
    });
  }

  private assertTerrainBudget(x: number, z: number, radius: number): void {
    const minCX = Math.floor((x - radius) / CHUNK_SIZE);
    const maxCX = Math.floor((x + radius) / CHUNK_SIZE);
    const minCZ = Math.floor((z - radius) / CHUNK_SIZE);
    const maxCZ = Math.floor((z + radius) / CHUNK_SIZE);
    let added = 0;
    for (let cz = minCZ; cz <= maxCZ; cz++) {
      for (let cx = minCX; cx <= maxCX; cx++) {
        if (!this.terrain.has(chunkKey(cx, cz))) added++;
      }
    }
    if (this.terrain.size + added > MAX_TERRAIN_CHUNKS) {
      throw new Error("Terrain edit limit reached");
    }
  }

  private compactTerrain(): void {
    for (const [key, chunk] of this.terrain) {
      const heightsEmpty = !chunk.heights || chunk.heights.every((value) => Math.abs(value) < 1e-4);
      const paintEmpty = !chunk.paint || chunk.paint.every((value) => value === 0);
      if (heightsEmpty && paintEmpty) this.terrain.delete(key);
    }
    if (this.terrain.size > MAX_TERRAIN_CHUNKS) {
      throw new Error("Terrain edit limit reached");
    }
  }

  addWaterSource(x: number, z: number, flow = 1): { source: WaterSource; path: ReturnType<typeof downhillFlow> } {
    if (this.waterSources.size >= MAX_WATER) throw new Error("Water source limit reached");
    return this.mutate(() => {
      const source = { id: createId("water"), x, z, flow };
      this.waterSources.set(source.id, source);
      return { source, path: downhillFlow(source, this.biomeRules, this.terrain) };
    });
  }

  addLandmark(name: string, position: Vec3): Landmark {
    if (this.landmarks.size >= MAX_LANDMARKS) throw new Error("Landmark limit reached");
    const clean = String(name ?? "Landmark").replace(/[<>]/g, "").trim().slice(0, 80) || "Landmark";
    const safePosition = validateVec3(position, "position");
    return this.mutate(() => {
      const landmark = { id: createId("mark"), name: clean, position: safePosition };
      this.landmarks.set(landmark.id, landmark);
      return landmark;
    });
  }

  addBuildRequest(text: string, position: Vec3): BuildRequest {
    if (this.buildRequests.size >= MAX_BUILD_REQUESTS) throw new Error("Build request limit reached");
    const clean = String(text ?? "").replace(/[<>]/g, "").trim().slice(0, 500);
    if (!clean) throw new Error("Build request text required");
    if (!position || ![position.x, position.y, position.z].every(Number.isFinite)) {
      throw new Error("Build request needs a finite position");
    }
    return this.mutate(() => {
      const request: BuildRequest = {
        id: createId("build"),
        text: clean,
        position,
        status: "pending",
        createdAt: nowIso(),
      };
      this.buildRequests.set(request.id, request);
      return request;
    });
  }

  resolveBuildRequest(id: string, resolution: string, status: "resolved" | "rejected" = "resolved"): BuildRequest {
    const current = this.buildRequests.get(id);
    if (!current) throw new Error(`Build request ${id} not found`);
    return this.mutate(() => {
      const next = { ...current, status, resolution };
      this.buildRequests.set(id, next);
      return next;
    });
  }

  createSnapshot(name: string, replace = false): SnapshotMeta {
    if (replace) this.db.prepare("delete from snapshots where name = ?").run(name);
    const count = (this.db.prepare("select count(*) as n from snapshots").get() as { n: number }).n;
    if (count >= MAX_SNAPSHOTS) throw new Error("Snapshot limit reached");
    const meta = { id: createId("snap"), name, createdAt: nowIso() };
    this.db.prepare("insert into snapshots(id, name, payload, created_at) values (?, ?, ?, ?)").run(
      meta.id,
      meta.name,
      this.snapshotPayload(),
      meta.createdAt,
    );
    return meta;
  }

  listSnapshots(): SnapshotMeta[] {
    return this.db.prepare("select id, name, created_at as createdAt from snapshots order by created_at desc").all() as SnapshotMeta[];
  }

  restoreSnapshot(id: string): WorldState {
    const row = this.db.prepare("select payload from snapshots where id = ?").get(id) as { payload: string } | undefined;
    if (!row) throw new Error(`Snapshot ${id} not found`);
    this.recordUndo();
    this.restoreHistory(row.payload);
    this.bump();
    return this.getState();
  }

  undo(): WorldState {
    const row = this.db.prepare("select id, payload from undo_log order by id desc limit 1").get() as
      | { id: number; payload: string }
      | undefined;
    if (!row) throw new Error("Nothing to undo");
    this.db.prepare("insert into redo_log(payload, created_at) values (?, ?)").run(this.snapshotPayload(), nowIso());
    this.db.prepare("delete from undo_log where id = ?").run(row.id);
    this.restoreHistory(row.payload);
    this.bump();
    return this.getState();
  }

  redo(): WorldState {
    const row = this.db.prepare("select id, payload from redo_log order by id desc limit 1").get() as
      | { id: number; payload: string }
      | undefined;
    if (!row) throw new Error("Nothing to redo");
    this.db.prepare("insert into undo_log(payload, created_at) values (?, ?)").run(this.snapshotPayload(), nowIso());
    this.db.prepare("delete from redo_log where id = ?").run(row.id);
    this.restoreHistory(row.payload);
    this.bump();
    return this.getState();
  }

  loadAccess(): void {
    const owner = this.db.prepare("select value from world_meta where key = ?").get("ownerSub") as { value: string } | undefined;
    this.ownerSub = owner?.value ?? "";
    const grants = this.db.prepare("select value from world_meta where key = ?").get("roleGrants") as { value: string } | undefined;
    if (grants?.value) {
      for (const [sub, role] of JSON.parse(grants.value) as Array<[string, "builder" | "visitor" | "cobuilder"]>) {
        this.roleGrants.set(sub, role);
      }
    }
  }

  saveAccess(): void {
    this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run("ownerSub", this.ownerSub);
    this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
      "roleGrants",
      JSON.stringify([...this.roleGrants.entries()]),
    );
  }

  resolveRole(sub: string, invited: "visitor" | "cobuilder" | null, verified = false, ownerMatch = false): "builder" | "visitor" | "cobuilder" {
    if (ownerMatch && sub && sub !== "local") {
      this.ownerSub = sub;
      this.saveAccess();
    }
    if (invited === "visitor") {
      if (sub !== this.ownerSub) this.roleGrants.set(sub, "visitor");
      this.saveAccess();
      return "visitor";
    }
    if (invited === "cobuilder") {
      this.roleGrants.set(sub, "cobuilder");
      this.saveAccess();
      return "cobuilder";
    }
    if (sub && sub === this.ownerSub) return "builder";
    const granted = this.roleGrants.get(sub);
    if (granted) return granted;
    if (sub === "local") return "builder";
    this.roleGrants.set(sub, "visitor");
    this.saveAccess();
    return "visitor";
  }

  createInvite(role: "visitor" | "cobuilder"): { token: string; role: "visitor" | "cobuilder"; expiresAt: number; maxUses: number } {
    const token = `invite_${randomBytes(16).toString("hex")}`;
    const record = { role, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000, uses: 0, maxUses: 25 };
    this.invites.set(token, record);
    this.saveInvites();
    return { token, role, expiresAt: record.expiresAt, maxUses: record.maxUses };
  }

  private saveInvites(): void {
    this.db.prepare("insert into world_meta(key, value) values(?, ?) on conflict(key) do update set value = excluded.value").run(
      "invites",
      JSON.stringify([...this.invites.entries()]),
    );
  }

  private ensureCompositeTemplate(): void {
    if (this.templates.has("custom_composite")) return;
    const template = DEFAULT_TEMPLATES.find((item) => item.id === "custom_composite");
    if (!template) return;
    this.templates.set(template.id, structuredClone(template));
    this.db.prepare("insert into asset_templates(id, payload, updated_at) values(?, ?, ?) on conflict(id) do update set payload = excluded.payload, updated_at = excluded.updated_at").run(
      template.id,
      JSON.stringify(template),
      nowIso(),
    );
  }

  listInvites(): Array<{ token: string; role: "visitor" | "cobuilder"; expiresAt: number; uses: number; maxUses: number }> {
    this.loadInvites();
    return [...this.invites.entries()].map(([token, record]) => ({ token, ...record }));
  }

  listGrants(): Array<{ sub: string; role: "builder" | "visitor" | "cobuilder" }> {
    return [...this.roleGrants.entries()].map(([sub, role]) => ({ sub, role }));
  }

  revokeGrant(sub: string): boolean {
    if (!sub || sub === this.ownerSub) return false;
    const existed = this.roleGrants.delete(sub);
    if (existed) this.saveAccess();
    return existed;
  }

  revokeInvite(token: string): boolean {
    this.loadInvites();
    const existed = this.invites.delete(token);
    if (existed) this.saveInvites();
    return existed;
  }

  private loadInvites(): void {
    if (this.invites.size > 0) return;
    const row = this.db.prepare("select value from world_meta where key = ?").get("invites") as { value: string } | undefined;
    if (!row?.value) return;
    for (const entry of JSON.parse(row.value) as Array<[string, "visitor" | "cobuilder" | { role: "visitor" | "cobuilder"; expiresAt: number; uses: number; maxUses: number }]>) {
      const [key, value] = entry;
      if (typeof value === "string") this.invites.set(key, { role: value, expiresAt: Date.now() + 60_000, uses: 0, maxUses: 1 });
      else this.invites.set(key, value);
    }
  }

  peekInvite(token: string): "visitor" | "cobuilder" | null {
    this.loadInvites();
    const record = this.invites.get(token);
    if (!record) return null;
    if (record.expiresAt < Date.now() || record.uses >= record.maxUses) {
      this.invites.delete(token);
      this.saveInvites();
      return null;
    }
    return record.role;
  }

  consumeInvite(token: string): "visitor" | "cobuilder" | null {
    const role = this.peekInvite(token);
    if (!role) return null;
    const record = this.invites.get(token);
    if (!record) return null;
    record.uses += 1;
    this.saveInvites();
    return role;
  }

  savePrefs(userKey: string, rig: CameraRig): CameraRig {
    this.prefs.set(userKey, rig);
    this.db.prepare("insert into user_prefs(user_key, payload) values (?, ?) on conflict(user_key) do update set payload = excluded.payload").run(
      userKey,
      JSON.stringify(rig),
    );
    return rig;
  }

  waterPaths() {
    return computeAllFlows([...this.waterSources.values()], this.biomeRules, this.terrain);
  }

  heightAt(x: number, z: number): number {
    return sampleHeight(x, z, this.biomeRules, this.terrain);
  }

  chunkAt(x: number, z: number) {
    return worldToChunk(x, z);
  }

  chunkSize(): number {
    return CHUNK_SIZE;
  }

  captureViewpoint(input: {
    position: Vec3;
    lookAt?: Vec3;
    yaw?: number;
    pitch?: number;
  }) {
    const lookAt = input.lookAt ?? {
      x: input.position.x,
      y: input.position.y,
      z: input.position.z - 8,
    };
    const nearby = [...this.objects.values()]
      .map((object) => ({
        id: object.id,
        name: object.name,
        templateId: object.templateId,
        position: object.position,
        distance: Math.hypot(
          object.position.x - input.position.x,
          object.position.y - input.position.y,
          object.position.z - input.position.z,
        ),
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 24);
    const biome = biomeAt(input.position.x, input.position.z, this.biomeRules, this.terrain);
    return {
      camera: { position: input.position, lookAt, yaw: input.yaw ?? 0, pitch: input.pitch ?? 0 },
      terrain: {
        height: biome.height,
        biome: biome.biome,
        treeLine: this.biomeRules.treeLine,
        snowLine: this.biomeRules.snowLine,
      },
      environment: this.environment,
      nearbyObjects: nearby,
      water: this.waterPaths().map((path) => ({
        sourceId: path.sourceId,
        pooled: path.pooled,
        length: path.points.length,
        basin: path.basin,
      })),
      objectCount: this.objects.size,
    };
  }
}

export function openWorld(db: WorldStore): WorldEngine {
  const world = new WorldEngine(db);
  world.load();
  return world;
}
