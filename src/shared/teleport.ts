import { morgulArrivals } from "./minasMorgul.ts";
import { osgiliathArrivals } from "./osgiliath.ts";
import { cirithUngolArrivals } from "./cirithUngol.ts";
import { fangornArrivals } from "./fangorn.ts";
import { weathertopArrivals } from "./weathertop.ts";
import { breeArrivals } from "./bree.ts";
import { ereborArrivals } from "./erebor.ts";
import { minasTirithArrivals, minasTirithWorld } from "./minasTirith.ts";
import { rivendellArrivals, rivendellWorld } from "./rivendell.ts";
import { blockedAtFortress, supportHeight } from "./waterPhysics.ts";
import { blackGateArrivals, blackGateWorld, onBlackGateApproach } from "./blackGate.ts";
import { baradDurArrivals, baradDurWorld, onBaradDurApproach } from "./baradDur.ts";
import { isengardArrivals, isengardWorld, onIsengardAvenue } from "./isengard.ts";
import { helmsArrivals, helmsWorld } from "./helmsDeep.ts";
import { island } from "./heightmap.ts";
import { SHIRE_X, SHIRE_Z, WATER_Y, buildings, millpond } from "./shire.ts";
import { sampleHeight } from "./terrain.ts";
import type { BiomeRules, Landmark, TerrainChunkDelta, WorldObject } from "./schema.ts";

export type TeleportDestination = {
  id: string;
  name: string;
  x: number;
  z: number;
  lookX: number;
  lookZ: number;
  standoff: number;
};

export type TeleportPose = { x: number; y: number; z: number; yaw: number };

export type TeleportWorld = {
  landmarks: readonly Landmark[];
  objects: readonly WorldObject[];
  biomeRules: BiomeRules;
  terrain?: Map<string, TerrainChunkDelta>;
};

const CLEARANCE = 0.08;
const DRY = 0.4;

function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "place";
}

function near(a: { x: number; z: number }, b: { x: number; z: number }, metres: number) {
  return Math.hypot(a.x - b.x, a.z - b.z) < metres;
}

const deckArrivals=[...ereborArrivals,...breeArrivals,...weathertopArrivals,...fangornArrivals,...cirithUngolArrivals,...osgiliathArrivals,...morgulArrivals];
export function teleportDestinations(world: TeleportWorld): TeleportDestination[] {
  const destinations: TeleportDestination[] = [];
  const add = (destination: TeleportDestination) => {
    if (destinations.some((item) => item.id === destination.id || near(item, destination, 8))) return;
    destinations.push(destination);
  };
  const landmarks=world.landmarks.filter(m=>m.id!=="mordor-orcs" && m.id!=="shire-gandalf");
  for (const mark of landmarks) {
    const caldera = /doom|caldera/i.test(mark.name);
    const arrival = world.biomeRules.preset === "middle-earth" && helmsArrivals.find(a => a.id === mark.id);
    const isengard = world.biomeRules.preset === "middle-earth" && isengardArrivals.find(a => a.id === mark.id);
    const baradDur = world.biomeRules.preset === "middle-earth" && baradDurArrivals.find(a => a.id === mark.id);
    const gate = world.biomeRules.preset === "middle-earth" && blackGateArrivals.find(a => a.id === mark.id);
    const valley = world.biomeRules.preset === "middle-earth" && rivendellArrivals.find(a => a.id === mark.id && a.name === mark.name);
    const city = world.biomeRules.preset === "middle-earth" && minasTirithArrivals.find(a => a.id === mark.id && a.name === mark.name);
    const deckArrival = world.biomeRules.preset === "middle-earth" && deckArrivals.find(a => a.id === mark.id && a.name === mark.name);
    const look = deckArrival ? deckArrival.look : city ? minasTirithWorld(city.look) : valley ? rivendellWorld(valley.look) : gate ? blackGateWorld(gate.look) : baradDur ? baradDurWorld(baradDur.look) :
      isengard ? isengardWorld(isengard.look) : arrival ? helmsWorld(arrival.look) : mark.position;
    add({
      id: mark.id,
      name: mark.name,
      x: mark.position.x,
      z: mark.position.z,
      lookX: look.x,
      lookZ: look.z,
      standoff: caldera ? 70 : 0,
    });
  }
  if (world.biomeRules.preset === "middle-earth") {
    for (const site of buildings) {
      if (site.name.startsWith("Bagshot Row")) continue;
      const x = SHIRE_X + site.x + Math.sin(site.yaw) * 7;
      const z = SHIRE_Z + site.z + Math.cos(site.yaw) * 7;
      add({
        id: site.id,
        name: site.name,
        x,
        z,
        lookX: SHIRE_X + site.x,
        lookZ: SHIRE_Z + site.z,
        standoff: 0,
      });
    }
  }
  if (!landmarks.length) {
    add({ id: "spawn", name: "Spawn", x: 0, z: 8, lookX: 0, lookZ: 0, standoff: 0 });
  }
  if (landmarks.length < 2) {
    const seen = new Set<string>();
    for (const object of world.objects) {
      if (object.templateId==="mordor-orc" || object.templateId==="shire-gandalf" || object.props?.destroyed || object.props?.crushed) continue;
      const key = object.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      add({
        id: "object-" + object.id,
        name: object.name,
        x: object.position.x,
        z: object.position.z + 3,
        lookX: object.position.x,
        lookZ: object.position.z,
        standoff: 0,
      });
      if (seen.size >= 8) break;
    }
  }
  destinations.sort((a, b) => teleportSortKey(a.name).localeCompare(teleportSortKey(b.name)) || a.name.localeCompare(b.name));
  return destinations;
}

export function teleportSortKey(name: string) {
  return name.replace(/^the\s+/i, "");
}

function insideRing(x: number, z: number, ring: { x: number; z: number }[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function waterLevel(x: number, z: number, rules: BiomeRules) {
  let level = rules.waterLevel;
  if (rules.preset === "middle-earth" && island) {
    level = Math.max(level, island.grid.sea);
    for (const lake of island.water.lakes) {
      if (lake.rings[0] && insideRing(x, z, lake.rings[0])) level = Math.max(level, lake.y);
    }
    for (const river of island.water.rivers) {
      for (const point of river) {
        if (Math.hypot(point.x - x, point.z - z) <= Math.max(2, point.width * 0.55)) level = Math.max(level, point.y);
      }
    }
    const pond = millpond();
    if (pond.rings[0] && insideRing(x, z, pond.rings[0])) level = Math.max(level, WATER_Y);
  }
  return level;
}

function blocked(x: number, z: number, objects: readonly WorldObject[]) {
  return objects.some((object) => {
    if (object.props?.destroyed || object.props?.crushed) return false;
    const radius = Math.max(0.7, Math.max(object.scale.x, object.scale.z) * 0.55);
    return Math.hypot(object.position.x - x, object.position.z - z) < radius;
  });
}

function slope(x: number, z: number, height: (x: number, z: number) => number) {
  const step = 2;
  return Math.hypot(height(x + step, z) - height(x - step, z), height(x, z + step) - height(x, z - step)) / (step * 2);
}

export function resolveTeleport(destination: TeleportDestination, world: TeleportWorld): TeleportPose {
  const deltas = world.terrain ?? new Map<string, TerrainChunkDelta>();
  const height = (x: number, z: number) => sampleHeight(x, z, world.biomeRules, deltas);
  const avenue = world.biomeRules.preset === "middle-earth" && isengardArrivals.some(a => a.id === destination.id);
  const approach = world.biomeRules.preset === "middle-earth" && baradDurArrivals.some(a => a.id === destination.id);
  const gate = world.biomeRules.preset === "middle-earth" && blackGateArrivals.some(a => a.id === destination.id);
  const deckArrival = world.biomeRules.preset === "middle-earth" && deckArrivals.find(a => a.id === destination.id && a.name === destination.name);
  const raised = deckArrival || world.biomeRules.preset === "middle-earth" && [...rivendellArrivals,...minasTirithArrivals].some(a => a.id === destination.id && a.name === destination.name);
  const floor = (x:number,z:number) => {
    const y=height(x,z);
    return raised ? supportHeight(x,z,deckArrival ? deckArrival.at.y : y,y,world.biomeRules.waterLevel,world.objects) : y;
  };
  const safe = (x: number, z: number) => {
    if (avenue && !onIsengardAvenue(x, z)) return false;
    if (approach && !onBaradDurApproach(x, z)) return false;
    if (gate && !onBlackGateApproach(x, z)) return false;
    const y = deckArrival ? floor(x,z) : height(x, z);
    if (!Number.isFinite(y)) return false;
    if (y < waterLevel(x, z, world.biomeRules) + DRY) return false;
    if (raised && blockedAtFortress(x,floor(x,z),z,world.objects)) return false;
    if (blocked(x, z, world.objects)) return false;
    if (slope(x, z, deckArrival ? floor : height) > 0.85) return false;
    if (destination.standoff > 0 && Math.hypot(x - destination.x, z - destination.z) < destination.standoff) return false;
    return true;
  };
  let x = destination.x;
  let z = destination.z;
  if (!safe(x, z)) {
    let found = false;
    for (let radius = 4; radius <= 720 && !found; radius += radius < 180 ? 4 : 12) {
      const steps = radius < 180 ? 16 : 28;
      for (let step = 0; step < steps; step++) {
        const angle = (step / steps) * Math.PI * 2;
        const nx = destination.x + Math.cos(angle) * radius;
        const nz = destination.z + Math.sin(angle) * radius;
        if (!safe(nx, nz)) continue;
        x = nx;
        z = nz;
        found = true;
        break;
      }
    }
    if (!found) throw new Error("No safe ground near " + destination.name);
  }
  const y = floor(x, z) + CLEARANCE;
  const yaw = Math.atan2(x - destination.lookX, z - destination.lookZ);
  return { x, y, z, yaw: Number.isFinite(yaw) ? yaw : 0 };
}

export function teleportPoseFor(world: TeleportWorld, destinationId: string): TeleportPose & { id: string; name: string } {
  const destination = teleportDestinations(world).find((item) => item.id === destinationId || slug(item.name) === destinationId);
  if (!destination) throw new Error("Teleport destination not found");
  return { id: destination.id, name: destination.name, ...resolveTeleport(destination, world) };
}

export function worldTeleportInput(world: {
  landmarks: Map<string, Landmark> | readonly Landmark[];
  objects: Map<string, WorldObject> | readonly WorldObject[];
  biomeRules: BiomeRules;
  terrain?: Map<string, TerrainChunkDelta>;
}): TeleportWorld {
  return {
    landmarks: world.landmarks instanceof Map ? [...world.landmarks.values()] : world.landmarks,
    objects: world.objects instanceof Map ? [...world.objects.values()] : world.objects,
    biomeRules: world.biomeRules,
    terrain: world.terrain,
  };
}

export function dryTeleport(pose: TeleportPose, world: TeleportWorld) {
  const deltas = world.terrain ?? new Map<string, TerrainChunkDelta>();
  const y = sampleHeight(pose.x, pose.z, world.biomeRules, deltas);
  const deck = world.biomeRules.preset === "middle-earth" && deckArrivals.some(a=>near(a.at,pose,8))
    ? supportHeight(pose.x,pose.z,pose.y,y,world.biomeRules.waterLevel,world.objects) : y;
  return deck >= waterLevel(pose.x, pose.z, world.biomeRules) + DRY && !blocked(pose.x, pose.z, world.objects);
}
