import {expect,it,vi} from "vitest";
import * as T from "three";
import {buildDoor} from "../src/client/portal.ts";
import {PortalView,framePortal,renderWindow} from "../src/client/portalView.ts";
import {LocalPhysics} from "../src/client/localPhysics.ts";
import {WorldLibrary} from "../src/server/library.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {openWorld} from "../src/server/world.ts";
import type {WorldState} from "../src/shared/schema.ts";

it("keeps the portal corners fixed and shows parallax beyond them from both sides",()=>{
  const camera=new T.PerspectiveCamera(), spawn={x:3,y:5,z:8};
  const through=(x:number,z:number)=>{
    framePortal(camera,spawn,new T.Vector3(x,1.6,z));
    camera.updateMatrixWorld();
    const edge=new T.Vector3(3-1.13,5+3.63,8).project(camera);
    expect(edge.x).toBeCloseTo(1);
    expect(edge.y).toBeCloseTo(1);
    return new T.Vector3(3,6,16).project(camera).x;
  };
  expect(through(0,-2)).toBeCloseTo(0);
  expect(through(1,-2)).toBeCloseTo(through(-1,2));
  expect(through(1,-2)).toBeLessThan(through(-1,-2));
});

it("restores the headset framebuffer and XR flag even if the preview fails",()=>{
  const previous=new T.WebGLRenderTarget(), preview=new T.WebGLRenderTarget();
  const renderer={xr:{enabled:true},getRenderTarget:()=>previous,setRenderTarget:vi.fn(),
    render:()=>{expect(renderer.xr.enabled).toBe(false);throw new Error("lost");}};
  expect(()=>renderWindow(renderer as unknown as T.WebGLRenderer,preview,new T.Scene(),new T.Camera())).toThrow("lost");
  expect(renderer.xr.enabled).toBe(true);
  expect(renderer.setRenderTarget.mock.calls).toEqual([[preview],[previous]]);
});

it("repairs the original Christmas village once with the mall active and keeps later damage",()=>{
  const db=createMemoryStore(),world=openWorld(db),library=new WorldLibrary(db,world);
  library.migrate();
  const island=library.activeId;
  const mall=library.travel("object-mall",island);
  const catalog=library.exportCatalog();
  const record=catalog.worlds.find(w=>w.id===island)!;
  const save=JSON.parse(record.payload) as WorldState;
  delete save.christmasRepair50;
  const house=save.objects.find(o=>o.id==="xmas-cottage-1")!;
  house.position.x+=.34;
  Object.assign(house.props,{destroyed:true,hp:0,maxHp:444,brokenPosts:7,torchUntil:100,lean:.3,burning:true});
  const crate=save.objects.find(o=>o.templateId==="crate")!;
  crate.props.destroyed=true;
  save.destroyedVeg=["veg:pine:6.0,161.0","veg:pine:0.0,55.0"];
  save.objects=save.objects.filter(o=>o.id!=="xmas-tree");
  save.portalAway=["xmas-tree"];
  record.payload=JSON.stringify(save);
  expect(library.importCatalog(catalog)).toBe(true);
  expect(library.activeId).toBe(mall.worldId);
  const home=library.travel("starter-island",library.activeId);
  const restored=home.objects.find(o=>o.id===house.id)!;
  expect(restored.position).toEqual(house.position);
  expect(restored.props).toMatchObject({hp:5,destroyed:false,lean:0,burning:false});
  expect(restored.props.brokenPosts).toBeUndefined();
  expect(restored.props.torchUntil).toBeUndefined();
  expect(home.destroyedVeg).toEqual(["veg:pine:0.0,55.0"]);
  expect(world.objects.has("xmas-tree")).toBe(false);
  expect(world.objects.get(crate.id)?.props.destroyed).toBe(true);
  world.objects.get(house.id)!.props.destroyed=true;
  library.saveActive();
  expect(library.importCatalog(library.exportCatalog())).toBe(false);
  expect(world.objects.get(house.id)?.props.destroyed).toBe(true);
});

it("removes old visitor damage only on Christmas Island and preserves movement",()=>{
  const db=createMemoryStore(),world=openWorld(db);
  new WorldLibrary(db,world).migrate();
  const key="quest-local-physics-v1:starter-island";
  const position={x:6,y:7,z:159};
  const damage={destroyed:true,hp:0};
  const storage=new Map([[key,JSON.stringify([["xmas-tree",{position,damage}],
    ["veg:pine:7.0,156.0",{damage}],["veg:oak:3.0,60.0",{damage}]])]]);
  vi.stubGlobal("sessionStorage",{getItem:storage.get.bind(storage),setItem:storage.set.bind(storage)});
  try {
    const scene=new LocalPhysics().merge(world.getState());
    const tree=scene.objects.find(o=>o.id==="xmas-tree")!;
    expect(tree.position).toEqual(position);
    expect(tree.props.destroyed).not.toBe(true);
    expect(scene.destroyedVeg).toEqual(["veg:oak:3.0,60.0"]);
    storage.set(key,JSON.stringify([["xmas-tree",{damage}]]));
    expect(new LocalPhysics().merge(world.getState()).objects.find(o=>o.id==="xmas-tree")!.props.destroyed).toBe(true);
  } finally { vi.unstubAllGlobals(); }
});

it("builds and updates both destination scenes without changing the active library",()=>{
  const db=createMemoryStore(),world=openWorld(db),library=new WorldLibrary(db,world);
  library.migrate();
  const island=world.getState(),mall=library.travel("object-mall",library.activeId);
  const render=vi.fn(), trees=vi.fn(), model=vi.fn(()=>new T.Group());
  const renderer={xr:{enabled:true,isPresenting:true},getRenderTarget:()=>null,
    setRenderTarget:vi.fn(),render} as unknown as T.WebGLRenderer;
  const assets={sky:new T.Mesh(),keyLight:new T.DirectionalLight(),fillLight:new T.DirectionalLight(),hemi:new T.HemisphereLight(),
    terrain:new T.MeshBasicMaterial(),water:new T.MeshBasicMaterial(),model,trees};
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})});
  try {
    for (const [dest,state] of [["starter-island",island],["object-mall",mall]] as const) {
      const door=buildDoor(dest);
      const preview=new PortalView(door,state,assets);
      expect(door.view.value).toBeNull();
      render.mockClear();
      for (const time of [0,.01,.08]) preview.draw(renderer,new T.Vector3(0,1.6,-2),time,new T.Scene());
      expect(render).toHaveBeenCalledTimes(2);
      expect(door.view.value?.isTexture).toBe(true);
      expect(door.ready.value).toBe(1);
      preview.dispose();
      expect(door.view.value).toBeNull();
      expect(door.ready.value).toBe(0);
    }
    expect(model).toHaveBeenCalled();
    expect(trees).toHaveBeenCalledTimes(1);
    expect(library.activeId).toBe(mall.worldId);
  } finally {vi.unstubAllGlobals();}
});
