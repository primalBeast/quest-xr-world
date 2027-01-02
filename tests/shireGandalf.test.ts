import { expect, test } from "vitest";
import { Vector3 } from "three";
import { createGandalfRig } from "../src/client/shireGandalfModels.ts";
import { gandalfPlaces, gandalfTemplate, gandalfWalkableSegment, GANDALF_ID,
  isGandalfWalkable, isShireGandalf } from "../src/shared/shireGandalf.ts";
import { shireHeight, STREAM_Z } from "../src/shared/shire.ts";

test("Gandalf visits local dry ground and crosses only on an intact deck",()=>{
  expect(isShireGandalf(GANDALF_ID)).toBe(true);
  expect(isShireGandalf(gandalfTemplate.id)).toBe(true);
  expect(isShireGandalf("shire-hobbit-0")).toBe(false);
  const height=(x:number,z:number)=>shireHeight(x,z,0);
  const {lanes,benches,...places}=gandalfPlaces;
  for(const p of [...lanes.flat(),...benches,...Object.values(places)]){
    expect(isGandalfWalkable(p.x,p.z,height,true)).toBe(true);
  }
  const cross=(x:number,span:boolean)=>gandalfWalkableSegment(
    {x,z:STREAM_Z-10},{x,z:STREAM_Z+10},height,span);
  expect(cross(0,true)).toBe(true);
  expect(cross(0,false)).toBe(false);
  expect(cross(3,true)).toBe(false);
  expect(isGandalfWalkable(45,STREAM_Z,height,true)).toBe(false);
  expect(isGandalfWalkable(140,0,()=>50,true)).toBe(false);
  expect(isGandalfWalkable(6,43,()=>14.3,false)).toBe(false);
});

test("one visible indexed skin with valid weights, facial controls and prop sockets",()=>{
  const rig=createGandalfRig();
  const {bones,skeleton,lod0,lod1,lod2,nameplate}=rig;
  const tiers=[lod0,lod1,lod2];
  expect(nameplate.visible).toBe(false);
  for(const t of [0,1,2] as const){
    rig.setLod(t);
    rig.updateNameplate(3);
    expect(nameplate.visible).toBe(t===0);
    const m=tiers[t];
    expect(tiers.filter(mesh=>mesh.visible)).toEqual([m]);
    expect(m.skeleton).toBe(skeleton);
    expect(m.material).toBe(lod0.material);
    const {attributes:a,index}=m.geometry;
    expect(index!.count/3).toBeLessThanOrEqual([5600,1400,300][t]);
    expect(index!.array.every(i=>i<a.position.count)).toBe(true);
    for(const attr of Object.values(a))expect(attr.array.every(Number.isFinite)).toBe(true);
    expect(a.skinIndex.array.every(i=>i<skeleton.bones.length)).toBe(true);
    for(let i=0;i<a.skinWeight.count;i++){
      const w=a.skinWeight;
      const sum=w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i);
      if(Math.abs(sum-1)>1e-6)throw Error("Unnormalized skin weight");
    }
  }
  rig.setLod(0);
  rig.setBlink(1);
  expect(lod0.morphTargetInfluences![0]).toBe(1);
  expect(lod0.geometry.morphAttributes.position![0].array.some(v=>v<0)).toBe(true);
  const pos=()=>bones.bowl.getWorldPosition(new Vector3());
  const initial=pos();
  rig.setJawOpen(1);
  expect(pos().y).toBeLessThan(initial.y);
  expect(bones.staff.parent).toBe(bones.handR);
  expect(bones.pipe.parent).toBe(bones.mouth);
  rig.dispose();
});

test("broad wool panels never stretch a single texture column across a fold",()=>{
  const rig=createGandalfRig();
  const {index,attributes:{position,uv}}=rig.lod0.geometry;
  let panels=0;
  for(let i=0;i<index!.count;i+=3){
    const vertices=[index!.getX(i),index!.getX(i+1),index!.getX(i+2)];
    // Wool occupies the top left atlas tile. Ignore narrow trim.
    if(!vertices.every(j=>uv.getX(j)<.25 && uv.getY(j)>.75))continue;
    const x=vertices.map(j=>position.getX(j));
    if(Math.max(...x)-Math.min(...x)<.025)continue;
    const u=vertices.map(j=>uv.getX(j));
    expect(Math.max(...u)-Math.min(...u)).toBeGreaterThan(.001);
    panels++;
  }
  expect(panels).toBeGreaterThan(100);
  rig.dispose();
});
