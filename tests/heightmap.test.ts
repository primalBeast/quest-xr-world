import { readFile } from "node:fs/promises";
import { expect,it } from "vitest";
import { deflateSync,crc32 } from "node:zlib";
import * as T from "three";
import { decodeHeightPNG,HeightGrid,installIsland,islandFolder,loadIsland,parseHydrology } from "../src/shared/heightmap.ts";
import { buildHydrology } from "../src/client/hydrology.ts";
import { islandFogDensity,IslandTerrain,tiles,tileIndices } from "../src/client/islandTerrain.ts";
import { openWorld } from "../src/server/world.ts";
import { WorldLibrary } from "../src/server/library.ts";
import { createMemoryStore } from "../src/server/store.ts";

function chunk(tag:string,data:Buffer){
  const buf=Buffer.alloc(12+data.length);
  buf.writeUInt32BE(data.length);buf.write(tag,4);data.copy(buf,8);
  buf.writeUInt32BE(crc32(buf.subarray(4,-4)),buf.length-4);
  return buf;
}
function fixture(){
  const header=Buffer.alloc(13);
  header.writeUInt32BE(2);header.writeUInt32BE(5,4);header[8]=16;
  // All five rows decode to [0x1234, 0x12ff]. The low byte distinguishes heights.
  const raw=deflateSync(Buffer.from([
    0,18,52,18,255, 1,18,52,0,203, 2,0,0,0,0,
    3,9,26,0,102, 4,0,0,0,0
  ]));
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",header),
    chunk("IDAT",raw.subarray(0,5)),chunk("IDAT",raw.subarray(5)),chunk("IEND",Buffer.alloc(0))]);
}
const read=async(file:string)=>file.endsWith(".png")?fixture():Buffer.from(JSON.stringify(
  file==="metadata.json"?{worldSizeMeters:6144,minElevationMeters:-60,maxElevationMeters:920,seaLevelMeters:0}:
  file==="landmarks.json"?[{name:"Pass",position:[3,10,-5],cameraPosition:[1,2,3],lookAt:[3,10,-5]}]:
  {rivers:[],lakes:[]}));

it("keeps nearby Middle-earth ground clearer than distant haze",()=>{
  const density=islandFogDensity(.0065,24576);
  const near=Math.exp(-((density*80)**2));
  const far=Math.exp(-((density*8000)**2));
  expect(near).toBeGreaterThan(.98);
  expect(far).toBeLessThan(near);
  expect(far).toBeGreaterThan(.7);
});

it.each([0,.003,.018,.04])("scales capped island fog for weather density %s",fogDensity=>{
  const base=Math.min(.00045,.00013+fogDensity*.012);
  expect(islandFogDensity(fogDensity,24576)).toBe(base*(6144/24576));
  expect(islandFogDensity(fogDensity,6144)).toBe(base);
  expect(islandFogDensity(fogDensity,3072)).toBe(base);
  expect(islandFogDensity(fogDensity)).toBe(base);
});

it("loads the Middle-earth heightmap, hydrology and landmarks",async()=>{
  const {grid,water,landmarks}=await loadIsland(name=>readFile("public"+islandFolder+name));
  expect(grid).toMatchObject({size:24576,width:4096,height:4096,min:-80,max:1400});
  expect(water.rivers).toHaveLength(44);
  expect(water.lakes).toHaveLength(6); // five baked lakes plus the millpond
  expect(landmarks.map(m=>m.name)).toEqual(expect.arrayContaining(["The Shire","Rivendell"]));
});

it("decodes all PNG filters, split IDAT and full precision without canvas",()=>{
  expect([...decodeHeightPNG(fixture()).samples]).toEqual(Array(5).fill([4660,4863]).flat());
  const wrong=fixture();wrong[24]=8;
  expect(()=>decodeHeightPNG(wrong)).toThrow();
  expect(()=>decodeHeightPNG(fixture().subarray(0,-3))).toThrow();
});
it("reads four neighbours north first, handles edges and reuses the normal output",()=>{
  const g=new HeightGrid(2,2,new Uint16Array([0,1,65534,65535]),6144,-60,920,0);
  expect(g.elevation(-3072,-3072)).toBe(-60);
  expect(g.elevation(3072,3072)).toBeCloseTo(920);
  expect(g.elevation(0,0)).toBeCloseTo(430);
  expect(g.elevation(3072,-3072)).toBeCloseTo(-60+980/65535,9);
  expect(g.elevation(4000,0)).toBe(-60);
  const n=new T.Vector3();
  expect(g.normal(0,0,n)).toBe(n);
  expect(n.length()).toBeCloseTo(1);
  expect(n.z).toBeLessThan(0);
  expect(n.y).toBeGreaterThan(0);
});
it("loads the baker contract, separates edits from Starter Island and restores them",async()=>{
  await expect(loadIsland(async()=>{throw Error("missing")})).rejects.toThrow("missing");
  const data=await loadIsland(read);
  expect(data.landmarks[1].camera).toEqual({x:1,y:2,z:3});
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db),lib=new WorldLibrary(db,world);
  lib.migrate();
  const other=lib.preview(lib.activeId);
  const home=lib.list().find(world=>world.preset==="starter-island")!.id;
  const original=lib.preview(home).objects.length;
  expect(lib.activeId).toBe(other.worldId);
  expect(other.biomeRules.preset).toBe("middle-earth");
  expect(other.objects).toEqual([]);
  expect(other.landmarks[0].position.x).toBe(3);
  world.sculptTerrain(3,-5,6,1,"raise");
  expect(world.undo().terrainChunks).toHaveLength(0);
  expect(world.redo().terrainChunks.length).toBeGreaterThan(0);
  const snapshot=world.createSnapshot("island");
  lib.saveActive();
  expect(lib.travel("starter-island",other.worldId!).objects).toHaveLength(original);
  expect(()=>lib.restoreSnapshot(snapshot.id,false)).toThrow();
  expect(lib.activeId).toBe(home);
  expect(lib.restoreSnapshot(snapshot.id).terrainChunks.length).toBeGreaterThan(0);
  expect(lib.activeId).toBe(other.worldId);
  expect(lib.preview(home).objects).toHaveLength(original);
});
it("covers the island with balanced LOD leaves and identical used vertices along every join",()=>{
  for(const [x,z] of [[0,0],[133,-476],[3050,400]]){
    const leaves=tiles(6144,x,z);
    expect(new Set(leaves.map(t=>t.size)).size).toBeGreaterThanOrEqual(6);
    expect(leaves.reduce((sum,t)=>sum+t.size*t.size,0)).toBe(6144**2);
    const edges=new Map<string,number>();
    for(const t of leaves){
      const indices=tileIndices(t.mask);
      const vertex=(i:number)=>(t.x+(i%25)*t.size/24)+","+(t.z+Math.floor(i/25)*t.size/24);
      for(let k=0;k<indices.length;k+=3){
        const a=indices[k],b=indices[k+1],c=indices[k+2];
        if(a===b || b===c || c===a)continue;
        for(let j=0;j<3;j++){
          const u=indices[k+j],v=indices[k+(j+1)%3];
          if(!((u%25===v%25 && u%25%24===0) || (Math.floor(u/25)===Math.floor(v/25) && Math.floor(u/25)%24===0)))continue;
          const key=vertex(Math.min(u,v))+" "+vertex(Math.max(u,v));
          edges.set(key,(edges.get(key)??0)+1);
        }
      }
    }
    let unmatched=0;
    for(const [key,count] of edges){
      const [x1,z1,x2,z2]=key.split(/[ ,]/).map(Number);
      const coast=x1===x2 && Math.abs(x1)===3072 || z1===z2 && Math.abs(z1)===3072;
      if(count!==(coast?1:2))unmatched++;
    }
    expect(unmatched).toBe(0);
  }
});
it("recycles geometry after crossing rings",async()=>{
  const terrain=new IslandTerrain((await loadIsland(read)).grid,new T.MeshBasicMaterial());
  terrain.update(-1024,0,new Map());
  const ids=new Set(terrain.group.children.map(m=>(m as T.Mesh).geometry.uuid));
  terrain.update(1024,0,new Map());
  expect(terrain.group.children.every(m=>ids.has((m as T.Mesh).geometry.uuid))).toBe(true);
});
it("batches width-varying river strips with solved lakes and excludes holes",()=>{
  const water=buildHydrology(parseHydrology({
    rivers:[{points:[[0,20,0,4],{x:10,y:10,z:0,width:2}]}],
    lakes:[{y:8,rings:[[[10,0],[30,0],[30,20],[10,20],[10,0]],[[15,5],[20,5],[20,10],[15,10]]]}]
  }));
  expect(water.geometry.index!.count).toBe(30);
  expect(water.level(5,0,0)).toBeCloseTo(15);
  expect(water.level(5,2,0)).toBe(0);
  expect(water.level(21,8,0)).toBeCloseTo(8);
  expect(water.level(17,7,0)).toBe(0);
});
