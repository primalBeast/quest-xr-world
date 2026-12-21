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
  type PaintKind,
  type SnapshotMeta,
  type TerrainChunkDelta,
  type Vec3,
  type WaterSource,
  type WorldObject,
  type WorldState,
} from "../shared/schema.ts";
import { SCHEMA_VERSION } from "../shared/version.ts";
import { createId, nowIso } from "../shared/ids.ts";
import { DEFAULT_TEMPLATES } from "../shared/templates.ts";
import {
  biomeAt,
  canGrowTrees,
  chunkKey,
  paintAt,
  sampleHeight,
  sculptAt,
  worldToChunk,
} from "../shared/terrain.ts";
import { computeAllFlows, downhillFlow } from "../shared/water.ts";
import type { SqliteDb } from "./sqlite.ts";

const MAX_OBJECTS = 4000;
const MAX_UNDO = 40;
const MAX_SNAPSHOTS = 30;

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
  buildRequests = new Map<string, BuildRequest>();
  prefs = new Map<string, CameraRig>();
  private listeners = new Set<Listener>();
  pendingCaptures = new Map<string, (value: ViewpointCapture) => void>();

  constructor(private db: SqliteDb) {}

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

    this.templates.clear();
    for (const row of this.db.prepare("select payload from asset_templates").all() as Array<{ payload: string }>) {
      const template = JSON.parse(row.payload) as AssetTemplate;
      this.templates.set(template.id, template);
    }
    this.objects.clear();
    for (const row of this.db.prepare("select payload from world_objects").all() as Array<{ payload: string }>) {
      const object = JSON.parse(row.payload) as WorldObject;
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

    if (this.templates.size === 0) this.seed();
  }

  private seed(): void {
    for (const template of DEFAULT_TEMPLATES) this.templates.set(template.id, structuredClone(template));
    const spawnY = sampleHeight(0, 8, this.biomeRules, this.terrain);
    const cabinY = sampleHeight(6, -4, this.biomeRules, this.terrain);
    this.putObject(this.makeObject("cabin", "Trail Cabin", { x: 6, y: cabinY, z: -4 }));
    this.putObject(this.makeObject("door", "Cabin Door", { x: 6, y: cabinY + 1.1, z: -1.55 }));
    this.putObject(this.makeObject("lantern", "Porch Lantern", { x: 4.2, y: cabinY + 1.6, z: -1.4 }));
    this.putObject(this.makeObject("switch", "Porch Switch", { x: 7.6, y: cabinY + 1.2, z: -1.5 }));
    this.putObject(this.makeObject("crate", "Supply Crate", { x: 2.4, y: spawnY + 0.4, z: 3.2 }));
    this.putObject(this.makeObject("granite-rock", "Camp Rock", { x: -3.5, y: sampleHeight(-3.5, 2, this.biomeRules, this.terrain), z: 2 }));
    this.scatterStarterTrees();
    this.landmarks.set("spawn", { id: "spawn", name: "Trailhead", position: { x: 0, y: spawnY, z: 8 } });
    this.landmarks.set("cabin", { id: "cabin", name: "Trail Cabin", position: { x: 6, y: cabinY, z: -4 } });
    const overlook = this.findElevation(34);
    this.landmarks.set("overlook", { id: "overlook", name: "Alpine Overlook", position: overlook });
    const spring = { id: "spring-1", x: -10, z: -12, flow: 1 };
    this.waterSources.set(spring.id, spring);
    this.persistAll();
  }

  private scatterStarterTrees(): void {
    let planted = 0;
    for (let z = -48; z <= 48 && planted < 46; z += 7) {
      for (let x = -48; x <= 48 && planted < 46; x += 7) {
        if (Math.hypot(x - 6, z + 4) < 10) continue;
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
      props: {},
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
      revision: this.revision,
      environment: this.environment,
      biomeRules: this.biomeRules,
      templates: [...this.templates.values()],
      objects: [...this.objects.values()],
      landmarks: [...this.landmarks.values()],
      waterSources: [...this.waterSources.values()],
      terrainChunks: [...this.terrain.values()],
      buildRequests: [...this.buildRequests.values()],
    };
  }

  snapshotPayload(): string {
    return JSON.stringify(this.getState());
  }

  restoreFromState(state: WorldState): void {
    this.restorePayload(JSON.stringify(state));
    this.revision = state.revision || this.revision;
  }

  private restorePayload(payload: string): void {
    const state = JSON.parse(payload) as WorldState;
    this.environment = state.environment;
    this.biomeRules = state.biomeRules;
    this.templates = new Map(state.templates.map((item) => [item.id, item]));
    this.objects = new Map(state.objects.map((item) => [item.id, item]));
    this.landmarks = new Map(state.landmarks.map((item) => [item.id, item]));
    this.waterSources = new Map(state.waterSources.map((item) => [item.id, item]));
    this.terrain = new Map(state.terrainChunks.map((item) => [chunkKey(item.chunkX, item.chunkZ), item]));
    this.buildRequests = new Map(state.buildRequests.map((item) => [item.id, item]));
    this.persistAll();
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
    const result = fn();
    this.persistAll();
    this.bump();
    return result;
  }

  addObject(input: Partial<WorldObject> & { templateId: string; position: Vec3 }): WorldObject {
    if (this.objects.size >= MAX_OBJECTS) throw new Error("Object limit reached");
    if (!this.templates.has(input.templateId)) throw new Error(`Unknown template ${input.templateId}`);
    return this.mutate(() => {
      const object = this.makeObject(input.templateId, input.name ?? this.templates.get(input.templateId)!.name, input.position);
      if (input.rotation) object.rotation = input.rotation;
      if (input.scale) object.scale = input.scale;
      if (input.props) object.props = input.props;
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
        position: patch.position ?? current.position,
        rotation: patch.rotation ?? current.rotation,
        scale: patch.scale ?? current.scale,
        props: patch.props ?? current.props,
        updatedAt: nowIso(),
      };
      this.objects.set(id, next);
      return next;
    });
  }

  moveObject(id: string, position: Vec3, rotation?: WorldObject["rotation"]): WorldObject {
    return this.updateObject(id, { position, rotation });
  }

  deleteObject(id: string): { id: string } {
    if (!this.objects.has(id)) throw new Error(`Object ${id} not found`);
    return this.mutate(() => {
      this.objects.delete(id);
      return { id };
    });
  }

  registerOrUpgradeTemplate(template: AssetTemplate): AssetTemplate {
    const id = String(template.id ?? "").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 64);
    const name = String(template.name ?? "Template").replace(/[<>]/g, "").slice(0, 80);
    if (!id) throw new Error("Template id required");
    return this.mutate(() => {
      const existing = this.templates.get(id);
      const next = { ...template, id, name, version: existing ? existing.version + 1 : template.version || 1 };
      this.templates.set(next.id, next);
      return next;
    });
  }

  setEnvironment(patch: Partial<EnvironmentState>): EnvironmentState {
    return this.mutate(() => {
      this.environment = { ...this.environment, ...patch };
      return this.environment;
    });
  }

  setBiomeRules(patch: Partial<BiomeRules>): BiomeRules {
    return this.mutate(() => {
      this.biomeRules = { ...this.biomeRules, ...patch };
      return this.biomeRules;
    });
  }

  sculptTerrain(x: number, z: number, radius: number, amount: number, mode: "raise" | "lower" | "smooth"): TerrainChunkDelta[] {
    const safeRadius = Math.min(24, Math.max(0.5, Number.isFinite(radius) ? radius : 6));
    const safeAmount = Math.min(8, Math.max(0.05, Number.isFinite(amount) ? amount : 1.4));
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error("Invalid sculpt coordinates");
    return this.mutate(() => sculptAt(this.terrain, x, z, safeRadius, safeAmount, mode, this.biomeRules));
  }

  paintTerrain(x: number, z: number, radius: number, paint: PaintKind): TerrainChunkDelta[] {
    const safeRadius = Math.min(24, Math.max(0.5, Number.isFinite(radius) ? radius : 5));
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error("Invalid paint coordinates");
    if (!(paint in PAINT_INDEX)) throw new Error("Unknown paint");
    return this.mutate(() => paintAt(this.terrain, x, z, safeRadius, PAINT_INDEX[paint]));
  }

  addWaterSource(x: number, z: number, flow = 1): { source: WaterSource; path: ReturnType<typeof downhillFlow> } {
    return this.mutate(() => {
      const source = { id: createId("water"), x, z, flow };
      this.waterSources.set(source.id, source);
      return { source, path: downhillFlow(source, this.biomeRules, this.terrain) };
    });
  }

  addLandmark(name: string, position: Vec3): Landmark {
    const clean = String(name ?? "Landmark").replace(/[<>]/g, "").trim().slice(0, 80) || "Landmark";
    return this.mutate(() => {
      const landmark = { id: createId("mark"), name: clean, position };
      this.landmarks.set(landmark.id, landmark);
      return landmark;
    });
  }

  addBuildRequest(text: string, position: Vec3): BuildRequest {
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

  createSnapshot(name: string): SnapshotMeta {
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
    this.restorePayload(row.payload);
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
    this.restorePayload(row.payload);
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
    this.restorePayload(row.payload);
    this.bump();
    return this.getState();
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

export function openWorld(db: SqliteDb): WorldEngine {
  const world = new WorldEngine(db);
  world.load();
  return world;
}
