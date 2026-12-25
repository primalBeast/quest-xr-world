import * as THREE from "three";

export type Gun = "Gravity" | "Pulse" | "Igniter" | "Rocket Launcher";
export type Weapon = Gun | "Torch";
export const guns: Gun[] = ["Gravity", "Pulse", "Igniter", "Rocket Launcher"];
export const weapons: Weapon[] = [...guns, "Torch"];

export function launchVelocity(local: THREE.Vector3, yaw: THREE.Quaternion) {
  if (local.length() < 1.15) return null;
  return local.clone().applyQuaternion(yaw).multiplyScalar(3.5).clampLength(0,24);
}

export function ballisticStep(position: THREE.Vector3, velocity: THREE.Vector3, dt: number) {
  position.addScaledVector(velocity,dt);
  position.y -= 4.905*dt*dt;
  velocity.y -= 9.81*dt;
}

export function targetId(hit: THREE.Intersection) {
  if (hit.instanceId !== undefined && hit.object.userData.ids) return hit.object.userData.ids[hit.instanceId] as string;
  let id: string | undefined;
  for (let node: THREE.Object3D | null = hit.object; node; node = node.parent) {
    if (!node.visible || node instanceof THREE.Points) return null;
    id ??= node.userData.objectId;
  }
  return id ?? null;
}

// Instanced trees share an index between the trunk and every foliage batch.
export function preview(roots: THREE.Object3D[], id: string, point: THREE.Vector3, rotation?: THREE.Quaternion) {
  for (const root of roots) {
    for (const child of root.children) {
      if (child.userData.objectId === id && child.visible) {
        child.position.copy(point);
        if (rotation) {
          child.quaternion.copy(rotation);
          if (child.userData.restRotation) child.quaternion.multiply(child.userData.restRotation);
        }
        child.updateMatrix();
        child.updateMatrixWorld(true);
        return true;
      }
    }
  }
  if (!id.startsWith("veg:")) return false;
  let found = false;
  for (const root of roots) for (const mesh of root.children) {
    if (!(mesh instanceof THREE.InstancedMesh)) continue;
    const index = mesh.userData.ids?.indexOf(id) ?? -1;
    if (index < 0) continue;
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(index,matrix);
    const offset = mesh.userData.offsets[index] as THREE.Vector3;
    // Reuse the original instance transform instead of accumulating rotations.
    const initial = mesh.userData.initialMatrices ??= new Map<number,THREE.Matrix4>();
    if (!initial.has(index)) initial.set(index, matrix.clone().setPosition(offset));
    matrix.copy(initial.get(index));
    if (rotation) matrix.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(rotation));
    matrix.elements[12]+=point.x;
    matrix.elements[13]+=point.y;
    matrix.elements[14]+=point.z;
    mesh.setMatrixAt(index,matrix);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
    found = true;
  }
  return found;
}

// Keep the pivot's offset from the actual ray contact, including for an
// individual plant in a batch. A hit on a roof must not move the foundation.
export function grabOffset(roots: THREE.Object3D[], id:string, hit:THREE.Vector3, lift:boolean) {
  const offset=new THREE.Vector3();
  for (const group of roots) {
    const root=group.children.find(c=>c.userData.objectId===id);
    if (root) return offset.copy(root.position).sub(hit).setY(root.position.y-hit.y+(lift?.3048:0));
    for (const mesh of group.children) {
      if (!(mesh instanceof THREE.InstancedMesh)) continue;
      const i=mesh.userData.ids?.indexOf(id) ?? -1;
      if (i<0) continue;
      const matrix=new THREE.Matrix4();
      mesh.getMatrixAt(i,matrix);
      offset.setFromMatrixPosition(matrix).sub(mesh.userData.offsets[i]).sub(hit);
      if (lift) offset.y+=.3048;
      return offset;
    }
  }
  return offset;
}

// Measure bounds once in the saved rotation frame. Child transforms include
// authored yaw and scale. Ignore particles, lights and other non-solid helpers.
export function bodyBounds(roots:THREE.Object3D[],id:string,position:THREE.Vector3,rotation:THREE.Quaternion) {
  const local=new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(position).invert();
  const box=new THREE.Box3(), temp=new THREE.Box3(), matrix=new THREE.Matrix4();
  for (const group of roots) for (const root of group.children) {
    if (root.userData.objectId===id) {
      root.updateWorldMatrix(true,true);
      root.traverseVisible(o=>{
        if (!(o instanceof THREE.Mesh) || o.material?.transparent && !o.material.depthWrite) return;
        const shape=o instanceof THREE.InstancedMesh ? o : o.geometry;
        if (!shape.boundingBox) shape.computeBoundingBox();
        box.union(temp.copy(shape.boundingBox!).applyMatrix4(matrix.multiplyMatrices(local,o.matrixWorld)));
      });
    } else if (root instanceof THREE.InstancedMesh) {
      const index=root.userData.ids?.indexOf(id) ?? -1;
      if (index<0) continue;
      root.getMatrixAt(index,matrix);
      if (!root.geometry.boundingBox) root.geometry.computeBoundingBox();
      box.union(temp.copy(root.geometry.boundingBox!).applyMatrix4(matrix.premultiply(local)));
    }
  }
  return box;
}

const up=new THREE.Vector3(0,1,0);
type Floor=(x:number,z:number)=>number;

export class Flight {
  readonly center:THREE.Vector3;
  readonly velocity:THREE.Vector3;
  readonly thrown:boolean;
  private readonly offset:THREE.Vector3;
  private readonly half:THREE.Vector3;
  private readonly spin=new THREE.Vector3();
  private readonly relative=new THREE.Vector3();
  private readonly normal=new THREE.Vector3();
  private readonly q=new THREE.Quaternion();
  private readonly axis=new THREE.Vector3();
  private readonly radius:number;

  constructor(readonly position:THREE.Vector3, readonly rotation:THREE.Quaternion,
    launch:THREE.Vector3|null, bounds:THREE.Box3) {
    this.velocity=launch?.clone() ?? new THREE.Vector3();
    this.thrown=!!launch;
    this.offset=bounds.getCenter(new THREE.Vector3());
    this.half=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
    this.radius=Math.max(.1,this.half.length()/Math.sqrt(3));
    this.center=this.offset.clone().applyQuaternion(rotation).add(position);
    if (launch) this.spin.crossVectors(up,launch).multiplyScalar(.32/this.radius).clampLength(0,9);
  }

  // Project the rotated box onto the surface normal for ground clearance.
  extent(normal:THREE.Vector3) {
    const a=this.axis.copy(normal).applyQuaternion(this.q.copy(this.rotation).invert());
    return Math.abs(a.x)*this.half.x+Math.abs(a.y)*this.half.y+Math.abs(a.z)*this.half.z;
  }

  bounce(n:THREE.Vector3, restitution:number) {
    const speed=Math.max(0,-this.velocity.dot(n));
    if (!speed) return;
    this.velocity.addScaledVector(n,speed);
    // Coulomb friction limits the change in tangential momentum at contact.
    const impulse=speed*(1+restitution);
    this.velocity.setLength(Math.max(0,this.velocity.length()-.54*impulse));
    this.spin.lerp(this.axis.crossVectors(n,this.velocity).multiplyScalar(1/this.radius).clampLength(0,10),
      Math.min(.65,impulse*.13));
    this.velocity.addScaledVector(n,speed*restitution);
  }

  step(dt:number,ground:Floor) {
    const {center:c,velocity:v,position:p,rotation:r,spin}=this;
    ballisticStep(c,v,dt);
    if (spin.lengthSq()>0) r.premultiply(this.q.setFromAxisAngle(this.axis.copy(spin).normalize(),spin.length()*dt)).normalize();
    p.copy(c).sub(this.relative.copy(this.offset).applyQuaternion(r));
    if (!this.thrown) {
      const floor=ground(p.x,p.z);
      const bottom=c.y-this.extent(up);
      if (bottom>floor) return false;
      p.y+=floor-bottom;
      return true;
    }
    const y=ground(c.x,c.z);
    if (c.y>y+this.half.length()+.05) return false;
    const n=this.normal.set(ground(c.x-.1,c.z)-ground(c.x+.1,c.z),.2,
      ground(c.x,c.z-.1)-ground(c.x,c.z+.1)).normalize();
    const floor=y+this.extent(n)/n.y;
    if (c.y>floor) return false;
    c.y=floor;
    this.bounce(n,v.dot(n)<-1.8 ? .22 : 0);
    spin.multiplyScalar(Math.exp(-dt*4));
    const slow=v.lengthSq()<.04 && spin.lengthSq()<1;
    if (slow) {
      // Settle on the nearest face instead of balancing on a corner.
      const a=this.axis.copy(n).applyQuaternion(this.q.copy(r).invert());
      const key=Math.abs(a.y)>=Math.max(Math.abs(a.x),Math.abs(a.z)) ? "y" : Math.abs(a.x)>Math.abs(a.z) ? "x" : "z";
      const sign=Math.sign(a[key]);
      a.setScalar(0).setComponent(key==="x"?0:key==="y"?1:2,sign).applyQuaternion(r);
      const target=this.q.setFromUnitVectors(a,n).multiply(r);
      r.rotateTowards(target,dt*5);
      c.y=y+this.extent(n)/n.y;
      spin.setScalar(0);
    }
    p.copy(c).sub(this.relative.copy(this.offset).applyQuaternion(r));
    return slow && this.axis.copy(n).applyQuaternion(this.q.copy(r).invert()).toArray().some(x=>Math.abs(x)>.99999);
  }
}
