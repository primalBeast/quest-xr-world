import * as T from "three";
import { expect, test } from "vitest";
import { SHIRE_HOBBITS } from "../src/shared/shireHobbits.ts";
import { createGandalfRig } from "../src/client/shireGandalfModels.ts";
import { createHobbitRig } from "../src/client/shireHobbitModels.ts";
import { modelChoice, residentBands, willowBands, hedgeBands } from "../src/client/shireModelLod.ts";
import { sceneryModel, sceneryRoot, ShireBatches } from "../src/client/shireScenery.ts";

test("distance drives complementary coverage in both directions, with hysteresis for discrete state",()=>{
  for(const [bands,near,mid,hide] of [
    [residentBands,8,28,120],[willowBands,28,70,220],[hedgeBands,22,46,180]
  ] as const){
    for(const [i,d] of [near,mid].entries()){
      for(const previous of [i,i+1]){
        expect(modelChoice(d,bands,previous)).toEqual({tier:previous,level:i,next:i+1,mix:.5});
        const half=bands.stable.crossfade/2;
        expect(modelChoice(d-half,bands,previous).level).toBe(i);
        expect(modelChoice(d+half,bands,previous).level).toBe(i+1);
        expect(modelChoice(d+half/2,bands,previous).mix).toBe(.75);
      }
    }
    expect(modelChoice(hide-bands.stable.crossfade/2,bands)).toMatchObject({level:2,next:-1,mix:.5});
    expect(modelChoice(hide,bands,2).tier).toBe(-1);
  }
});

test("resident fades isolate materials, keep the same skeleton and restore the shared atlas",()=>{
  const first=createHobbitRig(SHIRE_HOBBITS[0]),other=createHobbitRig(SHIRE_HOBBITS[1]);
  const wizard=createGandalfRig();
  const shared=other.lod0.material;
  for(const rig of [first,wizard]){
    const base=rig.lod0.material;
    rig.updateLod(8);
    expect(rig.lod0.visible && rig.lod1.visible && !rig.lod2.visible).toBe(true);
    expect(rig.lod0.material).not.toBe(rig.lod1.material);
    expect(rig.lod0.material).not.toBe(base);
    expect(rig.lod0.skeleton).toBe(rig.lod1.skeleton);
    rig.updateLod(28);
    expect(!rig.lod0.visible && rig.lod1.visible && rig.lod2.visible).toBe(true);
    rig.updateLod(75);
    expect(rig.lod2.visible).toBe(true);
    expect(rig.lod2.material).toBe(base);
    rig.updateLod(120);
    expect([rig.lod0,rig.lod1,rig.lod2].some(m=>m.visible)).toBe(false);
    rig.dispose();
  }
  expect(other.lod0.material).toBe(shared);
  other.dispose();
});

test("matching hobbit variants share topology and tools without sharing pose or tint",()=>{
  const a=createHobbitRig(SHIRE_HOBBITS[0]);
  const b=createHobbitRig(SHIRE_HOBBITS.slice(1).find(p=>p.appearance.sex===SHIRE_HOBBITS[0].appearance.sex)!);
  const g=a.lod1.geometry,h=b.lod1.geometry;
  expect(g.index).toBe(h.index);
  expect(g.attributes.skinIndex).toBe(h.attributes.skinIndex);
  expect(g.attributes.skinWeight).toBe(h.attributes.skinWeight);
  expect(g.attributes.color).not.toBe(h.attributes.color);
  expect(a.skeleton).not.toBe(b.skeleton);
  a.setPropVisible("pipe");b.setPropVisible("pipe");
  expect((a.propR.children[0] as T.Mesh).geometry).toBe((b.propR.children[0] as T.Mesh).geometry);
  a.dispose();
  expect(h.index!.count).toBeGreaterThan(0);
  expect(b.smokePuff()).toBeTruthy();
  b.dispose();
});

test("foliage stays instanced and depth-writing with one proxy set through overlaps and batch growth",()=>{
  for(const [kind,budgets,draws,distance] of [
    ["willow-tree",[1400,450,175],2,28],["hedge",[300,110,50],1,22]
  ] as const){
    for(const [i,budget] of budgets.entries()){
      const parts=sceneryModel(kind,i).children as T.Mesh[];
      expect(parts).toHaveLength(draws);
      expect(parts.reduce((n,m)=>n+m.geometry.index!.count/3,0)).toBeLessThanOrEqual(budget);
    }
    const batches=new ShireBatches();
    const roots=Array.from({length:19},()=>sceneryRoot(kind));
    batches.update(roots,0,0,0);
    const proxy=roots[0].children[0] as T.Mesh;
    batches.update(roots,distance,0,1);
    expect(roots[0].children).toHaveLength(draws);
    expect(roots[0].children[0]).toBe(proxy);
    expect((proxy.material as T.Material).visible).toBe(false);
    const visible=batches.group.children.filter(o=>o.visible) as T.InstancedMesh[];
    expect(visible).toHaveLength(2*draws);
    for(const batch of visible){
      expect(batch.count).toBe(19);
      expect(batch.material).toMatchObject({transparent:false,depthWrite:true});
      expect(batch.instanceColor!.getY(0)-batch.instanceColor!.getX(0)).toBe(.5);
    }
    expect(visible.filter(b=>b.instanceColor!.getX(0)===0)).toHaveLength(draws);
  }
});

test("hedge face variation matches raycast proxies through moves and fades",()=>{
  const batches=new ShireBatches();
  const roots=[0,2.4].map(x=>{
    const root=sceneryRoot("hedge");
    root.position.x=x;
    return root;
  });
  for(const distance of [0,22,46]){
    batches.update(roots,0,distance,0);
    expect(roots[0].children[0].rotation.y).not.toBe(roots[1].children[0].rotation.y);
    for(const batch of batches.group.children as T.InstancedMesh[]){
      if(!batch.visible)continue;
      const matrix=new T.Matrix4();
      roots.forEach((root,i)=>{
        batch.getMatrixAt(i,matrix);
        const proxy=root.children[0];
        proxy.updateWorldMatrix(true,false);
        matrix.elements.forEach((x,j)=>expect(x).toBeCloseTo(proxy.matrixWorld.elements[j],5));
      });
    }
    roots[1].position.x=-1;
  }
});
