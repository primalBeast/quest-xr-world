import * as THREE from "three";

export type Weapon = "Gravity" | "Pulse" | "Igniter" | "Rocket Launcher";
export const weapons: Weapon[] = ["Gravity", "Pulse", "Igniter", "Rocket Launcher"];

export function handModel(weapon: Weapon) {
  const group = new THREE.Group();
  group.name = weapon;
  const steel = new THREE.MeshStandardMaterial({ color: 0x354352, metalness: .76, roughness: .32 });
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xcad5de, metalness: .35 });
  const glow = new THREE.MeshBasicMaterial({ color: weapon === "Gravity" ? 0x59ffdc : weapon === "Pulse" ? 0x58aaff : 0xff7625 });
  function barrel(radius: number, length: number, z: number, material: THREE.Material, x = 0, y = 0) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x,y,z);
    group.add(mesh);
  }
  if (weapon === "Rocket Launcher") {
    barrel(.068,.43,-.25,steel);
    for(const z of [-.08,-.32,-.44]) barrel(.076,.035,z,ceramic);
    barrel(.08,.055,-.49,steel);
    barrel(.081,.012,-.48,glow);
    barrel(.058,.008,-.52,new THREE.MeshBasicMaterial({color:0x070911}));
    barrel(.018,.135,-.23,steel,0,.084);
    barrel(.014,.01,-.159,glow,0,.084);
    return group;
  }
  barrel(.044,.18,-.135,steel);
  barrel(.046,.025,-.115,ceramic);
  barrel(.045,.009,-.14,glow);
  barrel(.032,.095,-.24,glow);
  const n = weapon === "Gravity" ? 3 : weapon === "Pulse" ? 2 : 6;
  for (let i=0;i<n;i++) {
    const angle = i*2*Math.PI/n;
    const x = Math.cos(angle)*.044, y = Math.sin(angle)*.044;
    const reach = weapon === "Igniter" ? .085 : .155;
    barrel(.012,reach,-.21-reach/2,ceramic,x,y);
    barrel(.013,.018,-.21-reach,glow,x,y);
  }
  if (weapon === "Pulse") barrel(.023,.14,-.346,steel);
  return group;
}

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
