import { island } from "./heightmap.ts";
import { mordorCoverage } from "./mordor.ts";
import { cafe, cafeName } from "./cafe.ts";
import { CHUNK_RES, CHUNK_SIZE, type BiomeRules, type PaintKind, type TerrainChunkDelta } from "./schema.ts";

export function hash2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = fade(x - x0);
  const fz = fade(z - z0);
  const v00 = hash2(x0, z0, seed);
  const v10 = hash2(x0 + 1, z0, seed);
  const v01 = hash2(x0, z0 + 1, seed);
  const v11 = hash2(x0 + 1, z0 + 1, seed);
  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fz;
}

export function fbm(x: number, z: number, seed: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

export function islandMask(x: number, z: number): number {
  const dist = Math.hypot(x * 0.96, z * 1.02);
  const wobble = (fbm(x / 64, z / 64, 41, 4) - 0.5) * 18;
  const edge = 1 - smoothstep(78 + wobble, 118 + wobble, dist);
  return edge * edge * (3 - 2 * edge);
}

function islet(x: number, z: number, cx: number, cz: number, radius: number, height: number): number {
  const d = Math.hypot(x - cx, z - cz);
  if (d > radius) return 0;
  const t = 1 - d / radius;
  return height * t * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Overlapping buttresses form a broken crest. Fade into the original
// foothills before reaching the cabin, beaches or neighbouring islands.
function mountainRelief(x: number, z: number, seed: number, foothill: number) {
  const r = Math.sqrt(x*x + z*z);
  if (r >= 35) return foothill;
  const warp = (fbm(x/9, z/9, seed+44, 3)-.5)*4;
  const u = x + warp, v = z + .26*x;
  const crest = Math.max(
    60 - Math.hypot(1.76*u, 2.18*v),
    47 - Math.hypot(1.67*(u+12), 2.25*(v+4)),
    42 - Math.hypot(1.87*(u-13), 1.84*(v-1))
  );
  const angle = Math.atan2(v,u);
  const ribs = Math.abs(Math.sin(5*angle + warp*.15 + r*.064));
  const ravines = Math.abs(fbm(u/4,v/8,seed+71,3)-.5);
  const rock = crest + smoothstep(0,9,r)*(3.2-7*ribs) + 2-10*ravines;
  return foothill + (Math.max(foothill*(.92-.19*ribs)+2-7*ravines,rock)-foothill)*(1-smoothstep(24,35,r));
}

function islandHeight(x: number, z: number, rules: BiomeRules): number {
  const distance = Math.hypot(x-cafe.x,z-cafe.z);
  if (distance<cafe.radius) {
    const shore=distance+smoothstep(26,38,distance)*(fbm(x/12,z/12,31,3)-.5)*6;
    const snowfield=rules.waterLevel+3.9+smoothstep(23,33,shore)*fbm(x/9,z/9,45,3)*3;
    return snowfield-(snowfield-rules.waterLevel+6)*smoothstep(33,cafe.radius,shore);
  }
  const nx = x / 86;
  const nz = z / 86;
  const rolling = fbm(nx, nz, rules.seed, 5);
  const detail = fbm(x / 18, z / 18, rules.seed + 3, 3);
  const mask = islandMask(x, z);
  const peak = Math.exp(-(((x - 18) ** 2 + (z + 8) ** 2) / 540));
  const meadow = 4.4 + rolling * 6.2 + detail * 1.4;
  const alpine = mountainRelief(x - 18, z + 8, rules.seed, peak * 38);
  const beach = smoothstep(0.08, 0.42, mask) * (1 - smoothstep(0.42, 0.72, mask));
  const land = meadow + alpine - beach * 2.6;
  const oceanFloor = rules.waterLevel - 6.2 - fbm(x / 40, z / 40, rules.seed + 17, 3) * 2.4;
  const islets =
    islet(x, z, 210, -160, 28, 7) +
    islet(x, z, -240, 190, 22, 5.5) +
    islet(x, z, 180, 230, 18, 4.8);
  return Math.max(oceanFloor * (1 - mask) + land * mask + islets, christmasHeight(x, z, rules));
}

export const CHRISTMAS_ISLAND = { x: 6, z: 158, radius: 36 };

export function christmasMask(x: number, z: number): number {
  const dist = Math.hypot(x - CHRISTMAS_ISLAND.x, z - CHRISTMAS_ISLAND.z);
  const wobble = (fbm(x / 28, z / 28, 77, 3) - 0.5) * 4;
  return 1 - smoothstep(CHRISTMAS_ISLAND.radius * 0.58 + wobble, CHRISTMAS_ISLAND.radius + wobble, dist);
}

function christmasHeight(x: number, z: number, rules: BiomeRules): number {
  const mask = christmasMask(x, z);
  if (mask <= 0) return rules.waterLevel - 8;
  const dist = Math.hypot(x - CHRISTMAS_ISLAND.x, z - CHRISTMAS_ISLAND.z);
  const drifts = fbm(x / 16, z / 16, rules.seed + 91, 4);
  const hill = Math.exp(-(dist * dist) / 420) * 4.2;
  const land = rules.waterLevel + 2.6 + drifts * 1.8 + hill;
  const ocean = rules.waterLevel - 5.2;
  return ocean * (1 - mask) + land * mask;
}

function localIsland(x: number, z: number, cx: number, cz: number, radius: number, peak: number, rules: BiomeRules): number {
  const dist = Math.hypot(x - cx, z - cz);
  const mask = 1 - smoothstep(radius * 0.62, radius, dist);
  const ocean = rules.waterLevel - 5.4;
  const land = rules.waterLevel + 2.4 + peak * Math.exp(-(dist * dist) / (radius * radius * 0.35));
  return ocean * (1 - mask) + land * mask;
}

export function baseHeight(x: number, z: number, rules: BiomeRules): number {
  const preset = rules.preset ?? "starter-island";
  if (preset === "middle-earth") return island?.grid.elevation(x,z) ?? rules.waterLevel;
  if (preset === "object-mall") return 5;
  if (preset === "archipelago") {
    return Math.max(
      localIsland(x, z, 0, 0, 42, 8, rules),
      localIsland(x, z, 78, 36, 30, 6, rules),
      localIsland(x, z, -64, 48, 26, 5, rules),
      localIsland(x, z, 36, -72, 34, 7, rules),
    );
  }
  if (preset === "alpine-valley") {
    const valley = Math.abs(x) / 38;
    const floor = rules.waterLevel + 2.2 + fbm(x / 30, z / 40, rules.seed, 4) * 2.4;
    const walls = Math.pow(Math.min(1.4, valley), 1.6) * 28;
    const ridge = Math.exp(-(((x - 46) ** 2) / 500)) * 16;
    return floor + walls + ridge;
  }
  if (preset === "calm-ocean") {
    const bar = Math.exp(-((x * x + z * z) / 280));
    return rules.waterLevel - 2.4 + bar * 5.4;
  }
  return islandHeight(x, z, rules);
}

export function chunkKey(chunkX: number, chunkZ: number): string {
  return `${chunkX},${chunkZ}`;
}

export function worldToChunk(x: number, z: number): { chunkX: number; chunkZ: number } {
  return {
    chunkX: Math.floor(x / CHUNK_SIZE),
    chunkZ: Math.floor(z / CHUNK_SIZE),
  };
}

// Existing saves use a 33-square height grid. Only fine cuts promote a
// touched chunk to 65-square. Paint always stays on the original grid.
const fineRes=CHUNK_RES*2;
export function heightResolution(delta?:TerrainChunkDelta){
  return delta?.heights?.length===(fineRes+1)**2 ? fineRes : CHUNK_RES;
}

export function carveRadius(level=1){
  const step=Number.isFinite(level)?Math.min(10,Math.max(1,Math.round(level))):1;
  return 6 * 2 ** ((1-step)/3);
}

export function vertexIndex(ix: number, iz: number,res=CHUNK_RES): number {
  return iz * (res + 1) + ix;
}

export function emptyHeights(): number[] {
  return new Array((CHUNK_RES + 1) * (CHUNK_RES + 1)).fill(0);
}

export function emptyPaint(): number[] {
  return new Array((CHUNK_RES + 1) * (CHUNK_RES + 1)).fill(0);
}

function sampleChunkDelta(delta: TerrainChunkDelta | undefined, localX: number, localZ: number): number {
  if (!delta?.heights) return 0;
  const res=heightResolution(delta);
  const gx = (localX / CHUNK_SIZE) * res;
  const gz = (localZ / CHUNK_SIZE) * res;
  const x0 = Math.max(0, Math.min(res - 1, Math.floor(gx)));
  const z0 = Math.max(0, Math.min(res - 1, Math.floor(gz)));
  const tx = gx - x0;
  const tz = gz - z0;
  const h00 = delta.heights[vertexIndex(x0, z0,res)] ?? 0;
  const h10 = delta.heights[vertexIndex(x0 + 1, z0,res)] ?? 0;
  const h01 = delta.heights[vertexIndex(x0, z0 + 1,res)] ?? 0;
  const h11 = delta.heights[vertexIndex(x0 + 1, z0 + 1,res)] ?? 0;
  const a = h00 + (h10 - h00) * tx;
  const b = h01 + (h11 - h01) * tx;
  return a + (b - a) * tz;
}

export function sampleDeltaHeight(
  deltas: Map<string, TerrainChunkDelta>,
  x: number,
  z: number,
): number {
  const { chunkX, chunkZ } = worldToChunk(x, z);
  const localX = x - chunkX * CHUNK_SIZE;
  const localZ = z - chunkZ * CHUNK_SIZE;
  const primary = sampleChunkDelta(deltas.get(chunkKey(chunkX, chunkZ)), localX, localZ);
  const onWest = Math.abs(localX) < 1e-6;
  const onSouth = Math.abs(localZ) < 1e-6;
  if (!onWest && !onSouth) return primary;
  let sum=primary;
  if (onWest) {
    sum+=sampleChunkDelta(deltas.get(chunkKey(chunkX - 1, chunkZ)), CHUNK_SIZE, localZ);
  }
  if (onSouth) {
    sum+=sampleChunkDelta(deltas.get(chunkKey(chunkX, chunkZ - 1)), localX, CHUNK_SIZE);
  }
  if (onWest && onSouth) {
    sum+=sampleChunkDelta(deltas.get(chunkKey(chunkX - 1, chunkZ - 1)), CHUNK_SIZE, CHUNK_SIZE);
  }
  return sum/(onWest && onSouth ? 4 : 2);
}

export function stitchChunkEdges(deltas: Map<string, TerrainChunkDelta>): void {
  for (const delta of deltas.values()) {
    if (!delta.heights) continue;
    const east = deltas.get(chunkKey(delta.chunkX + 1, delta.chunkZ));
    const north = deltas.get(chunkKey(delta.chunkX, delta.chunkZ + 1));
    const res=heightResolution(delta);
    for(const neighbor of [east,north]){
      if(!neighbor?.heights)continue;
      const other=heightResolution(neighbor),steps=Math.min(res,other);
      for(let i=0;i<=steps;i++){
        const u=i*res/steps,v=i*other/steps;
        const a=neighbor===east?vertexIndex(res,u,res):vertexIndex(u,res,res);
        const b=neighbor===east?vertexIndex(0,v,other):vertexIndex(v,0,other);
        const shared=(delta.heights[a]+neighbor.heights[b])*.5;
        delta.heights[a]=neighbor.heights[b]=shared;
      }
      if(res!==other){
        // Match the straight edge of the coarser neighbour on mixed grids.
        const high=res>other?delta.heights:neighbor.heights;
        const side=res>other?fineRes:0;
        const at=(i:number)=>neighbor===east?vertexIndex(side,i,fineRes):vertexIndex(i,side,fineRes);
        for(let i=1;i<fineRes;i+=2)high[at(i)]=(high[at(i-1)]+high[at(i+1)])*.5;
      }
    }
  }
}

export function sampleHeight(
  x: number,
  z: number,
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
): number {
  return baseHeight(x, z, rules) + (deltas.size ? sampleDeltaHeight(deltas, x, z) : 0);
}

export function samplePaint(
  x: number,
  z: number,
  deltas: Map<string, TerrainChunkDelta>,
): number {
  const { chunkX, chunkZ } = worldToChunk(x, z);
  const delta = deltas.get(chunkKey(chunkX, chunkZ));
  if (!delta?.paint) return 0;
  const localX = x - chunkX * CHUNK_SIZE;
  const localZ = z - chunkZ * CHUNK_SIZE;
  const ix = Math.max(0, Math.min(CHUNK_RES, Math.round((localX / CHUNK_SIZE) * CHUNK_RES)));
  const iz = Math.max(0, Math.min(CHUNK_RES, Math.round((localZ / CHUNK_SIZE) * CHUNK_RES)));
  return delta.paint[vertexIndex(ix, iz)] ?? 0;
}

export type BiomeName = "water" | "sand" | "grass" | "forest" | "alpine" | "snow" | "asphalt" | "rock";

export function biomeAt(
  x: number,
  z: number,
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
): { height: number; biome: BiomeName; paint: number } {
  const height = sampleHeight(x, z, rules, deltas);
  const paint = samplePaint(x, z, deltas);
  if (paint === 1) return { height, biome: "grass", paint };
  if (paint === 2) return { height, biome: "rock", paint };
  if (paint === 3) return { height, biome: "snow", paint };
  if (paint === 4) return { height, biome: "sand", paint };
  if (paint === 5) return { height, biome: "asphalt", paint };
  if (height < rules.waterLevel) return { height, biome: "water", paint };
  if ((rules.preset??"starter-island")==="starter-island" && Math.hypot(x-cafe.x,z-cafe.z)<cafe.radius)
    return {height,biome:"snow",paint};
  if (christmasMask(x, z) > 0.18) {
    if (height < rules.waterLevel + 1.7) return { height, biome: "sand", paint };
    return { height, biome: "snow", paint };
  }
  if (mordorCoverage(rules.preset, x, z) > 0.45) return { height, biome: "rock", paint };
  if (height < rules.waterLevel + 2.1) return { height, biome: "sand", paint };
  if (height >= rules.snowLine) return { height, biome: "snow", paint };
  if (height >= rules.treeLine) return { height, biome: "alpine", paint };
  const forestNoise = fbm(x / 40, z / 40, rules.seed + 200, 3);
  if (forestNoise > 0.52 && height > rules.waterLevel + 2) return { height, biome: "forest", paint };
  return { height, biome: "grass", paint };
}

export function canGrowTrees(height: number, rules: BiomeRules): boolean {
  return height >= rules.waterLevel + 1.4 && height < rules.treeLine;
}

export function paintKindFromIndex(index: number): PaintKind | null {
  if (index === 1) return "grass";
  if (index === 2) return "rock";
  if (index === 3) return "snow";
  if (index === 4) return "sand";
  if (index === 5) return "asphalt";
  return null;
}

export function ensureChunkDelta(
  deltas: Map<string, TerrainChunkDelta>,
  chunkX: number,
  chunkZ: number,
): TerrainChunkDelta {
  const key = chunkKey(chunkX, chunkZ);
  let delta = deltas.get(key);
  if (!delta) {
    delta = { chunkX, chunkZ, heights: emptyHeights(), paint: emptyPaint() };
    deltas.set(key, delta);
  }
  if (!delta.heights) delta.heights = emptyHeights();
  if (!delta.paint) delta.paint = emptyPaint();
  return delta;
}

export function sculptAt(
  deltas: Map<string, TerrainChunkDelta>,
  x: number,
  z: number,
  radius: number,
  amount: number,
  mode: "raise" | "lower" | "smooth",
  rules: BiomeRules,
): TerrainChunkDelta[] {
  const touched = new Map<string, TerrainChunkDelta>();
  const minCX = Math.floor((x - radius) / CHUNK_SIZE);
  const maxCX = Math.floor((x + radius) / CHUNK_SIZE);
  const minCZ = Math.floor((z - radius) / CHUNK_SIZE);
  const maxCZ = Math.floor((z + radius) / CHUNK_SIZE);
  for (let cz = minCZ; cz <= maxCZ; cz++) {
    for (let cx = minCX; cx <= maxCX; cx++) {
      const delta = ensureChunkDelta(deltas, cx, cz);
      if(radius<2.5 && heightResolution(delta)!==fineRes){
        const values=new Array<number>((fineRes+1)**2);
        for(let j=0;j<=fineRes;j++)for(let i=0;i<=fineRes;i++)
          values[vertexIndex(i,j,fineRes)]=sampleChunkDelta(delta,i*CHUNK_SIZE/fineRes,j*CHUNK_SIZE/fineRes);
        delta.heights=values;
      }
      const res=heightResolution(delta);
      const heights = delta.heights!;
      for (let iz = 0; iz <= res; iz++) {
        for (let ix = 0; ix <= res; ix++) {
          const wx = cx * CHUNK_SIZE + (ix / res) * CHUNK_SIZE;
          const wz = cz * CHUNK_SIZE + (iz / res) * CHUNK_SIZE;
          const dist = Math.hypot(wx - x, wz - z);
          if (dist > radius) continue;
          const falloff = 1 - dist / radius;
          const idx = vertexIndex(ix, iz,res);
          if (mode === "smooth") {
            const current = sampleHeight(wx, wz, rules, deltas);
            const avg =
              (sampleHeight(wx + 1.2, wz, rules, deltas) +
                sampleHeight(wx - 1.2, wz, rules, deltas) +
                sampleHeight(wx, wz + 1.2, rules, deltas) +
                sampleHeight(wx, wz - 1.2, rules, deltas)) /
              4;
            heights[idx] += (avg - current) * 0.45 * falloff;
          } else {
            heights[idx] += (mode === "raise" ? amount : -amount) * falloff;
          }
        }
      }
      touched.set(chunkKey(cx, cz), delta);
    }
  }
  stitchChunkEdges(deltas);
  return [...touched.values()];
}

export function paintAt(
  deltas: Map<string, TerrainChunkDelta>,
  x: number,
  z: number,
  radius: number,
  paintIndex: number,
): TerrainChunkDelta[] {
  const touched = new Map<string, TerrainChunkDelta>();
  const minCX = Math.floor((x - radius) / CHUNK_SIZE);
  const maxCX = Math.floor((x + radius) / CHUNK_SIZE);
  const minCZ = Math.floor((z - radius) / CHUNK_SIZE);
  const maxCZ = Math.floor((z + radius) / CHUNK_SIZE);
  for (let cz = minCZ; cz <= maxCZ; cz++) {
    for (let cx = minCX; cx <= maxCX; cx++) {
      const delta = ensureChunkDelta(deltas, cx, cz);
      const paint = delta.paint!;
      for (let iz = 0; iz <= CHUNK_RES; iz++) {
        for (let ix = 0; ix <= CHUNK_RES; ix++) {
          const wx = cx * CHUNK_SIZE + (ix / CHUNK_RES) * CHUNK_SIZE;
          const wz = cz * CHUNK_SIZE + (iz / CHUNK_RES) * CHUNK_SIZE;
          if (Math.hypot(wx - x, wz - z) > radius) continue;
          paint[vertexIndex(ix, iz)] = paintIndex;
        }
      }
      touched.set(chunkKey(cx, cz), delta);
    }
  }
  stitchChunkEdges(deltas);
  return [...touched.values()];
}

export function biomeColor(biome: BiomeName, height: number, rules: BiomeRules): [number, number, number] {
  switch (biome) {
    case "water":
      return [0.12, 0.32, 0.48];
    case "sand":
      return [0.76, 0.7, 0.46];
    case "grass":
      return [0.33, 0.55, 0.24];
    case "forest":
      return [0.18, 0.4, 0.18];
    case "alpine":
      return [0.45, 0.44, 0.4];
    case "snow":
      return [0.9, 0.93, 0.96];
    case "asphalt":
      return [0.22, 0.22, 0.24];
    case "rock":
      return [0.4, 0.38, 0.36];
    default: {
      const t = Math.max(0, Math.min(1, height / rules.snowLine));
      return [0.3 + t * 0.5, 0.45, 0.28];
    }
  }
}

// Use the same coastline as the rendered terrain, even while flying.
export function locationName(x:number,z:number,rules:BiomeRules,height:number) {
  if (rules.preset==="middle-earth") return "Middle-earth";
  if (rules.preset==="object-mall") return "Object Mall";
  if (rules.preset==="calm-ocean") return "Calm Ocean";
  if (height<=rules.waterLevel) return "Open Water";
  if (rules.preset==="alpine-valley") return "Alpine Valley";
  if (rules.preset==="archipelago") return "Archipelago";
  if (Math.hypot(x-cafe.x,z-cafe.z)<cafe.radius) return cafeName;
  if (christmasMask(x,z)>0) return "Christmas Island";
  if (islandMask(x,z)>0) return "Starter Island";
  return "Outer Islets";
}
