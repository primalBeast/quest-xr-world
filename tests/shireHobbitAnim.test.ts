import { afterEach, expect, test } from "vitest";
import * as T from "three";
import { SHIRE_HOBBITS } from "../src/shared/shireHobbits.ts";
import { createHobbitRig } from "../src/client/shireHobbitModels.ts";
import { HobbitAnimator, type HobbitClip } from "../src/client/shireHobbitAnim.ts";

function character(id=0, blend=0){
  const profile=SHIRE_HOBBITS[id], rig=createHobbitRig(profile);
  const anim=new HobbitAnimator(rig,profile,blend);
  cleanup.push(()=>{anim.dispose();rig.dispose();});
  return {rig,anim,b:rig.bones,h:profile.appearance.height};
}
const cleanup:(()=>void)[]=[];
afterEach(()=>{for(const dispose of cleanup.splice(0))dispose();});
const position=(joint:T.Object3D)=>joint.getWorldPosition(new T.Vector3());

test("all clips keep every joint finite throughout cycles and recovery",()=>{
  const clips:HobbitClip[]=["idle","walk","dig","weed","water","wheelbarrow","smoke","chat","wave","stumble"];
  const {rig,anim}=character(5,.3);
  for(const clip of clips){
    let valid=true;
    for(let i=0;i<210;i++){
      anim.update(1/30,{clip,speed:.72});
      rig.root.updateMatrixWorld();
      valid &&= rig.skeleton.bones.every(j=>j.matrixWorld.elements.every(Number.isFinite)
        && Math.abs(j.quaternion.length()-1)<1e-6);
    }
    expect(valid,clip).toBe(true);
  }
});

test("smoothstep blends from the displayed pose, even on interruption",()=>{
  const {anim,b}=character(1,.4);
  const target=character(1);
  anim.update(1,{clip:"idle"});
  target.anim.update(1,{clip:"idle"});
  const start=b.pelvis.position.clone(), q=b.upperArmR.quaternion.clone();
  anim.update(0,{clip:"weed"});
  expect(b.pelvis.position.distanceTo(start)).toBeLessThan(1e-9);
  anim.update(.1,{clip:"weed"});
  target.anim.update(.1,{clip:"weed"});
  const weight=.15625;
  expect(b.pelvis.position.distanceTo(start.lerp(target.b.pelvis.position,weight))).toBeLessThan(1e-7);
  expect(b.upperArmR.quaternion.angleTo(q.slerp(target.b.upperArmR.quaternion,weight))).toBeLessThan(1e-6);
  const mid=b.upperArmR.quaternion.clone();
  anim.update(0,{clip:"wave"});
  expect(mid.angleTo(b.upperArmR.quaternion)).toBeLessThan(1e-6);
  anim.update(.4,{clip:"wave"});
  target.anim.update(.4,{clip:"wave"});
  expect(b.upperArmR.quaternion.angleTo(target.b.upperArmR.quaternion)).toBeLessThan(1e-6);
});

test("speed integrates distance in height-scaled strides and stance stays planted",()=>{
  for(const clip of ["walk","wheelbarrow"] as const){
    const {anim,rig,b,h}=character(clip==="walk"?0:3);
    anim.update(0,{clip});
    const plant=position(b.footL);
    for(const speed of [.2,.4,0,.8]){
      rig.root.position.z+=speed*.1;
      anim.update(.1,{clip,speed});
      expect(anim.walkPhase).toBeCloseTo(rig.root.position.z/(.5*h),8);
      expect(position(b.footL).distanceTo(plant)).toBeLessThan(1e-6);
    }
    const phase=anim.walkPhase, foot=position(b.footR);
    anim.update(1,{clip,speed:0});
    expect(anim.walkPhase).toBe(phase);
    expect(position(b.footR).distanceTo(foot)).toBeLessThan(1e-6);
    if(clip==="wheelbarrow"){
      const handle=rig.propR.localToWorld(new T.Vector3((SHIRE_HOBBITS[3].appearance.shoulderWidth+.102)*h,0,0));
      expect(position(rig.propL).distanceTo(handle)).toBeLessThan(1e-6);
    }
  }
});

test("world gaze matches local gaze on a turned rig and respects anatomical limits",()=>{
  const {anim,b,rig}=character(), local=character();
  rig.root.rotation.y=1.8;
  rig.root.position.set(8,3,4);
  const v=new T.Vector3(4,90,-4);
  const lookAt=rig.root.localToWorld(v.clone());
  anim.update(.01,{clip:"idle",lookAt});
  expect(b.head.rotation.y).toBeGreaterThan(0);
  expect(b.head.rotation.y).toBeLessThan(.1);
  anim.update(1,{clip:"idle",lookAt});
  local.anim.update(1.01,{clip:"idle",lookAt:v,lookAtSpace:"local"});
  expect(b.head.rotation.y).toBeCloseTo(local.b.head.rotation.y,7);
  expect(b.head.rotation.y+b.neck.rotation.y).toBeCloseTo(55*Math.PI/180,3);
  expect(Math.abs(b.head.rotation.x+b.neck.rotation.x)).toBeLessThanOrEqual(25*Math.PI/180+1e-8);
  expect(b.neck.rotation.x).toBeLessThan(-.1);
});

test("blink pulses are seeded and reopen between blinks",()=>{
  function pulses(id:number){
    const {anim,rig}=character(id);
    const times:number[]=[];
    let closed=false;
    for(let i=0;i<900;i++){
      anim.update(1/60,{clip:"idle"});
      const blink=rig.lod0.morphTargetInfluences![0];
      if(blink>.8 && !closed)times.push(i);
      closed=blink>.8;
    }
    return times;
  }
  const first=pulses(0);
  expect(first.length).toBeGreaterThanOrEqual(2);
  expect(first).toEqual(pulses(0));
  expect(first).not.toEqual(pulses(1));
});

test("far tiers skip bone writes without losing distance or clip time",()=>{
  const samples=[];
  for(const lodTier of [0,1,2] as const){
    const {anim,b}=character(0,.3);
    let count=0;
    for(let i=0;i<72;i++){
      const q=b.thighL.quaternion.clone();
      if(anim.update(1/72,{clip:"walk",lodTier,speed:i%2?.41:.76}))count++;
      else expect(b.thighL.quaternion.equals(q)).toBe(true);
    }
    expect(count).toBe([72,18,8][lodTier]);
    samples.push([anim.walkPhase,...b.thighL.quaternion.toArray(),...b.chest.quaternion.toArray()]);
  }
  expect(samples[1]).toEqual(samples[0]);
  expect(samples[2]).toEqual(samples[0]);
});

test("pipe puffs rise from the bowl, fade and detach on disposal",()=>{
  const {rig,anim}=character(5);
  anim.update(2.1,{clip:"smoke"});
  const puff=rig.root.children.find(j=>j instanceof T.Sprite) as T.Sprite;
  const start=rig.smokePuff()!;
  expect(position(puff).distanceTo(start)).toBeLessThan(1e-6);
  anim.update(.4,{clip:"smoke"});
  expect(position(puff).y).toBeGreaterThan(start.y);
  expect(puff.material.opacity).toBeGreaterThan(0);
  anim.update(2,{clip:"idle"});
  expect(puff.visible).toBe(false);
  anim.dispose();
  expect(puff.parent).toBeNull();
});

test("physics progress drives a seated landing, hand brace and return to standing",()=>{
  const {anim,b,rig,h}=character();
  anim.update(.01,{clip:"stumble",stumbleProgress:.55});
  expect(b.pelvis.position.y).toBeLessThan(.1*h);
  expect(position(rig.propR).y).toBeCloseTo(.036*h,4);
  anim.update(.01,{clip:"stumble",stumbleProgress:1});
  expect(b.pelvis.position.y).toBeCloseTo(.449*h,6);
});
