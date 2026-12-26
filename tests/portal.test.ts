import {PlayTravel} from "../src/client/playTravel.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {expect,it,vi} from "vitest";
import * as T from "three";
import {WorldLibrary} from "../src/server/library.ts";
import {openWorld} from "../src/server/world.ts";
import {openSqlite} from "../src/server/sqlite.ts";
import {enteredDoor,inApproach,portalId,portalTarget} from "../src/shared/portal.ts";
import {sampleHeight} from "../src/shared/terrain.ts";
import {buildDoor} from "../src/client/portal.ts";

it("clears the approaches in legacy saves once and preserves player edits on return",()=>{
  const db=openSqlite(":memory:");
  const w=openWorld(db);
  const library=new WorldLibrary(db,w);
  const spawn=w.landmarks.get("spawn")!.position;
  const rock=[...w.objects.values()].find(o=>o.name==="Shore Rock")!;
  const before=structuredClone(rock);
  const crate=w.addObject({templateId:"crate",position:{...spawn,y:spawn.y+.4}});
  const far=w.addObject({templateId:"oak-tree",position:{x:-15,y:5,z:44}});
  library.migrate();
  const island=library.activeId;
  const gate=w.landmarks.get(portalId)!.position;
  expect(enteredDoor(spawn,gate)).toBe(false);
  expect(enteredDoor(gate,gate)).toBe(true);
  expect(enteredDoor({...gate,y:gate.y+5},gate)).toBe(false);
  expect(enteredDoor({...gate,x:gate.x+1,z:gate.z-1},gate)).toBe(false);
  expect(inApproach(before.position.x,before.position.z,gate,1.35)).toBe(true);
  expect(inApproach(rock.position.x,rock.position.z,gate,1.35)).toBe(false);
  expect(inApproach(crate.position.x,crate.position.z,gate,.8)).toBe(false);
  expect(crate.position.y-sampleHeight(crate.position.x,crate.position.z,w.biomeRules,w.terrain)).toBeCloseTo(.4);
  expect(far.position).toEqual({x:-15,y:5,z:44});
  const moved={...rock.position};
  const mall=library.travel("object-mall",island);
  expect(mall.biomeRules.preset).toBe("object-mall");
  expect(portalTarget(mall.biomeRules.preset)).toBe("starter-island");
  expect(()=>library.travel("object-mall",island)).toThrow("World changed");
  expect(library.list()).toHaveLength(2);
  const entrance=w.landmarks.get(portalId)!.position;
  expect(entrance).toEqual({x:3,y:5,z:11});
  for(let z=8;z<20;z+=.25) expect(enteredDoor({x:0,y:5,z},entrance)).toBe(false);
  const original=w.objects.get("exhibit-oak-tree")!;
  expect(original.position).toEqual({x:7,y:5,z:15});
  w.moveObject(original.id,{x:10,y:5,z:22});
  const updated=w.revision;
  const back=library.travel("starter-island",mall.worldId!);
  expect(back.revision).toBeGreaterThan(updated);
  expect(back.worldId).toBe(island);
  expect(w.objects.get(rock.id)?.position).toEqual(moved);
  const again=library.travel("object-mall",island);
  expect(again.worldId).toBe(mall.worldId);
  expect(w.objects.get(original.id)?.position).toEqual({x:10,y:5,z:22});
  expect(library.list()).toHaveLength(2);
  db.close();
});

it("builds a two-sided labelled arch and keeps other presets free of portals",()=>{
  const labels=vi.fn();
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText:labels})})});
  try {
    const door=buildDoor("object-mall");
    expect(labels.mock.calls.map(c=>c[0])).toEqual(["Object Mall","WALK THROUGH"]);
    const bounds=new T.Box3().setFromObject(door.root);
    expect(bounds.max.y).toBeGreaterThan(3.8);
    expect(portalTarget("archipelago")).toBeNull();
  } finally {vi.unstubAllGlobals();}
});

it("moves both grips with their identities, edits and damage intact, including on first visit",()=>{
  const db=openSqlite(":memory:");
  const world=openWorld(db),library=new WorldLibrary(db,world);
  library.migrate();
  const from=library.activeId;
  const a=world.addObject({templateId:"crate",name:"Old chest",position:{x:0,y:6,z:4},scale:{x:2,y:1,z:1},props:{hp:1,maxHp:2}});
  const b=world.addObject({templateId:"custom_composite",position:{x:3,y:7,z:8},props:{parts:[{shape:"box",color:"#abcd01"}]}});
  const grip=(id:string,x:number)=>({id,rotation:{x:0,y:1,z:0,w:0},offset:{x,y:2,z:4}});
  const pair=[grip(a.id,-1),grip(b.id,1)];
  for(const bad of [[pair[0],pair[0]],[pair[0],grip("missing",1)],pair.concat(pair),[grip(a.id,Infinity)]]) {
    expect(()=>library.travel("object-mall",from,bad)).toThrow();
    expect(library.activeId).toBe(from);
    expect(library.list()).toHaveLength(1);
    expect(world.objects.has(a.id)&&world.objects.has(b.id)).toBe(true);
  }
  const mall=library.travel("object-mall",from,pair);
  expect(library.preview(from).objects.some(o=>o.id===a.id||o.id===b.id)).toBe(false);
  expect(world.objects.get(a.id)).toMatchObject({position:{x:-1,y:7,z:12},rotation:pair[0].rotation,scale:a.scale,props:{hp:1,maxHp:2}});
  expect(world.objects.get(b.id)?.props.parts).toEqual(b.props.parts);
  world.moveObject(a.id,{x:18,y:5,z:20},pair[0].rotation);
  library.saveActive();
  const restored=openWorld(db),again=new WorldLibrary(db,restored);
  again.migrate();
  expect(restored.objects.get(a.id)?.position).toEqual({x:18,y:5,z:20});
  again.travel("starter-island",mall.worldId!,[pair[1]]);
  expect(restored.objects.has(a.id)).toBe(false);
  expect(restored.objects.get(b.id)?.props.parts).toEqual(b.props.parts);
  expect(again.preview(mall.worldId!).objects.some(o=>o.id===b.id)).toBe(false);
  db.close();
});

it("keeps absent mall exhibits, procedural trees and village decorations from respawning",()=>{
  const db=openSqlite(":memory:");
  const world=openWorld(db),library=new WorldLibrary(db,world);
  library.migrate();
  const island=library.activeId;
  const grip=(id:string)=>({id,rotation:{x:0,y:0,z:0,w:1},offset:{x:0,y:2,z:3}});
  const pine=grip("veg:pine:20.0,33.0"),house=grip("xmas-cottage-1"),deer=grip("exhibit-starlight-stag");
  const mall=library.travel("object-mall",island,[pine,house]).worldId!;
  expect(world.objects.get(pine.id)?.templateId).toBe("pine-tree");
  expect(world.objects.get(house.id)?.props.decor).toBe(true);
  library.travel("starter-island",mall,[deer]);
  world.repairStarterIsland();
  expect(world.objects.has(house.id)).toBe(false);
  expect(world.portalAway.has(pine.id)).toBe(true);
  expect(world.objects.has(deer.id)).toBe(true);
  library.open(mall);
  expect(world.objects.has(deer.id)).toBe(false);
  library.travel("starter-island",mall,[pine,house]);
  expect(world.portalAway.has(pine.id)).toBe(false);
  expect(world.objects.has(house.id)).toBe(true);
  library.travel("object-mall",island,[deer]);
  expect(world.objects.has(deer.id)).toBe(true);
  expect(world.objects.has(house.id)).toBe(false);
  db.close();
});

it("lets a visitor travel both ways with grips without changing the shared world",async()=>{
  const db=createMemoryStore(), world=openWorld(db), library=new WorldLibrary(db,world);
  library.migrate();
  const island=world.getState();
  const play=new PlayTravel();
  const load=vi.fn(async()=>{
    const scratch=createMemoryStore(), engine=openWorld(scratch);
    const presets=new WorldLibrary(scratch,engine);
    presets.migrate();
    return presets.travel("object-mall",presets.activeId);
  });
  const crate=island.objects.find(o=>o.templateId==="crate")!;
  const grip={id:crate.id,offset:{x:1,y:2,z:3},rotation:crate.rotation};
  await expect(play.visit(island,"object-mall",[grip,{...grip,id:"missing"}],load)).rejects.toThrow();
  expect(play.active).toBe(false);
  const mall=await play.visit(island,"object-mall",[grip],load);
  expect(mall.objects.find(o=>o.id===crate.id)?.position).toEqual({x:1,y:7,z:11});
  const home=await play.visit(mall,"starter-island",[],load);
  expect(home.objects.some(o=>o.id===crate.id)).toBe(false);
  const again=await play.visit(home,"object-mall",[],load);
  const back=await play.visit(again,"starter-island",[grip],load);
  expect(back.objects.filter(o=>o.id===crate.id)).toHaveLength(1);
  expect(back.portalAway).not.toContain(crate.id);
  expect(load).toHaveBeenCalledTimes(2);
  expect(library.activeId).toBe(island.worldId);
  expect(world.objects.get(crate.id)).toEqual(crate);
});
