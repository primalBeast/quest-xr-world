import {defaultPhysics} from "../shared/physics.ts";
import { carveRadius, paintAt, sculptAt } from "../shared/terrain.ts";
import { addCarve } from "../shared/caves.ts";
import type { Tunnel } from "../shared/schema.ts";
import { PAINT_INDEX, type BiomeRules, type PaintKind, type TerrainChunkDelta, type Vec3, type WaterSource, type WorldObject, type WorldState } from "../shared/schema.ts";
import { chunkKey } from "../shared/terrain.ts";

export function terrainSignature(chunks: TerrainChunkDelta[]): string {
  return chunks.map((chunk) => {
    const heights = chunk.heights ?? [];
    const paint = chunk.paint ?? [];
    let heightSum = 0;
    let paintSum = 0;
    for (const value of heights) heightSum += value;
    for (const value of paint) paintSum += value;
    return `${chunk.chunkX},${chunk.chunkZ},${heights.length},${heightSum.toFixed(3)},${paintSum}`;
  }).join("|");
}

export class LocalBuild {
  private terrain = new Map<string, TerrainChunkDelta>();
  private objects: WorldObject[] = [];
  private removed = new Set<string>();
  private water: WaterSource[] = [];
  private caves: Tunnel[] | null = null;

  adopt(saved: WorldState, shared: WorldState) {
    this.terrain.clear();
    this.objects = [];
    this.removed.clear();
    this.water = [];
    const sharedChunks = new Map(shared.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, chunk]));
    for (const chunk of saved.terrainChunks) {
      const prior = sharedChunks.get(`${chunk.chunkX},${chunk.chunkZ}`);
      if (prior && JSON.stringify(prior.heights) === JSON.stringify(chunk.heights) && JSON.stringify(prior.paint) === JSON.stringify(chunk.paint)) continue;
      this.terrain.set(`${chunk.chunkX},${chunk.chunkZ}`, {
        chunkX: chunk.chunkX,
        chunkZ: chunk.chunkZ,
        heights: chunk.heights ? [...chunk.heights] : null,
        paint: chunk.paint ? [...chunk.paint] : null,
      });
    }
    const savedIds = new Set(saved.objects.map((object) => object.id));
    for (const object of shared.objects) if (!savedIds.has(object.id)) this.removed.add(object.id);
    const sharedIds = new Set(shared.objects.map((object) => object.id));
    for (const object of saved.objects) if (!sharedIds.has(object.id)) this.objects.push(structuredClone(object));
    const sharedWater = new Set(shared.waterSources.map((source) => source.id));
    for (const source of saved.waterSources) if (!sharedWater.has(source.id)) this.water.push({ ...source });
  }

  merge(world: WorldState): WorldState {
    const chunks = new Map(world.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, {
      chunkX: chunk.chunkX,
      chunkZ: chunk.chunkZ,
      heights: chunk.heights ? [...chunk.heights] : null,
      paint: chunk.paint ? [...chunk.paint] : null,
    }]));
    for (const [key, delta] of this.terrain) chunks.set(key, {
      chunkX: delta.chunkX,
      chunkZ: delta.chunkZ,
      heights: delta.heights ? [...delta.heights] : null,
      paint: delta.paint ? [...delta.paint] : null,
    });
    const kept = world.objects.filter((object) => !this.removed.has(object.id));
    const ids = new Set(kept.map((object) => object.id));
    const extras = this.objects.filter((object) => !ids.has(object.id) && !this.removed.has(object.id));
    return {
      ...world,
      terrainChunks: [...chunks.values()],
      objects: [...kept, ...extras],
      waterSources: [...world.waterSources, ...this.water],
      tunnels: this.caves ?? world.tunnels ?? [],
    };
  }

  sculpt(world: WorldState, x: number, z: number, mode: "raise" | "lower" | "smooth", rules: BiomeRules, amount = 1.3) {
    const deltas = new Map(world.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, {
      chunkX: chunk.chunkX,
      chunkZ: chunk.chunkZ,
      heights: chunk.heights ? [...chunk.heights] : null,
      paint: chunk.paint ? [...chunk.paint] : null,
    }]));
    for (const [key, delta] of this.terrain) deltas.set(key, delta);
    sculptAt(deltas, x, z, 6, amount, mode, rules);
    this.terrain = deltas;
  }

  carve(world: WorldState, hit: Vec3, _direction: Vec3, amount: number, fill: boolean, precision=1) {
    const deltas = new Map(world.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), {
      chunkX: chunk.chunkX,
      chunkZ: chunk.chunkZ,
      heights: chunk.heights ? [...chunk.heights] : null,
      paint: chunk.paint ? [...chunk.paint] : null,
    }]));
    for (const [key, delta] of this.terrain) deltas.set(key, delta);
    const horizontal = Math.hypot(_direction.x, _direction.z) > Math.abs(_direction.y) * 0.85;
    if (!fill && horizontal) {
      this.caves = addCarve([...(this.caves ?? world.tunnels ?? [])], hit, _direction, amount, precision);
      return;
    }
    sculptAt(deltas, hit.x, hit.z, carveRadius(precision), amount, fill ? "raise" : "lower", world.biomeRules);
    this.terrain = deltas;
  }

  paint(world: WorldState, x: number, z: number, paint: PaintKind) {
    const deltas = new Map(world.terrainChunks.map((chunk) => [`${chunk.chunkX},${chunk.chunkZ}`, {
      chunkX: chunk.chunkX,
      chunkZ: chunk.chunkZ,
      heights: chunk.heights ? [...chunk.heights] : null,
      paint: chunk.paint ? [...chunk.paint] : null,
    }]));
    for (const [key, delta] of this.terrain) deltas.set(key, delta);
    paintAt(deltas, x, z, 5, PAINT_INDEX[paint]);
    this.terrain = deltas;
  }

  place(object: WorldObject) {
    this.objects.push(object);
  }

  remove(id: string) {
    this.removed.add(id);
    this.objects = this.objects.filter((object) => object.id !== id);
  }

  addWater(source: WaterSource) {
    this.water.push(source);
  }

  get empty() {
    return this.terrain.size === 0 && this.objects.length === 0 && this.removed.size === 0 && this.water.length === 0;
  }
}

export function localObject(templateId: string, name: string, position: Vec3): WorldObject {
  const now = new Date().toISOString();
  return {
    id: `local-${Math.random().toString(36).slice(2, 10)}`,
    templateId,
    name,
    position,
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: {...defaultPhysics(templateId,name)},
    createdAt: now,
    updatedAt: now,
  };
}
