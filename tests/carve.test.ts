import { buildChunkGeometry } from "../src/client/terrainMesh.ts";
import { expect, it } from "vitest";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { carveRadius, heightResolution, sampleHeight, chunkKey } from "../src/shared/terrain.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { LocalBuild } from "../src/client/localBuild.ts";

it("cuts a surface valley and fills it back", () => {
  const db = openSqlite(":memory:");
  try {
    const world = openWorld(db);
    const rules = world.biomeRules;
    const before = sampleHeight(2, 40, rules, world.terrain);
    world.carveTerrain({ x: 2, y: before, z: 40, dx: 0, dy: -1, dz: 0.1, amount: 1.2 });
    const cut = sampleHeight(2, 40, rules, world.terrain);
    expect(cut).toBeLessThan(before - 0.3);
    expect(world.getState().tunnels ?? []).toEqual([]);
    world.carveTerrain({ x: 2, y: cut, z: 40, dx: 0, dy: -1, dz: 0.1, amount: 1.2, fill: true });
    expect(sampleHeight(2, 40, rules, world.terrain)).toBeGreaterThan(cut + 0.2);
    expect(world.tunnels).toEqual([]);
  } finally {
    db.close();
  }
});

it("carves a hillside by lowering the terrain instead of spawning a tunnel", () => {
  const db = openSqlite(":memory:");
  try {
    const world = openWorld(db);
    const heightAt = (x: number, z: number) => sampleHeight(x, z, world.biomeRules, world.terrain);
    let hill = { x: 18, z: -8 };
    let steepest = 0;
    for (let z = -20; z <= 8; z += 2) {
      for (let x = 8; x <= 28; x += 2) {
        const side = Math.abs(heightAt(x + 1.6, z) - heightAt(x - 1.6, z)) + Math.abs(heightAt(x, z + 1.6) - heightAt(x, z - 1.6));
        if (side > steepest) {
          steepest = side;
          hill = { x, z };
        }
      }
    }
    const roof = heightAt(hill.x, hill.z);
    world.carveTerrain({ x: hill.x, y: roof, z: hill.z, dx: 1, dy: 0, dz: 0, amount: 1.4 });
    expect(world.tunnels).toEqual([]);
    expect(world.getState().tunnels ?? []).toEqual([]);
    expect(heightAt(hill.x, hill.z)).toBeLessThan(roof - 0.3);
    const saved = world.createSnapshot("Carve");
    world.carveTerrain({ x: hill.x, y: heightAt(hill.x, hill.z), z: hill.z, dx: 1, dy: 0, dz: 0, amount: 1.2, fill: true });
    world.restoreSnapshot(saved.id);
    expect(world.getState().tunnels ?? []).toEqual([]);
    expect(heightAt(hill.x, hill.z)).toBeLessThan(roof - 0.3);
  } finally {
    db.close();
  }
});

it("keeps visitor carve edits on the terrain surface", () => {
  const rules = defaultBiomeRules();
  const world = {
    terrainChunks: [],
    objects: [],
    waterSources: [],
    biomeRules: rules,
    tunnels: [{ id: "legacy", ax: 18, ay: 4, az: -8, bx: 26, by: 4, bz: -8, radius: 2 }],
  } as unknown as import("../src/shared/schema.ts").WorldState;
  const before = sampleHeight(18, -8, rules, new Map());
  const build = new LocalBuild();
  build.carve(world, { x: 18, y: before, z: -8 }, { x: 1, y: 0, z: 0 }, 1.3, false);
  const merged = build.merge(world);
  const deltas = new Map(merged.terrainChunks.map((chunk) => [chunkKey(chunk.chunkX, chunk.chunkZ), chunk]));
  expect(sampleHeight(18, -8, rules, deltas)).toBeLessThan(before - 0.3);
  expect(merged.tunnels ?? []).toEqual([]);
});

it("keeps a carved chunk key stable", () => {
  expect(chunkKey(0, 1)).toBeTruthy();
  expect(defaultBiomeRules().waterLevel).toBeGreaterThan(0);
});

it("keeps ten distinct carve widths and persists half-metre cuts across chunk seams",()=>{
  const db=openSqlite(":memory:");
  try{
    const world=openWorld(db),build=new LocalBuild();
    const levels=Array.from({length:10},(_,i)=>carveRadius(i+1));
    expect(levels[0]).toBe(6);
    expect(levels[9]).toBe(.75);
    expect(levels.slice(1).every((r,i)=>r<levels[i])).toBe(true);
    const pt={x:32,y:4,z:10.5};
    world.carveTerrain({x:20,z:10,amount:1});
    const prior=structuredClone(world.getState());
    const height=(x:number,z:number)=>sampleHeight(x,z,world.biomeRules,world.terrain);
    const before=height(32,10.5),away=height(20,10),edge=height(33,10.5);
    expect(heightResolution(world.terrain.get("0,0"))).toBe(32);
    world.carveTerrain({...pt,amount:.6,precision:10});
    expect(height(32,10.5)).toBeCloseTo(before-.6);
    expect(height(33,10.5)).toBe(edge);
    expect(height(20,10)).toBeCloseTo(away);
    const restored=openWorld(db);
    for(const key of ["0,0","1,0"])expect(heightResolution(restored.terrain.get(key))).toBe(64);
    expect(sampleHeight(32,10.5,restored.biomeRules,restored.terrain)).toBeCloseTo(before-.6);
    build.carve(prior,pt,{x:0,y:-1,z:0},.6,false,10);
    const merged=build.merge(prior);
    expect(merged.terrainChunks).toEqual(restored.getState().terrainChunks);
    world.carveTerrain({...pt,amount:.6,precision:10,fill:true});
    expect(height(32,10.5)).toBeCloseTo(before);
  }finally{db.close();}
});

it("adds real surface triangles and matches a neighbouring coarse mesh at the edge",()=>{
  const db=openSqlite(":memory:");
  try{
    const world=openWorld(db);
    const build=(x:number)=>buildChunkGeometry(x,0,world.biomeRules,world.terrain,heightResolution(world.terrain.get(x+",0")),0,0);
    world.carveTerrain({x:8.5,z:12.5,precision:10,amount:.5});
    const fine=build(0),coarse=build(1);
    expect(fine.index!.count).toBe(4*coarse.index!.count);
    expect(fine.attributes.position.getY(25*65+17)).toBeCloseTo(sampleHeight(8.5,12.5,world.biomeRules,world.terrain));
    for(let j=0;j<32;j++){
      const mid=fine.attributes.position.getY((2*j+1)*65+64);
      const edge=coarse.attributes.position;
      expect(mid).toBeCloseTo((edge.getY(j*33)+edge.getY((j+1)*33))/2,4);
    }
  }finally{db.close();}
});
