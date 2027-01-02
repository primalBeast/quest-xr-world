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

const previewMatrix=new THREE.Matrix4(),previewRotation=new THREE.Matrix4();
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
    const matrix = previewMatrix;
    mesh.getMatrixAt(index,matrix);
    const offset = mesh.userData.offsets[index] as THREE.Vector3;
    // Reuse the original instance transform instead of accumulating rotations.
    const initial = mesh.userData.initialMatrices ??= new Map<number,THREE.Matrix4>();
    if (!initial.has(index)) initial.set(index, matrix.clone().setPosition(offset));
    matrix.copy(initial.get(index));
    if (rotation) matrix.premultiply(previewRotation.makeRotationFromQuaternion(rotation));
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
        if (!(o instanceof THREE.Mesh) || o.material?.isShaderMaterial || o.material?.blending===THREE.AdditiveBlending) return;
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
const east=new THREE.Vector3(1,0,0),south=new THREE.Vector3(0,0,1);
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

  get sweepRadius(){return this.half.length();}
  supported=false;
  supportId="";
  private readonly before=new THREE.Vector3();
  readonly candidates:Solid[]=[];
  readonly pool:Solid[]=[];
  private readonly span=new THREE.Vector3();

  step(dt:number,ground:Floor,solids:Solid[]=[],impact?:(id:string,speed:number)=>void) {
    const {center:c,velocity:v,position:p,rotation:r,spin}=this;
    const old=this.before.copy(c);
    ballisticStep(c,v,dt);
    if (spin.lengthSq()>0) r.premultiply(this.q.setFromAxisAngle(this.axis.copy(spin).normalize(),spin.length()*dt)).normalize();
    const span=this.span.set(this.extent(east),this.extent(up),this.extent(south));
    let support=-Infinity, supportId="";
    // Sweep the centre against each box expanded by the moving half-extents.
    // Test crossed faces even if the final centre is beyond a thin panel.
    for(const {id,box} of solids){
      const {min,max}=box;
      if(c.x+span.x<=min.x && old.x+span.x<=min.x || c.x-span.x>=max.x && old.x-span.x>=max.x ||
         c.z+span.z<=min.z && old.z+span.z<=min.z || c.z-span.z>=max.z && old.z-span.z>=max.z ||
         c.y+span.y<=min.y && old.y+span.y<=min.y)continue;
      if(this.thrown && old.y-span.y<max.y-.001){
        let entry=0,exit=1,face:"x"|"y"|"z"|undefined;
        for(const axis of ["x","y","z"] as const){
          const d=c[axis]-old[axis],lo=min[axis]-span[axis],hi=max[axis]+span[axis];
          if(Math.abs(d)<1e-9){
            if(old[axis]<lo || old[axis]>hi)exit=-1;
            continue;
          }
          const a=(lo-old[axis])/d,b=(hi-old[axis])/d;
          if(Math.min(a,b)>=entry){entry=Math.min(a,b);face=axis;}
          exit=Math.min(exit,Math.max(a,b));
        }
        if(entry>exit)continue;
        if(face && (face!=="y" || v.y>0)){
          const sign=v[face]>0?-1:1;
          const n=this.normal.set(0,0,0);
          n[face]=sign;
          c[face]=sign<0?min[face]-span[face]-.001:max[face]+span[face]+.001;
          if(Math.abs(v[face])>2)impact?.(id,Math.abs(v[face]));
          this.bounce(n,.24);
          continue;
        }
      }
      if(c.x+span.x<=min.x || c.x-span.x>=max.x || c.z+span.z<=min.z || c.z-span.z>=max.z)continue;
      // A release already inside a solid is lifted onto its upper surface.
      if(max.y>support && (c.y+span.y>min.y || old.y-span.y>=max.y)){support=max.y;supportId=id;}
    }
    p.copy(c).sub(this.relative.copy(this.offset).applyQuaternion(r));
    if (!this.thrown) {
      const terrain=ground(p.x,p.z);
      const floor=Math.max(terrain,support);
      const bottom=c.y-span.y;
      if(bottom>floor)return false;
      this.supported=support>terrain;
      this.supportId=this.supported ? supportId : "";
      c.y+=floor-bottom;
      p.y+=floor-bottom;
      if(this.supported)impact?.(supportId,Math.max(2,-v.y));
      return true;
    }
    const terrain=ground(c.x,c.z);
    const y=Math.max(terrain,support);
    if(c.y>y+this.half.length()+.05)return false;
    const n=support>terrain ? this.normal.copy(up) : this.normal.set(
      ground(c.x-.1,c.z)-ground(c.x+.1,c.z),.2,ground(c.x,c.z-.1)-ground(c.x,c.z+.1)).normalize();
    const floor=y+this.extent(n)/n.y;
    if (c.y>floor) return false;
    this.supported=support>terrain;
    this.supportId=this.supported ? supportId : "";
    c.y=floor;
    if(support>terrain && v.y<-2)impact?.(supportId,-v.y);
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
    if(!slow)return false;
    const axis=this.axis.copy(n).applyQuaternion(this.q.copy(r).invert());
    return Math.max(Math.abs(axis.x),Math.abs(axis.y),Math.abs(axis.z))>.99999;
  }
}

export type Solid={id:string;box:THREE.Box3};

const shift=new THREE.Vector3(),box=new THREE.Box3(),matrix=new THREE.Matrix4();
// Collect nearby solid parts once per flight frame, including individual
// plants in a batch. World coordinates keep contacts stable across rebases.
export function nearbySolids(roots:THREE.Object3D[],exclude:string,origin:{x:number;z:number},flight:Flight,dt:number){
  const solids=flight.candidates;
  solids.length=0;
  const radius=flight.sweepRadius+flight.velocity.length()*dt+.2;
  shift.set(origin.x,0,origin.z);
  function add(id:string,geometry:THREE.BufferGeometry,transform:THREE.Matrix4){
    if(!id || id===exclude)return;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    box.copy(geometry.boundingBox!).applyMatrix4(transform).translate(shift);
    if(box.distanceToPoint(flight.center)>radius)return;
    const entry=flight.pool[solids.length]??={id,box:new THREE.Box3()};
    entry.id=id;
    entry.box.copy(box);
    solids.push(entry);
  }
  for(const group of roots)for(const root of group.children){
    if(!root.visible || root.userData.objectId===exclude)continue;
    if(root instanceof THREE.InstancedMesh && root.userData.ids){
      for(let i=0;i<root.count;i++){
        root.getMatrixAt(i,matrix);
        add(root.userData.ids[i],root.geometry,matrix.premultiply(root.matrixWorld));
      }
      continue;
    }
    const id=root.userData.objectId;
    if(!id)continue;
    root.traverseVisible(o=>{
      if(!(o instanceof THREE.Mesh) || o.material?.isShaderMaterial || o.material?.blending===THREE.AdditiveBlending)return;
      if(o instanceof THREE.InstancedMesh){
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,matrix);
          add(id,o.geometry,matrix.premultiply(o.matrixWorld));
        }
      }else add(id,o.geometry,o.matrixWorld);
    });
  }
  return solids;
}
