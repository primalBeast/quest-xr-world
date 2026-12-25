import { paintAt, sculptAt } from "../shared/terrain.ts";
import { PAINT_INDEX, type BiomeRules, type PaintKind, type TerrainChunkDelta, type Tunnel, type Vec3, type WaterSource, type WorldObject, type WorldState } from "../shared/schema.ts";
import { carveTunnel, hillside } from "../shared/carve.ts";
import { sampleHeight } from "../shared/terrain.ts";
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
  private tunnels: Tunnel[] | null = null;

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
      tunnels: this.tunnels ?? world.tunnels ?? [],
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

  carve(world: WorldState, hit: Vec3, direction: Vec3, amount: number, fill: boolean) {
    const deltas = new Map(world.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), {
      chunkX: chunk.chunkX,
      chunkZ: chunk.chunkZ,
      heights: chunk.heights ? [...chunk.heights] : null,
      paint: chunk.paint ? [...chunk.paint] : null,
    }]));
    for (const [key, delta] of this.terrain) deltas.set(key, delta);
    const heightAt = (x: number, z: number) => sampleHeight(x, z, world.biomeRules, deltas);
    const tunnels = this.tunnels ?? world.tunnels ?? [];
    if (hillside(heightAt, hit.x, hit.z, direction.x, direction.z) || tunnels.some((tunnel) => Math.hypot(hit.x - tunnel.ax, hit.z - tunnel.az) < 8 || Math.hypot(hit.x - tunnel.bx, hit.z - tunnel.bz) < 8)) {
      this.tunnels = carveTunnel(tunnels, hit, direction, amount, fill);
      return;
    }
    sculptAt(deltas, hit.x, hit.z, 6, amount, fill ? "raise" : "lower", world.biomeRules);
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
    props: {},
    createdAt: now,
    updatedAt: now,
  };
}
