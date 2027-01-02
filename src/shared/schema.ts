import { SCHEMA_VERSION } from "./version.ts";

export type Vec3 = { x: number; y: number; z: number };
export type Quat = { x: number; y: number; z: number; w: number };

export type Weather = "clear" | "fog" | "rain" | "snow" | "partly_cloudy" | "overcast" | "misty_fog" | "light_rain" | "rainstorm" | "snow_flurry";
export type PaintKind = "grass" | "rock" | "snow" | "sand" | "asphalt";
export type TemplateCategory = "tree" | "building" | "rock" | "lantern" | "prop" | "gltf";
export type PrimitiveKind =
  | "box"
  | "sphere"
  | "cylinder"
  | "cone"
  | "tree"
  | "cabin"
  | "rock"
  | "lantern"
  | "door"
  | "switch"
  | "crate";

export interface LodTier {
  level: number;
  maxDistance: number;
  primitive?: PrimitiveKind;
  gltfUrl?: string;
}

export interface AssetTemplate {
  parts?: import("./composite.ts").CompositePart[];
  id: string;
  name: string;
  category: TemplateCategory;
  version: number;
  lod: LodTier[];
  color: string;
  roughness: number;
  metalness: number;
  interactive: boolean;
  movable: boolean;
  light?: { color: string; intensity: number; distance: number };
  audio?: "birds" | "fire" | "water" | "wind";
}

export interface WorldObject {
  id: string;
  templateId: string;
  name: string;
  position: Vec3;
  rotation: Quat;
  scale: Vec3;
  props: Record<string, unknown>;
  anchor?: {
    persistentAnchorId?: string;
    space?: "local-floor" | "unbounded" | "viewer";
  };
  createdAt: string;
  updatedAt: string;
}

export interface EnvironmentState {
  timeOfDay: number;
  sunElevation: number;
  weather: Weather;
  skyPreset: string;
  atmosphereEpoch?: number;
}

export type WorldPresetId = "starter-island" | "archipelago" | "alpine-valley" | "calm-ocean" | "object-mall" | "middle-earth";

export interface BiomeRules {
  seed: number;
  treeLine: number;
  snowLine: number;
  amplitude: number;
  waterLevel: number;
  preset?: WorldPresetId;
}

export interface Landmark {
  id: string;
  name: string;
  position: Vec3;
}

export interface WaterSource {
  id: string;
  x: number;
  z: number;
  flow: number;
}

export interface TerrainChunkDelta {
  chunkX: number;
  chunkZ: number;
  heights: number[] | null;
  paint: number[] | null;
}

export interface Tunnel {
  id: string;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
}

export interface BuildRequest {
  id: string;
  text: string;
  position: Vec3;
  status: "pending" | "resolved" | "rejected";
  createdAt: string;
  resolution?: string;
}

export interface SnapshotMeta {
  id: string;
  name: string;
  createdAt: string;
}

export interface CameraRig {
  mode: "first" | "third";
  azimuth: number;
  elevation: number;
  shoulder: number;
  distance: number;
}

export interface WorldState {
  schemaVersion: typeof SCHEMA_VERSION;
  worldPreset?: string;
  worldId?: string;
  worldName?: string;
  startPreset?: WorldPresetId;
  thumbnail?: string;
  updatedAt?: string;
  revision: number;
  environment: EnvironmentState;
  biomeRules: BiomeRules;
  templates: AssetTemplate[];
  objects: WorldObject[];
  landmarks: Landmark[];
  waterSources: WaterSource[];
  terrainChunks: TerrainChunkDelta[];
  tunnels?: Tunnel[];
  buildRequests: BuildRequest[];
  destroyedVeg?: string[];
  portalAway?: string[];
  christmasRepair50?: boolean;
}

export const CHUNK_SIZE = 32;
export const CHUNK_RES = 32;
export const PAINT_INDEX: Record<PaintKind, number> = {
  grass: 1,
  rock: 2,
  snow: 3,
  sand: 4,
  asphalt: 5,
};

export function identityQuat(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function defaultScale(): Vec3 {
  return { x: 1, y: 1, z: 1 };
}

export function defaultEnvironment(): EnvironmentState {
  return {
    timeOfDay: 10.5,
    sunElevation: 48,
    weather: "clear",
    skyPreset: "alpine-morning",
  };
}

export function defaultBiomeRules(): BiomeRules {
  return {
    seed: 1337,
    treeLine: 26,
    snowLine: 38,
    amplitude: 62,
    waterLevel: 1.15,
    preset: "starter-island",
  };
}

export function defaultCameraRig(): CameraRig {
  return {
    mode: "third",
    azimuth: 0.35,
    elevation: 0.28,
    shoulder: 0.55,
    distance: 4.2,
  };
}
