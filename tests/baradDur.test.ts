import { readFile } from "node:fs/promises";
import { aimSearchlight, cloudLight, searchAxis, searchOrigin } from "../src/client/baradDurLighting.ts";
import { nightGlow } from "../src/client/shireLighting.ts";
import { openWorld } from "../src/server/world.ts";
import { createMemoryStore } from "../src/server/store.ts";
import { HeightGrid, installIsland, loadIsland } from "../src/shared/heightmap.ts";
import { dryTeleport, resolveTeleport, teleportDestinations, worldTeleportInput } from "../src/shared/teleport.ts";
import * as T from "three";
import { expect, it } from "vitest";
import { baradDurModel } from "../src/client/baradDurModels.ts";
import { measureView } from "../src/client/shirePerf.ts";
import { BARAD_DUR_YAW, baradDurSites, baradDurWorld, baradDurPosts, roadHeight } from "../src/shared/baradDur.ts";
import { BARAD_DUR_BUDGET } from "../src/shared/xrPerf.ts";
import { blockedAtFortress, supportHeight } from "../src/shared/waterPhysics.ts";
import { applyPhysicalForce, defaultPhysics } from "../src/shared/physics.ts";
import { blastDistance, strikeFrame } from "../src/shared/structure.ts";

it("keeps all assemblies within one-eye budgets and preserves broken supports through culling",()=>{
  const camera=new T.OrthographicCamera(-310,310,310,-310,.1,620);
  camera.position.z=310;
  const models=baradDurSites.map(({id})=>baradDurModel(id));
  for(const [distance,key] of [[179,"near"],[180,"mid"],[640,"far"],[5000,"far"]] as const){
    let triangles=0,calls=0;
    for(const {root,tick} of models){
      tick(0,0,distance,0);
      const cost=measureView(root,camera);
      expect(cost.calls).toBeGreaterThan(1);
      triangles+=cost.triangles;
      calls+=cost.calls;
    }
    expect(calls).toBeLessThanOrEqual(BARAD_DUR_BUDGET[key].calls);
    expect(triangles).toBeLessThanOrEqual(BARAD_DUR_BUDGET[key].triangles);
    const lens=models[2].root.getObjectByName("Eye of Sauron")!;
    for(const side of [-1,1]){
      const ray=new T.Raycaster(new T.Vector3(0,267,side*30),new T.Vector3(0,0,-side));
      expect(ray.intersectObject(lens).length).toBeGreaterThan(0);
    }
  }
  models.forEach(({root,tick},i)=>{
    root.userData.syncPosts(1);
    tick(0,0,5200,0);
    expect(measureView(root,camera)).toEqual({triangles:0,calls:0});
    tick(0,0,0,0);
    const posts=root.children.find(o=>o instanceof T.InstancedMesh) as T.InstancedMesh;
    expect(posts.count).toBe(baradDurPosts(baradDurSites[i].id).length-1);
  });
});

it("matches the rotated road, open arch, outer circuit and intact supports",()=>{
  const base={id:"barad-dur-base",templateId:"barad-dur-base",name:"Fortress",props:{},
    position:{...baradDurWorld({x:0,z:0}),y:27},rotation:{x:0,y:Math.sin(BARAD_DUR_YAW/2),z:0,w:Math.cos(BARAD_DUR_YAW/2)},
    scale:{x:1,y:1,z:1},createdAt:"",updatedAt:""};
  const {root,tick}=baradDurModel(base.id);
  tick(0,0,0,0);
  root.updateMatrixWorld(true);
  function blocked(x:number,z:number){
    const w=baradDurWorld({x,z});
    return blockedAtFortress(w.x,27,w.z,[base]);
  }
  for(const x of [-4.9,0,4.9]){
    for(const y of [.24,1.8,2.3]){
      const ray=new T.Raycaster(new T.Vector3(x,y,115),new T.Vector3(0,0,-1),0,55);
      expect(ray.intersectObject(root).length).toBe(0);
    }
    for(let z=60;z<116;z++){
      const w=baradDurWorld({x,z});
      expect(blocked(x,z)).toBe(false);
      const ray=new T.Raycaster(new T.Vector3(x,2,z),new T.Vector3(0,-1,0));
      expect(ray.intersectObject(root)[0].point.y).toBeCloseTo(roadHeight);
      expect(supportHeight(w.x,w.z,27,27,0,[base])).toBeCloseTo(27+roadHeight);
    }
  }
  for(let i=0;i<180;i++){
    const a=i*Math.PI/90,x=103*Math.sin(a),z=103*Math.cos(a);
    expect(blocked(x,z)).toBe(false);
    const ray=new T.Raycaster(new T.Vector3(x,1.6,z),new T.Vector3(Math.cos(a),0,-Math.sin(a)),0,3.7);
    expect(ray.intersectObject(root).length).toBe(0);
  }
  const gate=baradDurWorld({x:0,z:76});
  expect(supportHeight(gate.x,gate.z,45,27,0,[base])).toBe(45);
  expect(blocked(12,74)).toBe(true);
  expect(blocked(0,57)).toBe(true);
  expect(blocked(76,0)).toBe(true);
  const post=baradDurPosts(base.id)[0];
  expect(strikeFrame(base,{...baradDurWorld(post),y:27+post.y},18,false).hit).toBe(true);
  Object.assign(base.props,{destroyed:true});
  expect(blocked(12,74)).toBe(false);
});

it("sweeps the beam through all LODs on one continuous 32 second cycle",()=>{
  const {root,tick}=baradDurModel("barad-dur-crown");
  root.rotation.y=BARAD_DUR_YAW;
  function gaze(time:number,distance:number){
    tick(0,time,distance,0);
    const eye=root.userData.scanningEye() as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
    expect(eye.parent?.parent).toBe(root);
    expect(eye.material.uniforms.seconds.value).toBe(time);
    expect(eye.position.y).toBe(267);
    const axis=eye.getWorldDirection(new T.Vector3());
    for(const [sun,strength] of [[40,0],[1,.5],[-10,1]]){
      aimSearchlight(eye,{x:5380,z:1420},nightGlow(sun));
      expect(eye.material.uniforms.searchStrength.value).toBe(strength);
      expect(searchOrigin.value.toArray()).toEqual([5380,267,1420]);
      expect(searchAxis.value.distanceTo(axis)).toBeLessThan(1e-6);
      expect(cloudLight.value.w).toBe(strength);
      const patch=new T.Vector3().copy(cloudLight.value);
      expect(patch.distanceTo(eye.position.clone().addScaledVector(axis,160))).toBeLessThan(1e-6);
    }
    return axis;
  }
  const start=gaze(0,100),right=gaze(8,320),left=gaze(24,1800);
  expect(right.x).toBeGreaterThan(start.x);
  expect(left.x).toBeLessThan(start.x);
  expect(right.y).toBeGreaterThan(start.y);
  expect(gaze(32,2000).distanceTo(start)).toBeLessThan(1e-6);
});

it("applies fortress impulse thresholds and collapses each assembly after three broken supports",()=>{
  for(const {id,name} of baradDurSites){
    const object={id,templateId:id,name,props:{},position:{...baradDurWorld({x:0,z:0}),y:27},
      rotation:{x:0,y:Math.sin(BARAD_DUR_YAW/2),z:0,w:Math.cos(BARAD_DUR_YAW/2)},
      scale:{x:1,y:1,z:1},createdAt:"",updatedAt:""};
    expect(defaultPhysics(id,name)).toMatchObject({material:"stone",mass:480000,flammable:false,grabbable:false});
    function blast(index:number,force:number){
      const post=baradDurPosts(id)[index];
      const point={...baradDurWorld(post),y:27+post.y};
      expect(blastDistance(object,point,500)).toBeCloseTo(0);
      return applyPhysicalForce(object,{kind:"blast",force,point,area:true});
    }
    expect(blast(0,10).damage).toBe(0);
    expect(blast(0,15).damage).toBe(1);
    expect(object.props).not.toHaveProperty("brokenPosts");
    expect(blast(0,82).destroyed).toBe(false);
    expect(blast(1,82).destroyed).toBe(false);
    expect(object.props).toMatchObject({brokenPosts:3});
    expect(blast(2,82).destroyed).toBe(true);
    expect(object.props).toMatchObject({brokenPosts:7});
  }
});

it("seeds both southwest arrivals on dry, gentle ground facing the tower beyond the lava",async()=>{
  const data=await loadIsland(file=>readFile("public/worlds/middle-earth/"+file));
  installIsland(data);
  const world=openWorld(createMemoryStore());
  world.resetToPreset("middle-earth");
  const input=worldTeleportInput(world);
  for(const [id,name,distance] of [["barad-dur","Barad-dûr",110],["eye-of-sauron","Eye of Sauron",320]] as const){
    const expected=baradDurWorld({x:0,z:distance});
    expect(input.landmarks.find(m=>m.id===id)).toMatchObject({name,position:expected});
    const place=teleportDestinations(input).find(p=>p.id===id)!;
    expect(place).toMatchObject({name,lookX:5380,lookZ:1420});
    const pose=resolveTeleport(place,input);
    expect(pose).toMatchObject(expected);
    expect(pose.yaw).toBeCloseTo(-Math.PI/4);
    expect(dryTeleport(pose,input)).toBe(true);
    expect(data.grid.normal(pose.x,pose.z,{x:0,y:0,z:0}).y).toBeGreaterThan(.94);
    expect(blockedAtFortress(pose.x,pose.y,pose.z,input.objects)).toBe(false);
    expect(Math.hypot(pose.x-5380,pose.z-1420)).toBeGreaterThan(100);
    const ground=data.grid.elevation(pose.x,pose.z);
    expect(pose.y).toBeCloseTo(ground+.08);
    expect(supportHeight(pose.x,pose.z,pose.y,ground,0,input.objects)).toBeCloseTo(ground+(distance===110?roadHeight:0));
  }
  const g=data.grid;
  const raw=new HeightGrid(g.width,g.height,g.samples,g.size,g.min,g.max,g.sea);
  for(const r of [0,103,116,129.5,143,156.5,170,180]){
    const x=5380+r,z=1420,t=T.MathUtils.smoothstep(r,116,170);
    expect(g.elevation(x,z)).toBeCloseTo(T.MathUtils.lerp(27,raw.elevation(x,z),t),6);
  }
  // Pre-fortress grades at Isengard, Helm's Deep, the Shire and Doom camp.
  for(const [x,z,height] of [[-810,990,55],[-1381,2345,482.999199],[-6253,-2215,21.482985],[4656,4092,342.380971]])
    expect(g.elevation(x,z)).toBeCloseTo(height,5);
  expect(g.elevation(3823.868,2995.464)).toBe(raw.elevation(3823.868,2995.464));
});
