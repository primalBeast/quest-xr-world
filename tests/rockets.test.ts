import {it,expect,vi} from "vitest";
import * as T from "three";
import {openWorld} from "../src/server/world.ts";
import {openSqlite} from "../src/server/sqlite.ts";
import {rockets} from "../src/client/rockets.ts";
import {frame,collapseField,syncPosts,walls} from "../src/client/collapse.ts";
import type {XrContext} from "../src/client/xr.ts";
import {unstable,cottageYaw} from "../src/shared/structure.ts";

it("applies distance falloff in one undoable blast and bounds vegetation damage",()=>{
  const db=openSqlite(":memory:");
  const world=openWorld(db);
  const point={x:300,y:2,z:300};
  const place=(dx:number)=>world.addObject({templateId:"granite-rock",position:{...point,x:300+dx}});
  const near=place(1),edge=place(3.5),outside=place(4.1);
  const hp=edge.props.hp;
  const id="veg:rock:300.0,300.0";
  const revision=world.revision;
  world.explode(point,[id,"veg:pine:1.0,1.0"],id);
  expect(world.revision).toBe(revision+1);
  expect(near.props.destroyed).toBe(true);
  expect(edge.props.hp).toBeLessThan(Number(hp));
  expect(edge.props.destroyed).toBe(false);
  expect(outside.props.hp).toBe(hp);
  expect(world.destroyedVeg.has(id)).toBe(true);
  expect(world.destroyedVeg.has("veg:pine:1.0,1.0")).toBe(false);
  world.undo();
  expect(world.objects.get(near.id)?.props.hp).toBe(hp);
  expect(world.destroyedVeg.has(id)).toBe(false);
  world.redo();
  expect(world.objects.get(near.id)?.props.destroyed).toBe(true);
  expect(world.destroyedVeg.has(id)).toBe(true);
  db.close();
});

it("saves a broken corner, then collapses a rotated cottage on loss of the adjacent post",()=>{
  const db=openSqlite(":memory:");
  let world=openWorld(db);
  const id="xmas-cottage-2";
  const o=world.objects.get(id)!;
  const angle=cottageYaw[2];
  function strike(x:number) {
    const point={x:o.position.x+x*Math.cos(angle)+1.7*Math.sin(angle),
      y:o.position.y+1,z:o.position.z+1.7*Math.cos(angle)-x*Math.sin(angle)};
    return world.applyForce(id,{point,kind:"blast",force:65});
  }
  expect(strike(-2.1).destroyed).toBe(false);
  world=openWorld(db);
  expect(world.objects.get(id)?.props.brokenPosts).toBe(4);
  expect(unstable(6)).toBe(false);
  expect(strike(2.1).destroyed).toBe(true);
  expect(world.objects.get(id)?.props.brokenPosts).toBe(12);
  world.restoreDestroyedObjects();
  expect(world.objects.get(id)?.props.brokenPosts).toBeUndefined();
  expect(world.objects.get(id)?.props.destroyed).toBe(false);
  db.close();
});

it("breaks the front supports of a cabin in a direct rocket hit",()=>{
  const db=openSqlite(":memory:");
  const world=openWorld(db);
  const cabin=world.addObject({templateId:"cabin",position:{x:300,y:0,z:200}});
  world.explode({x:300,y:1,z:201.8},[],cabin.id);
  expect(cabin.props.brokenPosts).toBe(12);
  expect(cabin.props.destroyed).toBe(true);
  db.close();
});

it("sweeps through thin geometry, explodes once at world coordinates and stops at terrain",()=>{
  const scene=new T.Scene();
  const explode=vi.fn(async()=>{});
  const effect=vi.fn();
  const sim=rockets({scene,explode,effect,getOrigin:()=>({x:90,z:-40}),groundY:()=>0} as unknown as XrContext);
  const wall=new T.Mesh(new T.BoxGeometry(4,4,.02),new T.MeshBasicMaterial());
  wall.position.z=-2;
  wall.userData.objectId="wall";
  wall.updateMatrixWorld();
  sim.fire(new T.Vector3(0,1,0),new T.Vector3(0,0,-1));
  for(let i=0;i<30;i++) sim.tick(.05,()=>[wall]);
  expect(explode).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({x:90,z:expect.closeTo(-41.99,3)}),"wall");
  sim.fire(new T.Vector3(0,1,0),new T.Vector3(0,-1,0));
  sim.tick(.05,()=>[]);
  expect(explode).toHaveBeenLastCalledWith(expect.objectContaining({y:expect.closeTo(0,0)}),null);
  expect(explode).toHaveBeenCalledTimes(2);
  expect(effect).toHaveBeenCalledTimes(2);
  expect(effect).toHaveBeenLastCalledWith("boom",expect.objectContaining({x:90,z:-40}));
  explode.mockClear();
  for (let i=0;i<42;i++) sim.fire(new T.Vector3(0,1,0),new T.Vector3(0,0,-1));
  for(let i=0;i<4;i++) sim.tick(.05,()=>[wall]);
  expect(explode).toHaveBeenCalledTimes(42);
  for (const [point] of explode.mock.calls as unknown as [T.Vector3][]) expect(point.x).toBe(90);
});

it("drops independent wall courses toward the unsupported side and clears rubble",()=>{
  const scene=new T.Scene(),root=new T.Group();
  frame(root);
  walls(root,new T.Mesh(new T.BoxGeometry(4.6,2.6,3.6),new T.MeshBasicMaterial()));
  syncPosts(root,12);
  expect(root.children.filter(o=>!o.visible)).toHaveLength(2);
  const sim=collapseField(scene);
  sim.drop(root,12,{x:0,z:0});
  expect(scene.children).toHaveLength(16);
  for(let i=0;i<20;i++) sim.tick(.02,{x:0,z:0},()=>0);
  expect(scene.children.reduce((z,o)=>z+o.position.z,0)).toBeGreaterThan(0);
  sim.tick(8,{x:0,z:0},()=>0);
  expect(scene.children).toHaveLength(0);
});

it("locates a cottage post after a two-hand rotation in three axes",()=>{
  const db=openSqlite(":memory:");
  try {
    const world=openWorld(db);
    const id="xmas-cottage-2";
    const pos={x:70,y:10,z:80};
    const q=new T.Quaternion().setFromEuler(new T.Euler(.45,.6,-.83));
    world.moveObject(id,pos,{x:q.x,y:q.y,z:q.z,w:q.w});
    const point=new T.Vector3(-2.1,1,1.7)
      .applyAxisAngle(new T.Vector3(0,1,0),cottageYaw[2]).applyQuaternion(q)
      .add(new T.Vector3(pos.x,pos.y,pos.z));
    world.applyForce(id,{point,kind:"blast",force:65});
    expect(world.objects.get(id)?.props.brokenPosts).toBe(4);
  } finally { db.close(); }
});

it("detonates on a moving shard before the object behind it and splits the debris once",()=>{
  const scene=new T.Scene(),debris=collapseField(scene),origin={x:300,z:-60};
  const piece=new T.Mesh(new T.BufferGeometry().setAttribute("position",
    new T.Float32BufferAttribute([-1,0,-2,1,0,-2,0,3,-2],3)),new T.MeshBasicMaterial());
  debris.drop(piece,0,origin);
  const wall=new T.Mesh(new T.BoxGeometry(4,4,.02),new T.MeshBasicMaterial());
  wall.position.z=-3;wall.userData.objectId="wall";wall.updateMatrixWorld();
  const explode=vi.fn(async()=>{});
  const sim=rockets({scene,debris,explode,effect:vi.fn(),getOrigin:()=>origin,groundY:()=>0} as unknown as XrContext);
  sim.fire(new T.Vector3(0,1,0),new T.Vector3(0,0,-1));
  sim.tick(.1,()=>[wall]);
  expect(explode).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({z:-62}),null);
  expect(debris.targets).toHaveLength(2);
});
