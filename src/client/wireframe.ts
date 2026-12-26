import * as THREE from "three";

type Saved = {
  wireframe: boolean;
  map: THREE.Texture | null;
  colorMap: boolean;
};

const saved = new WeakMap<THREE.Material, Saved>();
let enabled = false;

function skip(object: THREE.Object3D) {
  return object.name === "vr-tool-menu" || object.userData.ui === true || object instanceof THREE.Sprite || object instanceof THREE.Points || object instanceof THREE.Line;
}

function applyMaterial(material: THREE.Material) {
  const shaded = material as THREE.MeshStandardMaterial;
  if (!saved.has(material)) {
    saved.set(material, {
      wireframe: Boolean(shaded.wireframe),
      map: shaded.map ?? null,
      colorMap: "map" in shaded,
    });
  }
  if ("wireframe" in shaded) shaded.wireframe = enabled;
  if ("map" in shaded) shaded.map = enabled ? null : saved.get(material)!.map;
  material.needsUpdate = true;
}

function restoreMaterial(material: THREE.Material) {
  const prior = saved.get(material);
  if (!prior) return;
  const shaded = material as THREE.MeshStandardMaterial;
  if ("wireframe" in shaded) shaded.wireframe = prior.wireframe;
  if (prior.colorMap) shaded.map = prior.map;
  material.needsUpdate = true;
}

export function wireframeOn() {
  return enabled;
}

export function applyWireframe(root: THREE.Object3D) {
  root.traverse((child) => {
    if (skip(child)) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (enabled) applyMaterial(material);
      else restoreMaterial(material);
    }
  });
}

export function setWireframe(root: THREE.Object3D, on: boolean) {
  enabled = on;
  applyWireframe(root);
}
