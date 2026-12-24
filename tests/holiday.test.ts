import { expect,it,vi } from "vitest";
import * as T from "three";
import { greyAlien,runGrey,restGrey } from "../src/client/greyAlien.ts";
import { SpatialAudio } from "../src/client/audio.ts";
import { TorchModel } from "../src/client/torch.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { runnerAt,runnerId,onRoute,nearRunnerPath } from "../src/shared/runner.ts";

it("adds one runner to legacy saves and respects a new placement",()=>{
  const db=openSqlite(":memory:");
  try {
    const world=openWorld(db), old=world.getState();
    old.objects=old.objects.filter(o=>o.id!==runnerId);
    old.templates=old.templates.filter(o=>o.id!=="village-grey");
    world.restoreFromState(old);
    expect(onRoute(world.objects.get(runnerId)!.position)).toBe(true);
    const saved=world.getState();
    const moved={x:21,y:4,z:38};
    saved.objects.find(o=>o.id===runnerId)!.position=moved;
    world.restoreFromState(saved);
    const actors=world.getState().objects.filter(o=>o.id===runnerId);
    expect(actors).toHaveLength(1);
    expect(actors[0].position).toEqual(moved);
    expect(onRoute(moved)).toBe(false);
  } finally { db.close(); }
});

it("keeps a continuous run cycle on village terrain across origin shifts",()=>{
  const runner=greyAlien();
  for(let i=0;i<300;i++){
    const t=i/10,p=runnerAt(t),q=runnerAt(t+.1);
    expect(Math.hypot(p.x-q.x,p.z-q.z)).toBeCloseTo(.315,2);
    expect(nearRunnerPath(p.x,p.z)).toBe(true);
    runGrey(runner,t,10,150,(x,z)=>x+z);
    expect(runner.position.toArray()).toEqual([p.x-10,p.x+p.z,p.z-150]);
    runner.updateMatrixWorld();
    expect(runner.getObjectByName("foot1")!.matrixWorld.elements.every(Number.isFinite)).toBe(true);
  }
  restGrey(runner);
  expect(runner.getObjectByName("knee1")!.rotation.x).toBeCloseTo(0);
});

it("keeps a flame upright with independent animation and a moving light per hand",()=>{
  const hand=new T.Group(),torch=new TorchModel(),other=new TorchModel();
  hand.add(torch);
  hand.rotation.set(.64,.42,1.3);
  torch.animate(.016,500,false);
  expect(torch.flame.getWorldQuaternion(new T.Quaternion()).angleTo(new T.Quaternion())).toBeCloseTo(0);
  expect(torch.flame.material.uniforms.seconds.value).toBe(.5);
  expect(other.flame.material.uniforms.seconds.value).toBe(0);
  expect(torch.light.intensity).toBeGreaterThan(8);
  const before=torch.light.getWorldPosition(new T.Vector3());
  hand.position.x+=2;
  expect(torch.light.getWorldPosition(new T.Vector3()).x-before.x).toBeCloseTo(2);
});

it("reuses a spatial loop and stops it on removal, mute or distance",()=>{
  const audio=new SpatialAudio();
  const node={connect:vi.fn().mockReturnThis(),start:vi.fn(),stop:vi.fn(),playbackRate:{},
    positionX:{value:0},positionY:{},positionZ:{},gain:{setTargetAtTime:vi.fn()}};
  Object.assign(audio,{clips:new Map([["crackle",{duration:11}]]),master:node,
    ctx:{currentTime:0,createBufferSource:()=>node,createPanner:()=>node,createGain:()=>node}});
  const p={x:6,y:2,z:160};
  audio.fire(0,p,3);
  audio.fire(0,{...p,x:8},5);
  expect(node.start).toHaveBeenCalledTimes(1);
  expect(node.positionX.value).toBe(8);
  audio.fire(0,null,0);
  audio.fire(1,p,8);
  audio.fire(1,p,23);
  audio.fire(4,p,.5,true);
  audio.setMuted(true);
  audio.fire(4,p,.5,true);
  expect(node.stop).toHaveBeenCalledTimes(3);
});

it("resolves blast damage at the running alien rather than its save anchor",()=>{
  const db=openSqlite(":memory:");
  try {
    const world=openWorld(db),actor=world.objects.get(runnerId)!;
    vi.spyOn(Date,"now").mockReturnValue(12000);
    expect(world.explode(actor.position).hit).not.toContain(runnerId);
    expect(world.explode({...runnerAt(12),y:actor.position.y}).hit).toContain(runnerId);
  } finally { vi.restoreAllMocks(); db.close(); }
});
