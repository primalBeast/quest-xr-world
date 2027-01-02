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
  if (distanceChunks <= 3) return 16;
  return 8;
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
  reuse?: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const verts = resolution + 1;
  const geometry=reuse??new THREE.BufferGeometry();
  function buffer(name:string,channels:number){
    if(!reuse)geometry.setAttribute(name,new THREE.BufferAttribute(new Float32Array(verts*verts*channels),channels));
    const attribute=geometry.getAttribute(name);
    attribute.needsUpdate=true;
    return attribute.array as Float32Array;
  }
  const positions=buffer("position",3),colors=buffer("color",3),uvs=buffer("uv",2);
  const alpine=buffer("alpine",2),normals=buffer("normal",3);
  const eps=1; // identical derivatives at shared vertices across all tiers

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

  if(!geometry.index)geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(resolution*resolution*6),1));
  const indices=geometry.index!.array;
  // Power-of-two LOD joins use exactly the same boundary segments on both sides.
  const align=(i:number,r?:number)=>r && r<resolution && resolution%r===0 ? i-i%(resolution/r) : i;
  function index(x:number,z:number){
    if(x===0 || x===resolution)z=align(z,x===0?neighbors.west:neighbors.east);
    if(z===0 || z===resolution)x=align(x,z===0?neighbors.south:neighbors.north);
    return z*verts+x;
  }
  let k=0;
  for(let z=0;z<resolution;z++)for(let x=0;x<resolution;x++){
    const a=index(x,z),b=index(x+1,z),c=index(x,z+1),d=index(x+1,z+1);
    indices[k++]=a;indices[k++]=c;indices[k++]=b;
    indices[k++]=b;indices[k++]=c;indices[k++]=d;
  }
  geometry.index!.needsUpdate=true;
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
  const eps = 1;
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
