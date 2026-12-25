import {expect,it,vi} from "vitest";
import * as T from "three";
import {cafe,cafeDesigns,cafeLayout,cafeName,lane} from "../src/shared/cafe.ts";
import {biomeAt,locationName,sampleHeight} from "../src/shared/terrain.ts";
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

it("shares nine model buffers and switches detail without changing the other copies",()=>{
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})});
  try {
    for(const [id] of cafeDesigns){
      const root=catalogModel(id)!,copy=catalogModel(id)!;
      const body=root.children.find(m=>m instanceof T.Mesh && m.geometry.hasAttribute("warmth")) as T.Mesh;
      const original=body.geometry;
      expect(copy.children.some(m=>m instanceof T.Mesh && m.geometry===original)).toBe(true);
      expect(new T.Box3().setFromObject(root).isEmpty()).toBe(false);
      expect(root.children.some(m=>m instanceof T.Points)).toBe(true);
      laneDetail(root,32);
      expect(body.geometry.index!.count).toBeLessThan(original.index!.count);
      laneDetail(root,10);
      expect(body.geometry).toBe(original);
      expect(root.children.length).toBeLessThan(9);
    }
  } finally {vi.unstubAllGlobals();}
});
