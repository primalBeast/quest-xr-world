import * as T from "three";
import {expect,it,vi} from "vitest";
import {WorldLibrary} from "../src/server/library.ts";
import {openSqlite} from "../src/server/sqlite.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {openWorld} from "../src/server/world.ts";
import {catalog, design, shelves} from "../src/shared/catalog.ts";
import {sampleHeight} from "../src/shared/terrain.ts";
import {catalogModel, modelTicks} from "../src/client/catalogModels.ts";
import {arcade, syncArcade} from "../src/client/mall.ts";
import {isMallDisplay} from "../src/shared/mallGrab.ts";

it("shares designs, never damage or placements, across all presets and a catalog reload",()=>{
  const db=openSqlite(":memory:");
  const world=openWorld(db);
  const library=new WorldLibrary(db,world);
  library.migrate();
  const starter=library.activeId;
  const original=structuredClone(world.objects.get("xmas-tree"));
  const position={x:1,y:7,z:8};
  world.addObject({templateId:"custom_composite",name:"Copper Elf",position,props:{parts:[{shape:"box",color:"#bd8764"}]}});
  world.registerOrUpgradeTemplate(design("keepsake","Keepsake"));
  const mall=library.create("Arcade","object-mall");
  expect(world.worldId).toBe(mall.id);
  expect(world.worldName).toBe("Arcade");
  expect(()=>world.undo()).toThrow("Nothing to undo");
  const recipe=[...world.templates.values()].find(t=>t.name==="Copper Elf")!;
  expect(recipe.parts?.[0].color).toBe("#bd8764");
  expect(world.objects.has("exhibit-keepsake")).toBe(true);
  expect(world.objects.size).toBe(catalog.length-1+2);
  expect(world.objects.has("exhibit-custom_composite")).toBe(false);
  for(const o of world.objects.values()){
    expect(sampleHeight(o.position.x,o.position.z,world.biomeRules,world.terrain)).toBe(o.position.y);
  }
  const display=world.objects.get("exhibit-festival-fir")!;
  const copy=world.cloneMallExhibit("exhibit-festival-fir");
  expect(copy.id).not.toBe("exhibit-festival-fir");
  expect(copy.templateId).toBe("festival-fir");
  expect(world.objects.get("exhibit-festival-fir")?.position).toEqual(display.position);
  expect(world.objects.has(copy.id)).toBe(true);
  world.moveObject("exhibit-festival-fir",position);
  world.applyForce("exhibit-festival-fir",{kind:"blast",force:900});
  expect(world.objects.get("exhibit-festival-fir")?.props.destroyed).toBe(true);
  for (const preset of ["archipelago","calm-ocean","alpine-valley","starter-island"]) {
    const card=library.create("New "+preset,preset);
    expect(world.worldId).toBe(card.id);
    expect(world.objects.has("exhibit-festival-fir")).toBe(false);
    for(const id of ["festival-fir","lodge-2","starlight-stag","starlight-rowan",recipe.id,"keepsake"]) {
      const copy=world.addObject({templateId:id,position});
      expect(copy.props.destroyed).toBe(false);
      expect(copy.position).toEqual(position);
    }
  }
  library.open(starter);
  expect(world.objects.get("xmas-tree")).toEqual(original);
  library.open(mall.id);
  const store=createMemoryStore();
  const reopened=openWorld(store);
  new WorldLibrary(store,reopened).importCatalog(library.exportCatalog());
  expect(reopened.worldId).toBe(mall.id);
  expect(reopened.objects.get("exhibit-festival-fir")?.position).toEqual(position);
  expect(reopened.objects.get("exhibit-festival-fir")?.props.destroyed).toBe(true);
  expect(reopened.templates.get(recipe.id)).toEqual(recipe);
  db.close();
});

it("builds independent animated models and a labelled arcade for every department",()=>{
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({
    fillRect(){},strokeRect(){},fillText(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},ellipse(){},fill(){},
    createLinearGradient:()=>({addColorStop(){}})
  })})});
  const loader=vi.spyOn(T.TextureLoader.prototype,"load").mockReturnValue(new T.Texture());
  try {
    const state=openWorld(createMemoryStore()).getState();
    state.biomeRules.preset="object-mall";
    syncArcade(state);
    expect(arcade.children.length).toBeGreaterThan(catalog.length);
    expect(shelves(catalog).flatMap(g=>g.items)).toHaveLength(catalog.length-1);
    for(const t of catalog.filter(t=>/^(display-|booth-|worker-|lodge-|campfire|festival-fir|village-lamp)/.test(t.id))) {
      const a=catalogModel(t.id)!, b=catalogModel(t.id)!;
      expect(a).toBeTruthy();
      expect(a.children[0]).not.toBe(b.children[0]);
      modelTicks.get(a)?.(.016,1,2,3);
      expect(new T.Box3().setFromObject(a).isEmpty()).toBe(false);
    }
    state.biomeRules.preset="archipelago";
    syncArcade(state);
    expect(arcade.children).toHaveLength(0);
  } finally {loader.mockRestore();vi.unstubAllGlobals();}
});

it("clones only original mall display ids",()=>{
  expect(isMallDisplay("exhibit-oak-tree","object-mall")).toBe(true);
  expect(isMallDisplay("local-mall-abc","object-mall")).toBe(false);
  expect(isMallDisplay("exhibit-oak-tree","starter-island")).toBe(false);
});
