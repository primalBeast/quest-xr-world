import {readFile} from "node:fs/promises";
import {installIsland,islandFolder,loadIsland} from "../src/shared/heightmap.ts";
import {SHIRE_X,SHIRE_Z,walks,footpaths} from "../src/shared/shire.ts";
import {createMemoryStore} from "../src/server/store.ts";
import {WorldLibrary} from "../src/server/library.ts";
import {openWorld} from "../src/server/world.ts";
import {ShireHobbits} from "../src/client/shireHobbits.ts";
import { expect, test } from "vitest";
import * as T from "three";
import { bag, holes, mill, inn, scenerySites } from "../src/shared/shire.ts";
import { SHIRE_HOBBITS, generateHobbitAppearance, hobbitTemplate, isShireHobbit } from "../src/shared/shireHobbits.ts";
import { createHobbitRig } from "../src/client/shireHobbitModels.ts";
import { measureView } from "../src/client/shirePerf.ts";

test("stable identities, visibly distinct residents and valid Shire assignments",()=>{
  expect(SHIRE_HOBBITS).toHaveLength(26);
  expect(isShireHobbit(hobbitTemplate.id)).toBe(true);
  for(const id of ["hobbit-26","hobbit-00","shire-bag","hobbit-1a"])expect(isShireHobbit(id)).toBe(false);
  const looks=new Set<string>();
  for(const key of ["id","name","seed"] as const)expect(new Set(SHIRE_HOBBITS.map(p=>p[key])).size).toBe(26);
  SHIRE_HOBBITS.forEach((p,i)=>{
    expect(p.seed).toBe(i);
    expect(p.id).toBe("hobbit-"+i);
    expect(isShireHobbit(p.id)).toBe(true);
    expect(generateHobbitAppearance(p.seed,p)).toEqual(p.appearance);
    const {homeId,gardenSiteId,role,favoriteSpot,prop,...appearance}=p.appearance;
    expect([bag,...holes,inn,mill].some(h=>h.id===homeId)).toBe(true);
    expect(p).toMatchObject({homeId,role,favoriteSpot});
    if(role==="gardener"){
      const site=scenerySites.find(s=>s.id===gardenSiteId);
      expect(["vegetables","flowers"]).toContain(site?.kind);
      expect(site).toMatchObject(favoriteSpot);
    }
    expect(appearance.height).toBeGreaterThanOrEqual(.92);
    expect(appearance.height).toBeLessThanOrEqual(1.18);
    looks.add(JSON.stringify(appearance));
  });
  expect(looks.size).toBe(26);
});

test("all rig tiers share bind pose, normalized weights and stay within per-resident budgets",()=>{
  const camera=new T.PerspectiveCamera(90,1,.01,10);
  camera.position.set(0,.6,2);
  for(const p of SHIRE_HOBBITS){
    const rig=createHobbitRig(p);
    expect(rig.skeleton.bones).toHaveLength(20);
    expect(rig.nameplate.visible).toBe(false);
    for(const tier of [0,1,2] as const){
      rig.setLod(tier);
      rig.updateNameplate(4);
      const mesh=[rig.lod0,rig.lod1,rig.lod2][tier];
      expect(mesh.skeleton).toBe(rig.skeleton);
      expect(mesh.visible).toBe(true);
      const {calls,triangles}=measureView(rig.root,camera);
      expect(calls).toBe(tier?1:p.appearance.prop==="none"?2:3);
      expect(triangles).toBeGreaterThanOrEqual([1800,600,150][tier]);
      expect(triangles).toBeLessThanOrEqual([2200,650,166][tier]);
      const {skinIndex,skinWeight,normal,position}=mesh.geometry.attributes;
      expect(normal.array.every(Number.isFinite)).toBe(true);
      expect(skinIndex.array.every(i=>i<20)).toBe(true);
      let error=0,blended=0;
      for(let i=0;i<position.count;i++){
        const weight=skinWeight.getY(i);
        if(weight>0&&weight<1)blended++;
        error=Math.max(error,Math.abs(1-skinWeight.getX(i)-weight));
      }
      expect(error).toBeLessThan(1e-6);
      expect(blended).toBeGreaterThan(0);
    }
    rig.dispose();
  }
});

test("headless blinking, hand motion, smoke origin, label fade and material lifetime",()=>{
  const rig=createHobbitRig(SHIRE_HOBBITS[0]),other=createHobbitRig(SHIRE_HOBBITS[1]);
  const material=rig.lod0.material as T.Material;
  expect(other.lod0.material).toBe(material);
  let disposed=0;
  material.addEventListener("dispose",()=>disposed++);
  rig.updateNameplate(6.25);
  expect(rig.nameplate.material.opacity).toBeCloseTo(.5);
  rig.updateNameplate(7);
  expect(rig.nameplate.visible).toBe(false);
  rig.setBlink(1);
  expect(rig.lod0.morphTargetInfluences?.[0]).toBe(1);
  expect(rig.lod0.geometry.morphAttributes.position![0].array.some(v=>v<0)).toBe(true);
  rig.setPropVisible("pipe");
  const origin=rig.smokePuff()!;
  const v=new T.Vector3();
  const hand=rig.lod0.geometry.attributes.skinIndex.array.findIndex((b,i)=>i%4===0&&b===rig.skeleton.bones.indexOf(rig.bones.handR))/4;
  rig.lod0.getVertexPosition(hand,v);
  rig.bones.forearmR.rotation.x=-1;
  expect(origin.distanceTo(rig.smokePuff()!)).toBeGreaterThan(.1);
  expect(v.distanceTo(rig.lod0.getVertexPosition(hand,new T.Vector3()))).toBeGreaterThan(.1);
  rig.setLod(1);
  expect(rig.smokePuff()).toBeNull();
  rig.setPropVisible("basket");
  expect(rig.propR.children).toHaveLength(0);
  expect(rig.propL.children).toHaveLength(1);
  rig.setPropVisible("none");
  expect(rig.propL.children).toHaveLength(0);
  rig.dispose();rig.dispose();
  expect(disposed).toBe(0);
  other.dispose();
  expect(disposed).toBe(1);
});

async function village(){
  const data=await loadIsland(name=>readFile("public"+islandFolder+name));
  installIsland(data);
  const db=createMemoryStore(),world=openWorld(db);
  new WorldLibrary(db,world).migrate();
  const sim=new ShireHobbits();
  sim.sync(world.getState().objects);
  const camera=new T.OrthographicCamera(-125,125,125,-125,.1,200);
  camera.position.set(0,115,0);
  camera.lookAt(0,0,0);
  const eye=new T.Vector3(4,30,-26);
  const height=(x:number,z:number)=>data.grid.elevation(x,z);
  const tick=(sun:number)=>sim.update(.1,sun,eye,height,camera,{x:SHIRE_X,z:SHIRE_Z});
  return {sim,eye,height,tick};
}

test("daytime walkers move smoothly on the splines, pass one another and keep their footing",async()=>{
  const {sim,tick}=await village();
  const walkers=sim["list"].filter(r=>["wanderer","villager"].includes(r.profile.role));
  const lanes=[...walks,...footpaths].flatMap(line=>{
    const curve=new T.CatmullRomCurve3(line.map(([x,z])=>new T.Vector3(x,0,z)));
    return curve.getSpacedPoints(Math.ceil(curve.getLength()*4));
  });
  tick(6.01);
  const previous=walkers.map(r=>r.root.position.clone()),travel=walkers.map(()=>0);
  let step=0,deviation=0,separation=Infinity;
  for(let frame=0;frame<1200;frame++){
    tick(6.01);
    walkers.forEach(({root},i)=>{
      const p=root.position,last=previous[i],move=Math.hypot(p.x-last.x,p.z-last.z);
      step=Math.max(step,move);
      travel[i]+=move;
      last.copy(p);
      for(let j=0;j<i;j++){
        const q=previous[j];
        separation=Math.min(separation,Math.hypot(p.x-q.x,p.z-q.z));
      }
      if(frame%10===0){
        let nearest=Infinity;
        for(const n of lanes)nearest=Math.min(nearest,(p.x-n.x)**2+(p.z-n.z)**2);
        deviation=Math.max(deviation,Math.sqrt(nearest));
      }
    });
  }
  expect(walkers).toHaveLength(10);
  expect(Math.min(...travel)).toBeGreaterThan(75);
  expect(step).toBeLessThan(.25); // ten updates per second, including sidesteps
  expect(deviation).toBeLessThan(1.25);
  expect(separation).toBeGreaterThan(.45);
  sim.sync([]);
},15000);

test("gardeners use tools, smokers sit on benches and walkers stroll above 6 degrees",async()=>{
  const {sim,tick,height}=await village();
  const clips=SHIRE_HOBBITS.map(()=>new Set<string>());
  for(let i=0;i<400;i++){
    tick(6.01);
    for(const r of sim["list"])clips[r.profile.seed].add(r.clip);
  }
  for(const {profile,root,seated} of sim["list"]){
    const seen=clips[profile.seed];
    if(profile.role==="gardener"){
      for(const chore of ["dig","weed","water","wheelbarrow"])expect(seen.has(chore)).toBe(true);
    }else if(profile.role==="bench-smoker"){
      expect(seated).toBe(true);
      expect(seen.has("smoke")).toBe(true);
      const {x,y,z}=root.position;
      expect(scenerySites.some(b=>b.kind==="bench" && Math.hypot(x-b.x,z-b.z)<.22)).toBe(true);
      const ground=height(x+SHIRE_X,z+SHIRE_Z);
      const support=z<inn.z+8?Math.max(ground,inn.y+.24):ground;
      expect(y-support).toBeCloseTo(.556-(.266-.083)*profile.appearance.height,5);
    }else if(profile.role==="wanderer")expect(seen.has("walk")).toBe(true);
  }
  sim.sync([]);
});

test("contact, pushes and blasts briefly interrupt work without hurting the gardener",async()=>{
  const {sim,eye,tick}=await village();
  tick(25);
  const r=sim["list"].find(r=>r.profile.seed===0)!;
  const start=r.root.position.clone(),id=r.object.id;
  for(const kind of ["bump","impact","blast"] as const){
    if(kind==="bump"){
      eye.copy(start).add(new T.Vector3(-.2,1.6,0));
      tick(25);
      eye.set(4,30,-26);
    }else{
      expect(sim.hit(id,{kind,force:kind==="blast"?150:15,direction:{x:1,y:0,z:0}}))
        .toMatchObject({destroyed:false,debris:[],damage:0,body:{destroyed:false}});
    }
    for(let i=0;i<6;i++)tick(25);
    expect(r.clip).toBe("stumble");
    expect(r.root.position.x-start.x).toBeGreaterThan(.15);
    expect(r.root.position.distanceTo(start)).toBeLessThan(1.3);
    for(let i=0;i<55;i++)tick(25);
    expect(r.object.props.destroyed).toBe(false);
    expect(r.root.position.distanceTo(start)).toBeLessThan(.35);
    expect(["dig","weed","water","wheelbarrow","idle"]).toContain(r.clip);
  }
  sim.sync([]);
});

test("animated gardeners and tools clear the front rail or the open end of the flower border",async()=>{
  const {sim,eye,tick}=await village();
  const v=new T.Vector3();
  for(const r of sim["list"].filter(r=>r.profile.role==="gardener")){
    const bed=scenerySites.find(s=>s.id===r.profile.gardenSiteId)!;
    const nx=Math.sin(bed.yaw),nz=Math.cos(bed.yaw);
    eye.set(bed.x+8*nx,30,bed.z+8*nz);
    const seen=new Set<string>();
    let clearance=Infinity;
    for(let frame=0;frame<400;frame++){
      tick(25);
      if(!["weed","water","dig","wheelbarrow"].includes(r.clip))continue;
      seen.add(r.clip);
      const rig=r.rig!;
      expect(rig.lod0.visible).toBe(true);
      r.root.updateMatrixWorld(true);
      for(const mesh of [rig.lod0,...rig.propR.children,...rig.propL.children]){
        if(!(mesh instanceof T.Mesh))continue;
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
          mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
          const dx=v.x-bed.x,dz=v.z-bed.z;
          const gap=bed.kind==="flowers"?dz*nx-dx*nz-1.22:dx*nx+dz*nz-.91;
          clearance=Math.min(clearance,gap);
        }
      }
    }
    expect(seen.size).toBe(4);
    expect(clearance,r.profile.name).toBeGreaterThan(0);
  }
  sim.sync([]);
});
