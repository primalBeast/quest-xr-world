import { expect, it, vi } from "vitest";
import * as T from "three";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { applyPhysicalForce,readPhysics } from "../src/shared/physics.ts";
import { LocalBuild,localObject } from "../src/client/localBuild.ts";
import { LocalPhysics } from "../src/client/localPhysics.ts";
import { greyAlien } from "../src/client/greyAlien.ts";
import { collapseField } from "../src/client/debris.ts";
import { Flight,nearbySolids } from "../src/client/gravity.ts";

it("makes every seeded object break within five regular hits, including old saves",()=>{
  const db=openSqlite(":memory:");
  try{
    for(const object of openWorld(db).getState().objects){
      const {maxHp}=readPhysics(object);
      expect(maxHp).toBeGreaterThanOrEqual(1);
      expect(maxHp).toBeLessThanOrEqual(5);
      for(let i=1;i<=maxHp;i++){
        const result=applyPhysicalForce(object,{kind:"heat",force:48});
        expect(result.body.hp).toBe(maxHp-i);
        expect(result.destroyed).toBe(i===maxHp);
      }
    }
    const cabin=localObject("cabin","House",{x:0,y:0,z:0});
    Object.assign(cabin.props,{hp:42,maxHp:86});
    expect(readPhysics(cabin)).toMatchObject({hp:3,maxHp:5});
  }finally{db.close();}
});

it("keeps damage on a locally placed visitor alien across refreshes",()=>{
  const db=openSqlite(":memory:");
  try{
    const shared=openWorld(db).getState();
    const build=new LocalBuild(),damage=new LocalPhysics(false);
    const actor=localObject("village-grey","Grey Alien",{x:1,y:2,z:3});
    build.place(actor);
    const refresh=()=>damage.merge(build.merge(shared));
    for(const hp of [1,0]){
      damage.hit(refresh(),actor.id,{kind:"blast",force:65});
      expect(refresh().objects.find(o=>o.id===actor.id)?.props).toMatchObject({hp,destroyed:!hp});
    }
    expect(actor.props.destroyed).toBe(false);
    expect(shared.objects.some(o=>o.id===actor.id)).toBe(false);
  }finally{db.close();}
});

it("registers a direct rocket hit on a roaming alien far from its saved anchor",()=>{
  const db=openSqlite(":memory:");
  try{
    const world=openWorld(db);
    const actor=world.addObject({templateId:"village-grey",position:{x:80,y:5,z:100}});
    world.explode({x:110,y:6,z:120},[],actor.id);
    expect(actor.props).toMatchObject({hp:0,destroyed:true});
  }finally{db.close();}
});

it("uses animated alien meshes, tumbles and fades them without altering the original",()=>{
  const scene=new T.Scene(),sim=collapseField(scene),alien=greyAlien();
  alien.position.set(3,4,5);
  const sources=new Set<T.BufferGeometry>();
  alien.traverse(o=>{if(o instanceof T.Mesh)sources.add(o.geometry);});
  sim.drop(alien,0,{x:80,z:20});
  expect(scene.children.length).toBeGreaterThan(6);
  const first=scene.children[0],mesh=first.children[0] as T.Mesh<T.BufferGeometry,T.Material>;
  expect(sources.has(mesh.geometry)).toBe(true);
  const q=first.quaternion.clone();
  sim.tick(.05,{x:80,z:20},()=>0);
  expect(first.quaternion.equals(q)).toBe(false);
  for(let i=0;i<130;i++)sim.tick(.05,{x:80,z:20},()=>0);
  expect(mesh.material.opacity).toBeLessThan(1);
  expect(mesh.material.opacity).toBeGreaterThan(0);
  sim.tick(2,{x:80,z:20},()=>0);
  expect(scene.children).toHaveLength(0);
});

it("breaks a single rock into fragments from the original surface",()=>{
  const scene=new T.Scene(),sim=collapseField(scene);
  const rock=new T.Mesh(new T.DodecahedronGeometry(.9),new T.MeshStandardMaterial());
  sim.drop(rock,0,{x:0,z:0});
  expect(scene.children.length).toBeGreaterThan(2);
  const counts=scene.children.map(o=>(o.children[0] as T.Mesh).geometry.attributes.position.count);
  expect(counts.reduce((a,b)=>a+b,0)).toBe(rock.geometry.attributes.position.count);
  sim.clear();
});

const V=T.Vector3;
const bounds=new T.Box3(new V(-.5,0,-.5),new V(.5,1,.5));
it.each([18,1.25])("supports a rotated object released at height %s on another object",height=>{
  const group=new T.Group(),support=new T.Mesh(new T.BoxGeometry(2,2,2),new T.MeshBasicMaterial());
  support.position.y=1;
  support.userData.objectId="support";
  group.add(support);
  group.updateMatrixWorld();
  const f=new Flight(new V(81.2,height,-70),new T.Quaternion().setFromAxisAngle(new V(0,1,0),.5),null,bounds);
  let done=false;
  for(let i=0;i<400 && !done;i++){
    const solids=nearbySolids([group],"falling",{x:80,z:-70},f,1/60);
    done=f.step(1/60,()=>0,solids);
  }
  expect(f.supported).toBe(true);
  expect(f.position.y).toBeCloseTo(2);
  expect(done).toBe(true);
});

it("sweeps a fast throw against a thin wall even when its centre misses the edge",()=>{
  const f=new Flight(new V(0,1,.55),new T.Quaternion(),new V(24,0,0),bounds);
  const onHit=vi.fn();
  f.step(.05,()=>0,[{id:"wall",box:new T.Box3(new V(.8,0,-.1),new V(.81,4,.1))}],onHit);
  expect(f.velocity.x).toBeLessThan(0);
  expect(f.center.x).toBeLessThan(.8);
  expect(onHit).toHaveBeenCalledWith("wall",24);
});


it("isolates a destroyed tree instance and keeps shared geometry usable",()=>{
  const scene=new T.Scene(),sim=collapseField(scene),root=new T.Group();
  const bark=new T.InstancedMesh(new T.CylinderGeometry(.2,.3,4),new T.MeshStandardMaterial(),2);
  bark.userData.ids=["first","second"];
  bark.setMatrixAt(0,new T.Matrix4().makeTranslation(-10,2,0));
  bark.setMatrixAt(1,new T.Matrix4().makeTranslation(10,2,0));
  root.add(bark);
  const dispose=vi.spyOn(bark.geometry,"dispose");
  sim.drop(root,0,{x:100,z:0},"first");
  expect(scene.children.length).toBeGreaterThan(1);
  expect(scene.children.every(o=>o.position.x<0)).toBe(true);
  sim.clear();
  expect(dispose).not.toHaveBeenCalled();
});

it("repeated hits bisect small shards, preserve the original fade deadline and wake sleeping parts",()=>{
  const scene=new T.Scene(),field=collapseField(scene),origin={x:300,z:-60};
  const triangle=new T.BufferGeometry().setAttribute("position",new T.Float32BufferAttribute([0,0,0,2,0,0,0,2,0],3));
  const root=new T.Mesh(triangle,new T.MeshBasicMaterial());
  root.position.set(1,2,-3);
  field.drop(root,0,origin);
  for(let i=0;i<120;i++)field.tick(.05,origin,()=>0);
  const first=field.targets[0];
  expect(first.material.opacity).toBeLessThan(1);
  expect(field.strike(first,new V(0,0,-1),origin)).toBe(true);
  expect(field.targets).toHaveLength(2);
  expect(field.targets[0].material.opacity).toBeCloseTo(first.material.opacity);
  const position=field.targets[0].parent!.position.clone();
  field.tick(.04,origin,()=>0);
  expect(field.targets[0].parent!.position.z).toBeLessThan(position.z);
  field.strike(field.targets[0],new V(1,0,0),origin);
  expect(field.targets).toHaveLength(3);
  expect(field.strike(first,new V(),origin)).toBe(false);
  field.tick(2,origin,()=>0);
  expect(field.targets).toHaveLength(0);
  expect(scene.children).toHaveLength(0);
});
