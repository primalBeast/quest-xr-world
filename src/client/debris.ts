import * as T from "three";
import type { Vec3 } from "../shared/schema.ts";

type Origin=Pick<Vec3,"x"|"z">;
type Part={geometry:T.BufferGeometry; material:T.Material; matrix:T.Matrix4; owned?:boolean};
type Fragment={
  pivot:T.Group; mesh:T.Mesh<T.BufferGeometry,T.Material>; owned:boolean;
  p:T.Vector3; velocity:T.Vector3; spin:T.Vector3; half:T.Vector3;
  age:number; born:number; generation:number; opacity:number; sleeping:boolean;
};

// For single-shell models, separate the original triangles into spatial
// fragments. Preserve UVs, normals and vertex colours, including on rocks.
function split(part:Part,force=false):Part[]{
  const g=part.geometry, pos=g.getAttribute("position"), index=g.getIndex();
  const mid=g.boundingBox!.getCenter(new T.Vector3());
  const bins=Array.from({length:8},()=>[] as number[]);
  const point=new T.Vector3(),sum=new T.Vector3();
  const vertex=(i:number)=>index?index.getX(i):i;
  for(let i=0;i+2<(index?.count??pos.count);i+=3){
    const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
    sum.fromBufferAttribute(pos,a).add(point.fromBufferAttribute(pos,b))
      .add(point.fromBufferAttribute(pos,c)).multiplyScalar(1/3);
    bins[+(sum.x>mid.x)+2*+(sum.y>mid.y)+4*+(sum.z>mid.z)].push(a,b,c);
  }
  const groups=bins.filter(ids=>ids.length);
  // Even a last triangular shard can be bisected along its longest edge.
  let edge:number[]|undefined;
  if(force && groups.length===1){
    const ids=groups[0];
    if(ids.length>3)groups.push(ids.splice(3*Math.floor(ids.length/6)));
    else{
      const length=(i:number)=>point.fromBufferAttribute(pos,ids[i]).distanceToSquared(sum.fromBufferAttribute(pos,ids[(i+1)%3]));
      const i=[0,1,2].sort((a,b)=>length(b)-length(a))[0];
      const a=ids[i],b=ids[(i+1)%3],c=ids[(i+2)%3];
      edge=[a,b];
      groups.splice(0,1,[a,-1,c],[-1,b,c]);
    }
  }
  return groups.map(ids=>{
    const geometry=new T.BufferGeometry();
    for(const key of ["position","normal","uv","color"]){
      const attr=g.getAttribute(key);
      if(!attr)continue;
      const data=new Float32Array(ids.length*attr.itemSize);
      let k=0;
      for(const i of ids)for(let j=0;j<attr.itemSize;j++)data[k++]=i<0
        ? (attr.getComponent(edge![0],j)+attr.getComponent(edge![1],j))*.5 : attr.getComponent(i,j);
      geometry.setAttribute(key,new T.BufferAttribute(data,attr.itemSize));
    }
    geometry.computeBoundingBox();
    return {...part,geometry,owned:true};
  });
}

export function collapseField(scene:T.Scene){
  const pieces:Fragment[]=[];
  const targets:Fragment["mesh"][]=[];
  const basis=new T.Matrix4();
  function remove(i:number){
    const f=pieces[i];
    scene.remove(f.pivot);
    f.mesh.material.dispose();
    if(f.owned)f.mesh.geometry.dispose();
    pieces.splice(i,1);
    targets.splice(i,1);
  }
  function clear(){while(pieces.length)remove(pieces.length-1);}
  function drop(root:T.Object3D,mask:number,origin:Origin,instanceId?:string){
    const parts:Part[]=[];
    root.updateWorldMatrix(true,true);
    root.traverseVisible(node=>{
      if(!(node instanceof T.Mesh) || node.userData.post!==undefined)return;
      const material=node.userData.debrisMaterial ?? (Array.isArray(node.material)?node.material[0]:node.material);
      if(!material || material.isShaderMaterial || material.blending===T.AdditiveBlending)return;
      const geometry=node.geometry as T.BufferGeometry;
      if(!geometry.getAttribute("position"))return;
      if(!geometry.boundingBox)geometry.computeBoundingBox();
      if(node instanceof T.InstancedMesh){
        const selected=instanceId?node.userData.ids?.indexOf(instanceId):undefined;
        if(instanceId && !(selected>=0))return;
        for(let i=selected??0;i<node.count && i<(selected===undefined?24:selected+1);i++){
          const matrix=new T.Matrix4();
          node.getMatrixAt(i,matrix);
          parts.push({geometry,material,matrix:matrix.premultiply(node.matrixWorld)});
        }
      }else if(!instanceId)parts.push({geometry,material,matrix:node.matrixWorld.clone()});
    });
    if(!parts.length)return;
    // Keep whole articulated parts, roof panels and log courses together.
    // Limit heavily decorated models to the largest identifiable components.
    const size=new T.Vector3();
    const rank=(part:Part)=>part.geometry.boundingBox!.getSize(size).lengthSq()*part.matrix.getMaxScaleOnAxis()**2;
    if(parts.length>32)parts.sort((a,b)=>rank(b)-rank(a)).length=32;
    // Large batched facades can contain the entire house in one mesh.
    // Split those too, reserving space for the remaining model parts.
    const fragments:Part[]=[];
    for(const [i,part] of parts.entries()){
      const room=32-fragments.length-(parts.length-i-1);
      const batched=rank(part)>16 && part.geometry.attributes.position.count>300;
      if(parts.length===1 || (batched && room>=8))fragments.push(...split(part));
      else fragments.push(part);
    }
    const center=new T.Box3(),box=new T.Box3();
    for(const part of parts)center.union(box.copy(part.geometry.boundingBox!).applyMatrix4(part.matrix));
    const base=center.getCenter(new T.Vector3());
    const tilt=new T.Vector3();
    for(let i=0;i<4;i++)if(mask&(1<<i))tilt.add(new T.Vector3(i&1?1:-1,0,i&2?1:-1));
    tilt.normalize().applyQuaternion(root.quaternion);
    const born=performance.now();
    spawn(fragments,base,tilt,origin,born);
  }
  function spawn(fragments:Part[],base:T.Vector3,tilt:T.Vector3,origin:Origin,born:number,parent?:Fragment){
    for(const [index,part] of fragments.entries()){
      const bounds=part.geometry.boundingBox!;
      const pivot=new T.Group(),material=part.material.clone();
      material.transparent=true;
      if(part.owned)material.side=T.DoubleSide;
      const mesh=new T.Mesh(part.geometry,material);
      part.matrix.decompose(pivot.position,pivot.quaternion,mesh.scale);
      const half=bounds.getSize(new T.Vector3()).multiply(mesh.scale).multiplyScalar(.5);
      const offset=bounds.getCenter(new T.Vector3()).multiply(mesh.scale);
      mesh.position.copy(offset).negate();
      pivot.position.add(offset.applyQuaternion(pivot.quaternion));
      pivot.add(mesh);
      const p=pivot.position.clone(),radial=p.clone().sub(base);
      const angle=index*2.39996;
      const velocity=radial.multiplyScalar(.85).addScaledVector(tilt,1.8);
      velocity.x+=Math.cos(angle)*.8;
      velocity.z+=Math.sin(angle)*.8;
      velocity.y=Math.max(.3,1.5+velocity.y*.25+Math.sin(angle*3));
      const spin=new T.Vector3(velocity.z,.5+Math.sin(angle),-velocity.x).multiplyScalar(2.3/Math.max(.6,half.length()));
      if(parent){
        velocity.add(parent.velocity);
        spin.addScaledVector(parent.spin,.45);
        material.opacity=parent.mesh.material.opacity;
      }
      p.x+=origin.x;p.z+=origin.z;
      if(pieces.length>=180)remove(0);
      scene.add(pivot);
      pivot.updateMatrixWorld(true);
      targets.push(mesh);
      pieces.push({pivot,mesh,owned:!!part.owned,p,velocity,spin,half,age:parent?.age??0,born,generation:parent?parent.generation+1:0,opacity:parent?.opacity??material.opacity,sleeping:false});
    }
  }
  function strike(node:T.Object3D,direction:T.Vector3,origin:Origin,power=5){
    const i=targets.indexOf(node as Fragment["mesh"]);
    if(i<0)return false;
    const f=pieces[i];
    f.sleeping=false;
    f.velocity.addScaledVector(direction,power/Math.max(1,f.half.length()));
    f.velocity.y+=power*.4;
    f.spin.addScaledVector(new T.Vector3(direction.z,.35,-direction.x),power);
    if(f.generation<5 && f.half.length()>.055){
      f.mesh.updateWorldMatrix(true,false);
      const shards=split({geometry:f.mesh.geometry,material:f.mesh.material,matrix:f.mesh.matrixWorld.clone()},true);
      remove(i);
      spawn(shards,f.pivot.position,new T.Vector3(),origin,f.born,f);
    }
    return true;
  }
  function blast(point:T.Vector3,radius:number,origin:Origin,direct?:T.Object3D){
    // Snapshot before spawning so a single blast never consumes its own shards.
    for(const f of pieces.slice()){
      const delta=f.p.clone().sub(point),d=delta.length();
      if(f.mesh!==direct && d>=radius)continue;
      const force=f.mesh===direct?7:7*(1-d/radius);
      if(force>3)strike(f.mesh,delta.normalize(),origin,force);
      else{
        f.sleeping=false;
        f.velocity.addScaledVector(delta.normalize(),force);
        f.velocity.y+=force*.4;
      }
    }
  }
  function tick(dt:number,origin:Origin,ground:(x:number,z:number)=>number){
    const now=performance.now();
    for(let i=pieces.length-1;i>=0;i--){
      const f=pieces[i],{pivot,p,velocity:v,spin,half}=f;
      f.age=Math.max(f.age+dt,(now-f.born)/1000);
      if(f.age>=8){remove(i);continue;}
      if(!f.sleeping){
        v.y-=9.81*dt;
        p.addScaledVector(v,dt);
        pivot.rotateX(spin.x*dt);pivot.rotateY(spin.y*dt);pivot.rotateZ(spin.z*dt);
        const m=basis.makeRotationFromQuaternion(pivot.quaternion).elements;
        const floor=ground(p.x,p.z)+Math.abs(m[1])*half.x+Math.abs(m[5])*half.y+Math.abs(m[9])*half.z;
        if(p.y<=floor){
          p.y=floor;
          v.y=Math.abs(v.y)*.24;
          v.x*=.68;v.z*=.68;spin.multiplyScalar(.64);
          f.sleeping=v.lengthSq()<.025 && spin.lengthSq()<.04;
        }
      }
      pivot.position.set(p.x-origin.x,p.y,p.z-origin.z);
      f.mesh.material.opacity=f.opacity*(1-T.MathUtils.smoothstep(f.age,5,8));
    }
  }
  return {drop,tick,clear,targets,strike,blast};
}
