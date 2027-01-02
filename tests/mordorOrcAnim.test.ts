import { afterEach, expect, test } from "vitest";
import * as T from "three";
import { MORDOR_ORCS } from "../src/shared/mordorOrcs.ts";
import { createOrcRig } from "../src/client/mordorOrcModels.ts";
import { OrcAnimator, type OrcClip } from "../src/client/mordorOrcAnim.ts";

function character(id=0, blend=0){
  const profile=MORDOR_ORCS[id], rig=createOrcRig(profile);
  const anim=new OrcAnimator(rig,profile,blend);
  cleanup.push(()=>{anim.dispose();rig.dispose();});
  return {rig,anim,b:rig.bones,h:profile.appearance.height};
}
const cleanup:(()=>void)[]=[];
afterEach(()=>{for(const dispose of cleanup.splice(0))dispose();});
const position=(joint:T.Object3D)=>joint.getWorldPosition(new T.Vector3());

test("all clips keep every joint finite throughout cycles and recovery",()=>{
  const clips:OrcClip[]=["idle","walk","march","haul","guard","sharpen","forge",
    "squabble","shove","look","snarl","stumble"];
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
  anim.update(0,{clip:"sharpen"});
  expect(b.pelvis.position.distanceTo(start)).toBeLessThan(1e-9);
  anim.update(.1,{clip:"sharpen"});
  target.anim.update(.1,{clip:"sharpen"});
  const weight=.15625;
  expect(b.pelvis.position.distanceTo(start.lerp(target.b.pelvis.position,weight))).toBeLessThan(1e-7);
  expect(b.upperArmR.quaternion.angleTo(q.slerp(target.b.upperArmR.quaternion,weight))).toBeLessThan(1e-6);
  const mid=b.upperArmR.quaternion.clone();
  anim.update(0,{clip:"snarl"});
  expect(mid.angleTo(b.upperArmR.quaternion)).toBeLessThan(1e-6);
  anim.update(.4,{clip:"snarl"});
  target.anim.update(.4,{clip:"snarl"});
  expect(b.upperArmR.quaternion.angleTo(target.b.upperArmR.quaternion)).toBeLessThan(1e-6);
});

test("speed integrates distance in height-scaled strides and stance stays planted",()=>{
  for(const clip of ["walk","march","haul"] as const){
    const {anim,rig,b}=character(clip==="walk"?0:3);
    anim.update(0,{clip});
    const plant=position(b.footL);
    for(const speed of [.2,.4,0,.8]){
      rig.root.position.z+=speed*.1;
      anim.update(.1,{clip,speed});
      expect(anim.walkPhase).toBeCloseTo(rig.root.position.z/anim.strideLength,8);
      expect(position(b.footL).distanceTo(plant)).toBeLessThan(1e-6);
    }
    const phase=anim.walkPhase, foot=position(b.footR);
    anim.update(1,{clip,speed:0});
    expect(anim.walkPhase).toBe(phase);
    expect(position(b.footR).distanceTo(foot)).toBeLessThan(1e-6);
    for(let i=0;i<120;i++){
      const support=anim.walkPhase<.5?b.footL:b.footR;
      const before=position(support);
      const phase=anim.walkPhase;
      rig.root.position.z+=anim.strideLength/120;
      anim.update(1/120,{clip,speed:anim.strideLength});
      if(Math.floor(phase*2)===Math.floor(anim.walkPhase*2))
        expect(position(support).distanceTo(before)).toBeLessThan(1e-6);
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

test("a paired shove extends both arms and the partner steps back then recovers",()=>{
  const a=character(9),b=character(10);
  function sample(shoveProgress:number){
    a.anim.update(.01,{clip:"shove",shoveProgress});
    b.anim.update(.01,{clip:"shove",shoveProgress,shoveRole:"recoil"});
  }
  sample(0);
  const z=position(b.b.footR).z;
  sample(.4);
  for(const hand of [a.b.handR,a.b.handL])expect(position(hand).z).toBeGreaterThan(.38*a.h);
  sample(.6);
  expect(position(b.b.footR).z).toBeLessThan(z-.15*b.h);
  sample(1);
  expect(position(b.b.footR).z).toBeCloseTo(z,6);
});

test("stumble braces on landing and returns to standing under caller control",()=>{
  const {anim,b,h}=character();
  anim.update(.01,{clip:"stumble",stumbleProgress:.55});
  expect(b.pelvis.position.y).toBeCloseTo(.1*h,6);
  expect(position(b.handL).y).toBeLessThan(.13*h);
  anim.update(.01,{clip:"stumble",stumbleProgress:1});
  expect(b.pelvis.position.y).toBeCloseTo(.458*h,6);
});

test("idle tightens the fingers independently and snarling exposes the fangs",()=>{
  const {anim,rig,b}=character();
  const grip=rig.lod0.geometry.morphAttributes.position![1];
  expect(grip.array.some(x=>x>0)).toBe(true);
  anim.update(.1,{clip:"idle"});
  const start=rig.lod0.morphTargetInfluences![1];
  anim.update(.4,{clip:"idle"});
  expect(rig.lod0.morphTargetInfluences![1]).not.toBe(start);
  anim.update(.3,{clip:"snarl"});
  expect(b.jaw.rotation.x).toBeGreaterThan(.23);
});

test("smith returns the hammer to the billet and keeps the other hand steady",()=>{
  const {anim,b,h,rig}=character(1);
  // End of the hammer face after the model's baked lateral cant.
  const face=()=>b.handR.localToWorld(new T.Vector3(-.284*Math.sin(.61),
    -.042+.284*Math.cos(.61),.018+.284*.36+.079).multiplyScalar(h)).divideScalar(h);
  anim.update(0,{clip:"forge"});
  const strike=face(),steady=position(b.handL);
  expect(strike.distanceTo(new T.Vector3(-.01,.46,.43))).toBeLessThan(.05);
  anim.update(.93,{clip:"forge"});
  expect(face().y).toBeGreaterThan(1);
  expect(position(b.handL).distanceTo(steady)).toBeLessThan(.015*h);
  anim.update(.43,{clip:"forge"});
  expect(face().distanceTo(strike)).toBeLessThan(1e-6);
  expect(rig.root.getObjectByName("forge-prop")?.visible).toBe(true);
});

test("blade crosses the hand-held stone, lifts for inspection and job props detach",()=>{
  const {anim,b,h,rig}=character(6);
  const grip=()=>b.handR.localToWorld(new T.Vector3(0,-.042,.018).multiplyScalar(h)).divideScalar(h);
  anim.update(.25,{clip:"sharpen"});
  const start=grip(),stone=rig.root.getObjectByName("sharpen-prop")!;
  expect(stone.parent).toBe(b.handL);
  const center=()=>{
    stone.updateWorldMatrix(true,false);
    return new T.Box3().setFromObject(stone).getCenter(new T.Vector3()).divideScalar(h);
  };
  const contact=center();
  expect(Math.abs(contact.z-start.z)).toBeLessThan(.025);
  expect(start.y-contact.y).toBeCloseTo(.03,2);
  anim.update(.5,{clip:"sharpen"});
  expect(start.x-grip().x).toBeGreaterThan(.17);
  expect(center().distanceTo(contact)).toBeLessThan(1e-6);
  anim.update(4,{clip:"sharpen"});
  expect(grip().y-start.y).toBeGreaterThan(.2);
  anim.update(.5,{clip:"haul"});
  const pack=rig.root.getObjectByName("haul-prop")!;
  expect(pack.parent).toBe(b.chest);
  expect(stone.visible).toBe(false);
  anim.dispose();
  expect(pack.parent).toBeNull();
  expect(stone.parent).toBeNull();
});
