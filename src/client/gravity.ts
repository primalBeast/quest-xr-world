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
