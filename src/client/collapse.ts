import * as T from "three";
import { posts } from "../shared/structure.ts";
import type { Vec3 } from "../shared/schema.ts";

const timbers = new T.MeshStandardMaterial({color:0x54301d,roughness:.91});
const postGeometry = new T.BoxGeometry(.26,1,.26);

export function frame(root:T.Group, dock=false, village=false, stall=false) {
  posts(dock,village,stall).forEach((p,i)=>{
    const post=new T.Mesh(postGeometry,timbers);
    post.position.set(p.x,p.y,p.z);
    post.scale.y=p.height;
    post.castShadow=true;
    post.userData.post=i;
    root.add(post);
  });
}

// Separate log courses give the walls actual thickness and individual falling pieces.
export function walls(root:T.Group,body:T.Mesh<T.BoxGeometry,T.Material>) {
  const {width:w,height:h,depth:d}=body.geometry.parameters;
  const front = new T.BoxGeometry(w,h/4-.008,.14);
  const side = new T.BoxGeometry(.14,h/4-.008,d-.28);
  for (let i=0;i<4;i++) for (const sign of [-1,1]) {
    const a=new T.Mesh(front,body.material), b=new T.Mesh(side,body.material);
    a.position.set(0,h*(i+.5)/4,sign*(d/2-.07));
    b.position.set(sign*(w/2-.07),a.position.y,0);
    a.castShadow=b.castShadow=a.receiveShadow=b.receiveShadow=true;
    root.add(a,b);
  }
}

export function syncPosts(root:T.Object3D, mask:number) {
  for (const mesh of root.children) {
    if (mesh.userData.post!==undefined) mesh.visible=!(mask & (1<<mesh.userData.post));
  }
}

export function collapseField(scene:T.Scene) {
  const pieces: {mesh:T.Mesh; p:T.Vector3; v:T.Vector3; spin:T.Vector3; age:number; half:T.Vector3; rest:T.Quaternion; grounded:boolean}[]=[];
  function drop(root:T.Object3D, mask:number, origin:Pick<Vec3,"x"|"z">) {
    root.updateWorldMatrix(true,true);
    const tilt = new T.Vector3();
    for(let i=0;i<4;i++) if(mask & (1<<i)) tilt.add(new T.Vector3(i&1?1:-1,0,i&2?1:-1));
    tilt.normalize().applyQuaternion(root.quaternion);
    for (const child of root.children) {
      if (!(child instanceof T.Mesh) || !child.visible || child.userData.post!==undefined) continue;
      const mesh=child.clone(false);
      mesh.matrixAutoUpdate=true;
      child.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);
      const p=mesh.position.clone();
      const radial=p.clone().sub(root.position);
      const height=radial.y;
      radial.y=0;
      const delay=.03+.08*Math.max(0,height)-.045*radial.dot(tilt);
      const v=radial.multiplyScalar(.58).addScaledVector(tilt,1.4);
      const spin=new T.Vector3(v.z,.22,-v.x).multiplyScalar(1.4);
      p.x+=origin.x; p.z+=origin.z;
      if (pieces.length>=144) scene.remove(pieces.shift()!.mesh);
      scene.add(mesh);
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const half=mesh.geometry.boundingBox!.getSize(new T.Vector3()).multiply(mesh.scale).multiplyScalar(.5);
      // Settle on the broadest face while retaining the building's heading.
      const rest=root.quaternion.clone();
      const axis=half.x<half.z ? new T.Vector3(0,0,1) : new T.Vector3(1,0,0);
      if (half.y>Math.min(half.x,half.z)) rest.multiply(new T.Quaternion().setFromAxisAngle(axis,Math.PI/2));
      pieces.push({mesh,p,v,spin,age:-delay,half,rest,grounded:false});
    }
  }
  const orientation=new T.Matrix4();
  function tick(dt:number,origin:Pick<Vec3,"x"|"z">,ground:(x:number,z:number)=>number) {
    for(let i=pieces.length-1;i>=0;i--) {
      const part=pieces[i];
      const {mesh,p,v,spin,half}=part;
      part.age+=dt;
      if(part.age>6) { scene.remove(mesh); pieces.splice(i,1); continue; }
      if(part.age>0) {
        v.y-=9.81*dt;
        p.addScaledVector(v,dt);
        mesh.rotateX(spin.x*dt); mesh.rotateY(spin.y*dt); mesh.rotateZ(spin.z*dt);
        if (part.grounded) mesh.quaternion.slerp(part.rest,1-Math.exp(-6*dt));
        const m=orientation.makeRotationFromQuaternion(mesh.quaternion).elements;
        const extent=Math.abs(m[1])*half.x+Math.abs(m[5])*half.y+Math.abs(m[9])*half.z;
        const floor=ground(p.x,p.z)+extent;
        if(p.y<floor) {
          part.grounded=true;
          p.y=floor;
          v.y=Math.abs(v.y)*.17;
          v.multiplyScalar(.72);
          spin.multiplyScalar(.72);
        }
        if(part.age>5) mesh.scale.multiplyScalar(Math.exp(-5*dt));
      }
      mesh.position.set(p.x-origin.x,p.y,p.z-origin.z);
    }
  }
  function clear() { for(const p of pieces) scene.remove(p.mesh); pieces.length=0; }
  return {drop,tick,clear};
}
