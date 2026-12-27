import {terrainRegions} from "../src/client/terrainMesh.ts";
import {beforeEach,afterEach,expect,it,vi} from "vitest";
import * as T from "three";
import {cafe,cafeDesigns,cafeLayout,cafeName,lane} from "../src/shared/cafe.ts";
import {biomeAt,locationName,sampleHeight,worldToChunk} from "../src/shared/terrain.ts";
import {WorldLibrary} from "../src/server/library.ts";
import {openWorld} from "../src/server/world.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {catalogModel} from "../src/client/catalogModels.ts";
import {laneDetail} from "../src/client/hollyLane.ts";

it("keeps the café landing and bending lane on dry snow separated from Christmas Island by water",()=>{
  const world=openWorld(createMemoryStore());
  const {biomeRules:rules,terrain}=world;
  const entry=world.landmarks.get("holly-lane")!;
  expect(entry.name).toBe(cafeName);
  expect(entry.position).toMatchObject({x:cafe.x,z:cafe.entryZ});
  for(let t=0;t<=37;t+=.5){
    const x=cafe.x+lane(t),z=cafe.entryZ+t;
    const {height,biome}=biomeAt(x,z,rules,terrain);
    expect(height).toBeGreaterThan(rules.waterLevel+2);
    expect(biome).toBe("snow");
    expect(locationName(x,z,rules,height)).toBe(cafeName);
    for(const piece of cafeLayout())expect(Math.hypot(piece.x-x,piece.z-z)).toBeGreaterThan(1.9);
  }
  expect(sampleHeight(55,158,rules,terrain)).toBeLessThan(rules.waterLevel);
  expect(world.landmarks.get("christmas")).toBeDefined();
});

it("upgrades a legacy island once and preserves moved, destroyed and deleted pieces on return",()=>{
  const db=createMemoryStore(),w=openWorld(db),library=new WorldLibrary(db,w);
  library.migrate();
  const old=w.getState();
  old.landmarks=old.landmarks.filter(m=>m.id!=="holly-lane");
  old.objects=old.objects.filter(o=>!o.id.startsWith("cafe-"));
  old.templates=old.templates.filter(t=>!t.id.startsWith("cafe-"));
  const keep=old.objects.map(o=>[o.id,{...o.position}] as const);
  w.restoreFromState(old);
  for(const [id,p] of keep)expect(w.objects.get(id)?.position).toEqual(p);
  const pieces=cafeLayout();
  expect([...w.objects.values()].filter(o=>o.id.startsWith("cafe-"))).toHaveLength(pieces.length);
  const point={x:115,y:10,z:157};
  w.moveObject(pieces[1].id,point);
  w.applyForce(pieces[0].id,{kind:"blast",force:999});
  w.deleteObject(pieces[3].id);
  const home=library.activeId;
  library.travel("object-mall",home);
  expect(w.landmarks.has("holly-lane")).toBe(false);
  for(const [id] of cafeDesigns)expect(w.objects.get("exhibit-"+id)?.templateId).toBe(id);
  library.travel("starter-island",library.activeId);
  expect(w.objects.get(pieces[0].id)?.props.destroyed).toBe(true);
  expect(w.objects.get(pieces[1].id)?.position).toEqual(point);
  expect(w.objects.has(pieces[3].id)).toBe(false);
});

beforeEach(()=>{
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})});
});
afterEach(()=>{vi.unstubAllGlobals();});

it("shares nine model buffers and switches detail without changing the other copies",()=>{
  for(const [id] of cafeDesigns){
    const root=catalogModel(id)!,copy=catalogModel(id)!;
    const body=root.children.find(m=>m instanceof T.Mesh && m.geometry.hasAttribute("warmth")) as T.Mesh;
    const original=body.geometry;
    expect(copy.children.some(m=>m instanceof T.Mesh && m.geometry===original)).toBe(true);
    expect(new T.Box3().setFromObject(root).isEmpty()).toBe(false);
    expect(root.children.some(m=>m instanceof T.Points)).toBe(true);
    laneDetail(root,32);
    expect(body.geometry.index!.count).toBeLessThan(original.index!.count);
    const middle=body.geometry;
    laneDetail(root,130);
    const far=body.geometry;
    for(const [g,next,cut] of [[original,middle,28],[middle,far,72]] as const){
      const target=g.attributes.collapseTo;
      expect(next.attributes.position).toBe(original.attributes.position);
      expect(next.index!.count).toBeLessThan(g.index!.count);
      const retained=Array.from(g.index!.array).filter(i=>target.getW(i)!==cut);
      expect(retained).toEqual(Array.from(next.index!.array));
    }
    laneDetail(root,32);
    expect(body.geometry).toBe(middle);
    laneDetail(root,10);
    expect(body.geometry).toBe(original);
    expect(root.children.length).toBeLessThan(9);
  }
});

it("keeps the entire village and shore streamed from both other islands",()=>{
  for(const [x,z] of [[0,8],[6,158],[-55,-40]]){
    const {chunkX,chunkZ}=worldToChunk(x,z);
    const regions=terrainRegions(chunkX,chunkZ,true);
    expect(terrainRegions(chunkX,chunkZ,false)).toEqual(regions.slice(0,1));
    let triangles=0;
    for(const p of cafeLayout()){
      const root=catalogModel(p.templateId)!;
      laneDetail(root,Math.hypot(p.x-x,p.z-z));
      const solid=root.children.find(c=>c instanceof T.Mesh && c.geometry.hasAttribute("warmth")) as T.Mesh;
      expect(solid.visible && root.visible && solid.geometry.index!.count>0).toBe(true);
      expect(root.children.some(c=>c instanceof T.Points && c.visible)).toBe(false);
      for(const c of root.children)if(c.visible && c instanceof T.Mesh)triangles+=c.geometry.index!.count/3;
    }
    expect(triangles).toBeLessThan(65000);
    for(const dx of [-cafe.radius,cafe.radius])for(const dz of [-cafe.radius,cafe.radius]){
      const {chunkX:i,chunkZ:j}=worldToChunk(cafe.x+dx,cafe.z+dz);
      expect(regions.some(([l,r,t,b])=>l<=i && i<=r && t<=j && j<=b)).toBe(true);
    }
  }
});

it("closes tree seams at each detail level, including cap rims and UV splits",()=>{
  for(const id of ["cafe-maple","cafe-elm","cafe-spruce"]){
    const root=catalogModel(id)!;
    const solid=root.children.find(c=>c instanceof T.Mesh && c.geometry.hasAttribute("warmth")) as T.Mesh;
    for(const distance of [160,40,0]){
      laneDetail(root,distance);
      const g=solid.geometry, pos=g.attributes.position, index=g.index!;
      const vertex=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i),pos.getZ(i)].join(","));
      const open=new Map<string,number>();
      for(let i=0;i<index.count;i+=3)for(let j=0;j<3;j++){
        const a=vertex[index.getX(i+j)],b=vertex[index.getX(i+(j+1)%3)];
        const edge=a<b?a+"|"+b:b+"|"+a;
        open.set(edge,(open.get(edge)??0)+(a<b?1:-1));
      }
      expect([...open.values()].every(n=>n===0),id+" at "+distance).toBe(true);
    }
  }
});
