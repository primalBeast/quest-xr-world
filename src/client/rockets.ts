import * as T from "three";
import {BLAST_RADIUS} from "../shared/structure.ts";
import {targetId} from "./gravity.ts";
import type {XrContext} from "./xr.ts";

export function rockets(ctx:XrContext) {
  // Share the high-frequency detail across the projectile pool.
  const bodyGeometry=new T.LatheGeometry([
    new T.Vector2(0,-.30),new T.Vector2(.046,-.19),new T.Vector2(.056,-.16),
    new T.Vector2(.056,.12),new T.Vector2(.042,.14),new T.Vector2(.065,.19)
  ],12).rotateX(Math.PI/2);
  const bodyMaterial=new T.MeshStandardMaterial({color:0x495565,metalness:.55,roughness:.32});
  const exhaust=new T.CylinderGeometry(.002,.066,1,12,16,true).rotateX(Math.PI/2).translate(0,0,.5);
  const colours=[];
  for(let i=0;i<exhaust.attributes.position.count;i++){
    const t=exhaust.attributes.position.getZ(i);
    colours.push((1-t)**.8,Math.exp(-4*t),Math.exp(-10*t));
  }
  exhaust.setAttribute("color",new T.Float32BufferAttribute(colours,3));
  const jetMaterial=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide});
  const sphere=new T.SphereGeometry(1,16,10);
  const ember=new T.IcosahedronGeometry(1);
  const ring=new T.RingGeometry(.964,1,48).rotateX(Math.PI/2);
  function allocate() {
    const group=new T.Group();
    group.visible=false;
    const body=new T.Mesh(bodyGeometry,bodyMaterial);
    const core=new T.Mesh(sphere,new T.MeshBasicMaterial({
      color:0xffedaa,transparent:true,depthWrite:false,blending:T.AdditiveBlending
    }));
    const plume=new T.Mesh(exhaust,jetMaterial);
    plume.position.z=.18;
    const wave=new T.Mesh(ring,new T.MeshBasicMaterial({
      color:0xffbd61,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending
    }));
    const smoke=new T.InstancedMesh(ember,new T.MeshBasicMaterial({
      transparent:true,depthWrite:false
    }),10);
    smoke.frustumCulled=false;
    const sparks=new T.InstancedMesh(ember,new T.MeshBasicMaterial({
      color:0xffffff,transparent:true,depthWrite:false,blending:T.AdditiveBlending
    }),32);
    sparks.frustumCulled=false;
    for(let i=0;i<32;i++) sparks.setColorAt(i,new T.Color(i%3 ? 0xff6915 : 0xffed99));
    const directions=Array.from({length:32},()=>new T.Vector3().randomDirection().multiplyScalar(2+Math.random()*10));
    group.add(body,core,plume,sparks,wave,smoke);
    ctx.scene.add(group);
    return {group,body,core,plume,sparks,wave,smoke,directions,p:new T.Vector3(),dir:new T.Vector3(),age:0,burst:false};
  }
  const pool: ReturnType<typeof allocate>[]=[];
  const ray=new T.Raycaster(), matrix=new T.Matrix4();
  function fire(start:T.Vector3,dir:T.Vector3) {
    let shot=pool.find(s=>!s.group.visible);
    if (!shot) {
      shot=allocate();
      pool.push(shot);
    }
    const origin=ctx.getOrigin();
    shot.p.set(start.x+origin.x,start.y,start.z+origin.z);
    shot.group.position.copy(start);
    shot.dir.copy(dir);
    shot.age=0;
    shot.burst=false;
    shot.group.quaternion.setFromUnitVectors(new T.Vector3(0,0,-1),dir);
    shot.group.visible=shot.plume.visible=true;
    shot.body.visible=true;
    shot.wave.visible=shot.smoke.visible=shot.sparks.visible=false;
    shot.plume.scale.z=.01;
    shot.core.position.z=.19;
    shot.core.scale.set(.074,.074,.13);
    shot.core.material.opacity=1;
    shot.core.material.color.setHex(0xffedaa);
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
        const shard=ctx.debris && ray.intersectObjects(ctx.debris.targets,false)[0];
        const debrisHit=shard && shard.distance<(hit?.distance??Infinity) ? shard : null;
        let step=debrisHit?.distance ?? hit?.distance ?? ray.far;
        let ground=false;
        for(let t=0;t<step;) {
          t=Math.min(t+.12,step);
          if(s.p.y+t*s.dir.y<=ctx.groundY(s.p.x+t*s.dir.x,s.p.z+t*s.dir.z)) {
            step=t; ground=true; break;
          }
        }
        s.p.addScaledVector(s.dir,step);
        pos.addScaledVector(s.dir,step);
        if(!ground && !hit && !debrisHit) {
          s.plume.scale.z=Math.min(s.age*26,1.5+.25*Math.sin(97*s.age));
          continue;
        }
        s.age=0;
        s.burst=s.sparks.visible=true;
        s.group.quaternion.identity();
        s.plume.visible=s.body.visible=false;
        s.wave.visible=s.smoke.visible=true;
        s.core.position.z=0;
        ctx.effect("boom", s.p);
        ctx.debris?.blast(s.p,BLAST_RADIUS,origin,ground?undefined:debrisHit?.object);
        void ctx.explode(s.p.clone(),!ground && !debrisHit && hit ? targetId(hit) : null).catch(console.error);
      }
      const t=s.age;
      s.core.scale.setScalar(.2+1.6*(1-Math.exp(-10*t)));
      s.core.material.color.setRGB(1,Math.max(.12,1-4*t),Math.max(.02,.55-3*t));
      s.core.material.opacity=Math.max(0,1-2.1*t);
      s.wave.scale.setScalar(.12+(BLAST_RADIUS-.12)*(1-Math.exp(-4*t)));
      s.wave.material.opacity=Math.max(0,.85-t*2);
      s.wave.position.y=.12+t*.55;
      s.smoke.material.color.setRGB(.09+Math.exp(-7*t),.07+.43*Math.exp(-10*t),.065);
      s.smoke.material.opacity=.57*Math.sin(Math.PI*Math.min(1,t/.92));
      s.sparks.material.opacity=1-t;
      s.directions.forEach((d,i)=>{
        const distance=(1-Math.exp(-3*t))/3;
        if(i<10) {
          const r=(.24+.72*Math.sqrt(t))*(1+i%3*.21);
          matrix.makeScale(r,r,r).setPosition(d.x*distance*.63,Math.abs(d.y)*distance*.55+t*1.65,d.z*distance*.63);
          s.smoke.setMatrixAt(i,matrix);
        }
        const width=.032*(1-t);
        matrix.makeScale(width,.108*(1-t),width).setPosition(d.x*distance,d.y*distance-4.905*t*t,d.z*distance);
        s.sparks.setMatrixAt(i,matrix);
      });
      s.smoke.instanceMatrix.needsUpdate=true;
      s.sparks.instanceMatrix.needsUpdate=true;
      if(t>=.92) s.group.visible=false;
    }
  }
  function clear() { for(const s of pool) s.group.visible=false; }
  return {fire,tick,clear};
}
