import * as THREE from "three";

const vertex=new THREE.Vector3(),ray=new THREE.Raycaster();
const supportBounds = new THREE.Box3();
ray.ray.direction.set(0,-1,0);

function visibleMesh(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh) || !object.visible) return false;
  const material = object.material as THREE.Material | undefined;
  if ((material as THREE.ShaderMaterial | undefined)?.isShaderMaterial || material?.blending === THREE.AdditiveBlending) return false;
  const name = object.name.toLowerCase();
  return !/(helper|hitbox|label|shadow|debug|collider)/.test(name);
}

export function visibleBottom(root: THREE.Object3D) {
  let bottom = Infinity;
  root.updateWorldMatrix(true, true);
  root.traverse((child) => {
    if (!visibleMesh(child)) return;
    const mesh = child as THREE.Mesh;
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      bottom = Math.min(bottom, vertex.y);
    }
  });
  return Number.isFinite(bottom) ? bottom : root.position.y;
}

export function contactFootprint(root: THREE.Object3D) {
  const bottom = visibleBottom(root);
  let radius = 0.18;
  root.traverse((child) => {
    if (!visibleMesh(child)) return;
    const mesh = child as THREE.Mesh;
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (vertex.y > bottom + 0.12) continue;
      radius = Math.max(radius, Math.hypot(vertex.x - root.position.x, vertex.z - root.position.z));
    }
  });
  return radius;
}

export function supportTopAt(support: THREE.Object3D, x: number, z: number, fromY: number) {
  ray.ray.origin.set(x,fromY,z);
  const hits = ray.intersectObject(support, true).filter((hit) => visibleMesh(hit.object));
  return hits[0]?.point.y ?? null;
}

export function seatOnMesh(upper: THREE.Object3D, support: THREE.Object3D) {
  upper.updateWorldMatrix(true, true);
  support.updateWorldMatrix(true, true);
  const bottom = visibleBottom(upper);
  const samples = [
    [upper.position.x, upper.position.z],
    [upper.position.x + 0.12, upper.position.z],
    [upper.position.x - 0.12, upper.position.z],
    [upper.position.x, upper.position.z + 0.12],
    [upper.position.x, upper.position.z - 0.12],
  ];
  // A terrain raise can move the supporting surface above the old bottom.
  const fromY = Math.max(bottom, supportBounds.setFromObject(support).max.y) + 1;
  let top = -Infinity;
  for (const [x, z] of samples) {
    const hit = supportTopAt(support, x, z, fromY);
    if (hit != null) top = Math.max(top, hit);
  }
  if (!Number.isFinite(top)) return null;
  const gap = bottom - top;
  upper.position.y -= gap;
  upper.updateMatrix();
  return gap;
}

// A fading crushed mesh can outlive its physical support. Validate the
// object before consulting cached transforms, even for distant stacks.
export class StackContacts {
  private seated = new Map<string, { upper: THREE.Matrix4; lower: THREE.Matrix4 }>();

  clear() { this.seated.clear(); }
  delete(id: string) { this.seated.delete(id); }

  resolve(id: string, live: boolean, upper?: THREE.Object3D, lower?: THREE.Object3D) {
    if (!live) {
      this.delete(id);
      return false;
    }
    if (!upper || !lower) return true; // Wait for the scene to finish rebuilding.
    upper.updateMatrix();
    lower.updateMatrix();
    const prior = this.seated.get(id);
    if (prior?.lower.equals(lower.matrix) && prior.upper.equals(upper.matrix)) return true;
    if (seatOnMesh(upper, lower) === null) {
      // A sloped roof can miss the short downward samples. Keep the object
      // where it was released while it is still over that support.
      supportBounds.setFromObject(lower);
      const over = upper.position.x >= supportBounds.min.x - 0.25 && upper.position.x <= supportBounds.max.x + 0.25
        && upper.position.z >= supportBounds.min.z - 0.25 && upper.position.z <= supportBounds.max.z + 0.25;
      if (over && upper.position.y >= supportBounds.min.y + 0.45) return true;
      this.delete(id);
      return false;
    }
    const entry = prior ?? { upper: new THREE.Matrix4(), lower: new THREE.Matrix4() };
    entry.upper.copy(upper.matrix);
    entry.lower.copy(lower.matrix);
    this.seated.set(id, entry);
    return true;
  }
}
