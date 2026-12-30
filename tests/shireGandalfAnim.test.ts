import { afterEach, expect, test } from "vitest";
import * as T from "three";
import { GandalfAnimator, type GandalfClip } from "../src/client/shireGandalfAnim.ts";
import { createGandalfRig } from "../src/client/shireGandalfModels.ts";

const cleanup:(()=>void)[]=[];
afterEach(()=>{for(const dispose of cleanup.splice(0))dispose();});
function character(){
  const rig=createGandalfRig(),anim=new GandalfAnimator(rig),b=rig.bones;
  cleanup.push(()=>{anim.dispose();rig.dispose();});
  const base=()=>b.staff.localToWorld(new T.Vector3(-.036,-1.305,.029));
  const sprites=()=>rig.root.children.filter((o):o is T.Sprite=>o instanceof T.Sprite);
  return {anim,rig,b,base,sprites};
}
const pos=(bone:T.Bone)=>bone.getWorldPosition(new T.Vector3());

test("every clip remains finite and an interrupted blend starts at the displayed pose",()=>{
  const {rig,anim}=character();
  const clips:GandalfClip[]=["idle","walk","stumble","tipHat","look","smoke","greetHobbit","acknowledge","sparkle","chuckle"];
  for(const clip of clips){
    const before=rig.skeleton.bones.map(j=>j.matrixWorld.clone());
    anim.update(0,{clip});
    rig.root.updateMatrixWorld();
    if(clip!=="idle")rig.skeleton.bones.forEach((j,i)=>{
      const delta=j.matrixWorld.elements.map((x,k)=>Math.abs(x-before[i].elements[k]));
      expect(Math.max(...delta),clip+" "+j.name).toBeLessThan(1e-6);
    });
    for(let i=0;i<(clip==="stumble"?5:180);i++){
      anim.update(1/30,{clip,speed:.96});
      rig.root.updateMatrixWorld();
      expect(rig.skeleton.bones.every(j=>j.matrixWorld.elements.every(Number.isFinite)
        && Math.abs(1-j.quaternion.length())<1e-6)).toBe(true);
    }
  }
});

test("alternating stance cancels root travel and the staff plants once per stride",()=>{
  const {anim,rig,b,base}=character();
  anim.update(0,{clip:"walk"});
  for(let i=0;i<4;i++){
    const foot=i%2?b.footR:b.footL,plant=pos(foot),staff=base();
    for(let j=0;j<20;j++){
      const speed=j%2?.65:1.3;
      const dz=anim.strideLength/40;
      rig.root.position.z+=dz;
      anim.update(dz/speed,{clip:"walk",speed});
      expect(pos(foot).distanceTo(plant)).toBeLessThan(1e-6);
      if(!(i%2))expect(base().distanceTo(staff)).toBeLessThan(1e-6);
      else if(j===9)expect(base().y).toBeGreaterThan(.07);
    }
  }
  expect(rig.root.position.z).toBeCloseTo(2*anim.strideLength);
});

test("pipe follows the hand, meets the lips on the draw, and lowers before exhalation",()=>{
  for(const seated of [false,true]){
    const {anim,b,base,sprites}=character();
    const input={clip:"smoke",seated} as const;
    for(let i=0;i<=90;i++){
      anim.update(.05,input);
      const grip=b.handL.localToWorld(new T.Vector3(-.017,-.071,.008));
      expect(grip.distanceTo(pos(b.bowl))).toBeLessThan(.04);
      expect(base().y).toBeCloseTo(0,6);
      if(i===40){
        expect(b.pipe.position.distanceTo(new T.Vector3(.015,0,0))).toBeLessThan(1e-6);
        expect(sprites()).toHaveLength(0);
      }
    }
    expect(b.pipe.position.length()).toBeGreaterThan(.25);
    expect(pos(b.pelvis).y).toBeCloseTo(seated?.641:.937);
    expect(pos(b.footL).y).toBeCloseTo(.093);
    const rings=sprites().filter(s=>s.visible);
    expect(rings).toHaveLength(3);
    const first=rings[0],radius=first.scale.x,opacity=first.material.opacity;
    const origin=first.getWorldPosition(new T.Vector3());
    first.parent!.position.x+=5;
    anim.update(.5,input);
    expect(first.getWorldPosition(new T.Vector3()).distanceTo(origin)).toBeLessThan(.4);
    expect(first.scale.x).toBeGreaterThan(radius);
    expect(first.material.opacity).toBeLessThan(opacity);
    anim.update(2.5,input);
    expect(sprites().every(s=>!s.visible)).toBe(true);
  }
});

test("brief staff trick reuses eight sparks, skips distant effects and disposes the pool",()=>{
  const {anim,b,sprites}=character();
  anim.update(.8,{clip:"sparkle"});
  anim.update(.09,{clip:"sparkle"});
  const pool=sprites();
  expect(pool).toHaveLength(11);
  const sparks=pool.filter(s=>s.visible);
  expect(sparks).toHaveLength(8);
  const crown=b.staff.localToWorld(new T.Vector3(0,.71,0));
  expect(sparks.every(s=>s.position.distanceTo(crown)<.06)).toBe(true);
  anim.update(1,{clip:"idle"});
  expect(pool.every(s=>!s.visible)).toBe(true);
  anim.update(.8,{clip:"sparkle"});
  anim.update(.09,{clip:"sparkle"});
  expect(sprites().every((s,i)=>s===pool[i])).toBe(true);
  anim.update(.2,{clip:"sparkle",lodTier:2});
  expect(pool.every(s=>!s.visible)).toBe(true);
  expect(anim.update(.01,{clip:"sparkle",lodTier:2})).toBe(false);
  anim.dispose();
  expect(sprites()).toHaveLength(0);
});

test("hat tip reaches the brim with the pipe held between the lips",()=>{
  const {anim,b}=character();
  anim.update(1,{clip:"tipHat"});
  const finger=b.handL.localToWorld(new T.Vector3(-.018,-.132,.012));
  const brim=b.hat.localToWorld(new T.Vector3(.196,.002,.181));
  expect(finger.distanceTo(brim)).toBeLessThan(.01);
  expect(b.hat.rotation.x).toBeLessThan(-.1);
  expect(pos(b.pipe).distanceTo(pos(b.mouth))).toBeCloseTo(.015);
});

test("curiosity, chuckling and greeting drive eyes, smile, shoulders and spine",()=>{
  const {anim,rig,b}=character();
  anim.update(1,{clip:"look"});
  expect(b.browL.position.y).toBeGreaterThan(.107);
  expect(b.eyeL.rotation.y).toBeGreaterThan(.01);
  anim.update(.8,{clip:"chuckle"});
  expect(rig.lod0.morphTargetInfluences![0]).toBeGreaterThan(.4);
  expect(rig.lod0.morphTargetInfluences![1]).toBe(1);
  expect(Math.abs(b.shoulderR.rotation.z)).toBeGreaterThan(.02);
  anim.update(1,{clip:"greetHobbit"});
  expect(b.spine.rotation.x).toBeGreaterThan(.27);
  expect(b.head.rotation.x).toBeGreaterThan(.15);
  rig.root.rotation.y=1.7;rig.root.position.set(-8,2,11);
  const lookAt=rig.root.localToWorld(new T.Vector3(-1,1.71,2));
  anim.update(1,{clip:"acknowledge",lookAt});
  expect(b.head.rotation.y).toBeLessThan(-.25);
  expect(b.head.rotation.x).toBeGreaterThan(.15);
  anim.update(1,{clip:"acknowledge",lookAt});
  expect(b.head.rotation.x).toBeCloseTo(0);
});

test("a bump braces on the staff and recovers without changing root placement",()=>{
  const {anim,b,base,rig}=character();
  const input={clip:"stumble",groundOffset:()=>.024} as const;
  anim.update(.5,input);
  expect(b.pelvis.position.x).toBeLessThan(-.07);
  expect(base().y).toBeCloseTo(.024,6);
  anim.update(1.4,input);
  expect(base().y).toBeCloseTo(.024,6);
  expect(b.pelvis.position.x).toBeCloseTo(-.018);
  expect(rig.root.position.length()).toBe(0);
});

test("robe and cloak clear the floor at stride, brace and seat extremes",()=>{
  const {anim,rig}=character();
  const mesh=rig.lod0,v=new T.Vector3();
  for(const input of [
    {clip:"walk",speed:anim.strideLength},
    {clip:"stumble",stumbleProgress:.3},
    {clip:"smoke",seated:true}
  ] as const){
    anim.update(.5,input);
    rig.root.updateMatrixWorld();
    let minY=Infinity;
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,v);
      minY=Math.min(minY,v.y);
    }
    expect(minY,input.clip).toBeGreaterThan(-.005);
  }
});
