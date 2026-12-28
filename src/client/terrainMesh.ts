import * as THREE from "three";
import { CHUNK_RES, CHUNK_SIZE, type BiomeRules, type TerrainChunkDelta } from "../shared/schema.ts";
import { cafe } from "../shared/cafe.ts";
import { baseHeight, sampleDeltaHeight, worldToChunk, biomeAt, biomeColor, sampleHeight } from "../shared/terrain.ts";

export function terrainRegions(chunkX:number,chunkZ:number,starter:boolean){
  // Keep the complete shoreline underneath the skyline even where the
  // normal streaming square ends. Reuse the outer ring resolution at joins.
  const regions=[[chunkX-4,chunkX+4,chunkZ-4,chunkZ+4]];
  if(starter){
    const lo=worldToChunk(cafe.x-cafe.radius,cafe.z-cafe.radius);
    const hi=worldToChunk(cafe.x+cafe.radius,cafe.z+cafe.radius);
    regions.push([lo.chunkX,hi.chunkX,lo.chunkZ,hi.chunkZ]);
  }
  return regions;
}

export function lodResolution(distanceChunks: number): number {
  if (distanceChunks <= 2) return CHUNK_RES;
  if (distanceChunks <= 4) return 24;
  return 12;
}

// Keep the base surface on the original edge line at half-metre samples.
// Fine edits spanning a boundary still contribute their full shared delta.
function vertexHeight(x:number,z:number,ix:number,iz:number,res:number,rules:BiomeRules,deltas:Map<string,TerrainChunkDelta>){
  if(res===2*CHUNK_RES){
    const dx=(iz===0 || iz===res) && ix%2 ? .5 : 0;
    const dz=(ix===0 || ix===res) && iz%2 ? .5 : 0;
    if(dx || dz)return (baseHeight(x-dx,z-dz,rules)+baseHeight(x+dx,z+dz,rules))*.5+sampleDeltaHeight(deltas,x,z);
  }
  return sampleHeight(x,z,rules,deltas);
}

export type ChunkNeighbors = { west?: number; east?: number; south?: number; north?: number };

function chunkHeight(chunkX:number,chunkZ:number,ix:number,iz:number,res:number,rules:BiomeRules,deltas:Map<string,TerrainChunkDelta>){
  const wx = chunkX * CHUNK_SIZE + (ix / res) * CHUNK_SIZE;
  const wz = chunkZ * CHUNK_SIZE + (iz / res) * CHUNK_SIZE;
  return vertexHeight(wx,wz,ix,iz,res,rules,deltas);
}

// A finer edge has to follow the coarser neighbour's straight segments.
// Otherwise a steep mountain opens a crack wherever the two resolutions meet.
function stitchEdge(
  positions: THREE.BufferAttribute | Float32Array,
  chunkX:number,
  chunkZ:number,
  resolution:number,
  rules:BiomeRules,
  deltas:Map<string,TerrainChunkDelta>,
  neighbors:ChunkNeighbors,
){
  const verts = resolution + 1;
  const setY = (i:number, y:number) => {
    if (positions instanceof Float32Array) positions[i*3+1] = y;
    else positions.setY(i, y);
  };
  const stitch = (neighborRes:number|undefined, edge:"west"|"east"|"south"|"north") => {
    if (!neighborRes || neighborRes >= resolution) return;
    const neighborX = chunkX + (edge==="west" ? -1 : edge==="east" ? 1 : 0);
    const neighborZ = chunkZ + (edge==="south" ? -1 : edge==="north" ? 1 : 0);
    for (let step = 0; step <= resolution; step++) {
      const along = (step / resolution) * neighborRes;
      const i0 = Math.min(neighborRes, Math.floor(along));
      const i1 = Math.min(neighborRes, i0 + 1);
      const t = along - i0;
      const sample = (index:number) => edge==="west" || edge==="east"
        ? chunkHeight(neighborX, neighborZ, edge==="west" ? neighborRes : 0, index, neighborRes, rules, deltas)
        : chunkHeight(neighborX, neighborZ, index, edge==="south" ? neighborRes : 0, neighborRes, rules, deltas);
      const y = sample(i0) * (1 - t) + sample(i1) * t;
      const i = edge==="west" ? step * verts : edge==="east" ? step * verts + resolution : edge==="south" ? step : resolution * verts + step;
      setY(i, y);
    }
  };
  stitch(neighbors.west, "west");
  stitch(neighbors.east, "east");
  stitch(neighbors.south, "south");
  stitch(neighbors.north, "north");
}

export function buildChunkGeometry(
  chunkX: number,
  chunkZ: number,
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
  resolution: number,
  originX: number,
  originZ: number,
  neighbors: ChunkNeighbors = {},
  tunnels: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; radius: number }[] = [],
): THREE.BufferGeometry {
  const verts = resolution + 1;
  const positions = new Float32Array(verts * verts * 3);
  const colors = new Float32Array(verts * verts * 3);
  const uvs = new Float32Array(verts * verts * 2);
  const alpine = new Float32Array(verts * verts * 2);
  const normals = new Float32Array(verts * verts * 3);
  const eps = CHUNK_SIZE / resolution;

  for (let iz = 0; iz < verts; iz++) {
    for (let ix = 0; ix < verts; ix++) {
      const wx = chunkX * CHUNK_SIZE + (ix / resolution) * CHUNK_SIZE;
      const wz = chunkZ * CHUNK_SIZE + (iz / resolution) * CHUNK_SIZE;
      const height = vertexHeight(wx,wz,ix,iz,resolution,rules,deltas);
      const i = iz * verts + ix;
      positions[i * 3] = wx - originX;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = wz - originZ;
      const biome = biomeAt(wx, wz, rules, deltas);
      const [r, g, b] = biomeColor(biome.biome, height, rules);
      const summit = (rules.preset ?? "starter-island") === "starter-island" && !biome.paint && Math.hypot(wx-18,wz+8)<36;
      alpine[i*2] = summit ? height-rules.treeLine : -100;
      alpine[i*2+1] = summit ? height-rules.snowLine : -100;
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
      uvs[i * 2] = wx / 8;
      uvs[i * 2 + 1] = wz / 8;

      const hL = sampleHeight(wx - eps, wz, rules, deltas);
      const hR = sampleHeight(wx + eps, wz, rules, deltas);
      const hD = sampleHeight(wx, wz - eps, rules, deltas);
      const hU = sampleHeight(wx, wz + eps, rules, deltas);
      const nx = hL - hR;
      const ny = 2 * eps;
      const nz = hD - hU;
      const len = Math.hypot(nx, ny, nz) || 1;
      normals[i * 3] = nx / len;
      normals[i * 3 + 1] = ny / len;
      normals[i * 3 + 2] = nz / len;
    }
  }

  stitchEdge(positions, chunkX, chunkZ, resolution, rules, deltas, neighbors);

  const indices: number[] = [];
  for (let iz = 0; iz < resolution; iz++) {
    for (let ix = 0; ix < resolution; ix++) {
      const a = iz * verts + ix;
      const b = a + 1;
      const c = a + verts;
      const d = c + 1;
      const carved = (index: number) => tunnels.some((tunnel) => {
        const x = positions[index * 3] + originX;
        const y = positions[index * 3 + 1];
        const z = positions[index * 3 + 2] + originZ;
        const abx = tunnel.bx - tunnel.ax, aby = tunnel.by - tunnel.ay, abz = tunnel.bz - tunnel.az;
        const lengthSq = abx * abx + aby * aby + abz * abz || 1;
        const t = Math.max(0, Math.min(1, ((x - tunnel.ax) * abx + (y - tunnel.ay) * aby + (z - tunnel.az) * abz) / lengthSq));
        return Math.hypot(x - (tunnel.ax + abx * t), y - (tunnel.ay + aby * t), z - (tunnel.az + abz * t)) <= tunnel.radius;
      });
      if (tunnels.length && (carved(a) || carved(b) || carved(c) || carved(d))) continue;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("alpine", new THREE.BufferAttribute(alpine, 2));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

export function patchChunkMesh(
  mesh: THREE.Mesh,
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
  originX: number,
  originZ: number,
  brush?: { x: number; z: number; radius: number },
  neighbors: ChunkNeighbors = {},
): boolean {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const resolution = Number(mesh.userData.res ?? 0);
  const chunkX = Number(mesh.userData.chunkX);
  const chunkZ = Number(mesh.userData.chunkZ);
  if (!position || !normal || resolution < 1) return false;
  const verts = resolution + 1;
  if (position.count !== verts * verts) return false;
  const eps = CHUNK_SIZE / resolution;
  const margin = (brush?.radius ?? CHUNK_SIZE) + eps * 2;
  for (let iz = 0; iz < verts; iz++) {
    for (let ix = 0; ix < verts; ix++) {
      const wx = chunkX * CHUNK_SIZE + (ix / resolution) * CHUNK_SIZE;
      const wz = chunkZ * CHUNK_SIZE + (iz / resolution) * CHUNK_SIZE;
      if (brush && Math.hypot(wx - brush.x, wz - brush.z) > margin) continue;
      const i = iz * verts + ix;
      const height = vertexHeight(wx,wz,ix,iz,resolution,rules,deltas);
      position.setY(i, height);
      const hL = sampleHeight(wx - eps, wz, rules, deltas);
      const hR = sampleHeight(wx + eps, wz, rules, deltas);
      const hD = sampleHeight(wx, wz - eps, rules, deltas);
      const hU = sampleHeight(wx, wz + eps, rules, deltas);
      const nx = hL - hR;
      const ny = 2 * eps;
      const nz = hD - hU;
      const len = Math.hypot(nx, ny, nz) || 1;
      normal.setXYZ(i, nx / len, ny / len, nz / len);
    }
  }
  stitchEdge(position as THREE.BufferAttribute, chunkX, chunkZ, resolution, rules, deltas, neighbors);
  position.needsUpdate = true;
  normal.needsUpdate = true;
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return true;
}

export function buildWaterRibbon(points: Array<{ x: number; y: number; z: number }>, originX: number, originZ: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  if (points.length < 2) return geometry;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const px = (-dz / len) * 0.7;
    const pz = (dx / len) * 0.7;
    const p = points[i];
    positions.push(p.x - originX + px, p.y + 0.04, p.z - originZ + pz);
    positions.push(p.x - originX - px, p.y + 0.04, p.z - originZ - pz);
    uvs.push(0, i * 0.25, 1, i * 0.25);
    if (i < points.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
