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
    const door=buildDoor("object-mall",true);
    expect(labels.mock.calls.map(c=>c[0])).toEqual(["Object Mall","WALK THROUGH"]);
    const bounds=new T.Box3().setFromObject(door.root);
    expect(bounds.max.y).toBeGreaterThan(3.8);
    expect(portalTarget("archipelago")).toBeNull();
  } finally {vi.unstubAllGlobals();}
});
