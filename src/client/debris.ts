import * as T from "three";
import type { Vec3 } from "../shared/schema.ts";

type Origin=Pick<Vec3,"x"|"z">;
type Part={geometry:T.BufferGeometry; material:T.Material; matrix:T.Matrix4; owned?:boolean};
type Fragment={
  pivot:T.Group; mesh:T.Mesh<T.BufferGeometry,T.Material>; owned:boolean;
  p:T.Vector3; velocity:T.Vector3; spin:T.Vector3; half:T.Vector3;
  age:number; born:number; opacity:number; sleeping:boolean;
};

// For single-shell models, separate the original triangles into spatial
// fragments. Preserve UVs, normals and vertex colours, including on rocks.
function split(part:Part):Part[]{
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
  return bins.filter(ids=>ids.length).map(ids=>{
    const geometry=new T.BufferGeometry();
    for(const key of ["position","normal","uv","color"]){
      const attr=g.getAttribute(key);
      if(!attr)continue;
      const data=new Float32Array(ids.length*attr.itemSize);
      let k=0;
      for(const i of ids)for(let j=0;j<attr.itemSize;j++)data[k++]=attr.getComponent(i,j);
      geometry.setAttribute(key,new T.BufferAttribute(data,attr.itemSize));
    }
    geometry.computeBoundingBox();
    return {...part,geometry,owned:true};
  });
}

export function collapseField(scene:T.Scene){
  const pieces:Fragment[]=[];
  const basis=new T.Matrix4();
  function remove(i:number){
    const f=pieces[i];
    scene.remove(f.pivot);
    f.mesh.material.dispose();
    if(f.owned)f.mesh.geometry.dispose();
    pieces.splice(i,1);
  }
  function clear(){while(pieces.length)remove(pieces.length-1);}
  function drop(root:T.Object3D,mask:number,origin:Origin,instanceId?:string){
    const parts:Part[]=[];
    root.updateWorldMatrix(true,true);
    root.traverseVisible(node=>{
      if(!(node instanceof T.Mesh) || node.userData.post!==undefined)return;
      const material=Array.isArray(node.material)?node.material[0]:node.material;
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
      p.x+=origin.x;p.z+=origin.z;
      if(pieces.length>=180)remove(0);
      scene.add(pivot);
      pieces.push({pivot,mesh,owned:!!part.owned,p,velocity,spin,half,age:0,born,opacity:material.opacity,sleeping:false});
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
  return {drop,tick,clear};
}
