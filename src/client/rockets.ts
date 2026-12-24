import * as T from "three";
import {targetId} from "./gravity.ts";
import type {XrContext} from "./xr.ts";

export function rockets(ctx:XrContext) {
  const pool=Array.from({length:30},()=>{
    const group=new T.Group();
    group.visible=false;
    const core=new T.Mesh(new T.SphereGeometry(1,12,8),new T.MeshBasicMaterial({
      color:0xffedaa,transparent:true,depthWrite:false,blending:T.AdditiveBlending
    }));
    const plume=new T.Mesh(new T.ConeGeometry(.08,1.5,8),new T.MeshBasicMaterial({
      color:0xff6b13,transparent:true,opacity:.8,depthWrite:false,blending:T.AdditiveBlending
    }));
    plume.rotation.x=Math.PI/2;
    plume.position.z=.76;
    const sparks=new T.InstancedMesh(new T.IcosahedronGeometry(.055),new T.MeshBasicMaterial({color:0xffa442}),32);
    sparks.frustumCulled=false;
    const directions=Array.from({length:32},()=>new T.Vector3().randomDirection().multiplyScalar(2+Math.random()*10));
    group.add(core,plume,sparks);
    ctx.scene.add(group);
    return {group,core,plume,sparks,directions,p:new T.Vector3(),dir:new T.Vector3(),age:0,burst:false};
  });
  const ray=new T.Raycaster(), matrix=new T.Matrix4();
  function fire(start:T.Vector3,dir:T.Vector3) {
    const shot=pool.find(s=>!s.group.visible);
    if(!shot) return;
    const origin=ctx.getOrigin();
    shot.p.set(start.x+origin.x,start.y,start.z+origin.z);
    shot.group.position.copy(start);
    shot.dir.copy(dir);
    shot.age=0;
    shot.burst=false;
    shot.group.quaternion.setFromUnitVectors(new T.Vector3(0,0,-1),dir);
    shot.group.visible=shot.plume.visible=true;
    shot.sparks.visible=false;
    shot.core.scale.setScalar(.095);
    shot.core.material.opacity=1;
    shot.core.material.color.setHex(0xffedaa);
  }
  function salvo(start:T.Vector3,dir:T.Vector3) {
    if (pool.filter(s => !s.group.visible).length < 3) return false;
    const side = new T.Vector3(1,0,0).applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,-1),dir)
    );
    fire(start,dir);
    for (const sign of [-1,1]) {
      fire(start.clone().addScaledVector(side,sign*.12),dir.clone().addScaledVector(side,sign*.085).normalize());
    }
    return true;
  }
  function tick(dt:number,targets:(p:T.Vector3)=>T.Object3D[]) {
    const origin=ctx.getOrigin();
    for(const s of pool) {
      if(!s.group.visible) continue;
      s.age+=dt;
      const pos=s.group.position;
      pos.set(s.p.x-origin.x,s.p.y,s.p.z-origin.z);
      if(!s.burst) {
        if(s.age>3) { s.group.visible=false; continue; }
        ray.set(pos,s.dir);
        ray.far=dt*32;
        const hit=ray.intersectObjects(targets(pos),true).find(h=>targetId(h));
        let step=hit?.distance ?? ray.far;
        let ground=false;
        for(let t=0;t<step;) {
          t=Math.min(t+.12,step);
          if(s.p.y+t*s.dir.y<=ctx.groundY(s.p.x+t*s.dir.x,s.p.z+t*s.dir.z)) {
            step=t; ground=true; break;
          }
        }
        s.p.addScaledVector(s.dir,step);
        pos.addScaledVector(s.dir,step);
        if(!ground && !hit) continue;
        s.age=0;
        s.burst=s.sparks.visible=true;
        s.group.quaternion.identity();
        s.plume.visible=false;
        ctx.effect("boom", s.p);
        void ctx.explode(s.p.clone(),!ground && hit ? targetId(hit) : null).catch(console.error);
      }
      const t=s.age;
      s.core.scale.setScalar(.2+2.6*(1-Math.exp(-10*t)));
      s.core.material.color.setRGB(1,Math.max(.12,1-4*t),Math.max(.02,.55-3*t));
      s.core.material.opacity=Math.max(0,1-2.1*t);
      s.directions.forEach((d,i)=>{
        const distance=(1-Math.exp(-3*t))/3;
        matrix.makeScale(1-t,1-t,1-t).setPosition(d.x*distance,d.y*distance-4.905*t*t,d.z*distance);
        s.sparks.setMatrixAt(i,matrix);
      });
      s.sparks.instanceMatrix.needsUpdate=true;
      if(t>=.92) s.group.visible=false;
    }
  }
  function clear() { for(const s of pool) s.group.visible=false; }
  return {fire,salvo,tick,clear};
}
