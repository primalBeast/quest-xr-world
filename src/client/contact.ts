import * as THREE from "three";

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
    const vertex = new THREE.Vector3();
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
  const vertex = new THREE.Vector3();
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
  const ray = new THREE.Raycaster(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0));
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
  let top = -Infinity;
  for (const [x, z] of samples) {
    const hit = supportTopAt(support, x, z, bottom + 4);
    if (hit != null) top = Math.max(top, hit);
  }
  if (!Number.isFinite(top)) return 0;
  const gap = bottom - top;
  upper.position.y -= gap;
  upper.updateMatrix();
  return gap;
}
