import * as THREE from "three";
import type { CompositePart } from "../shared/composite.ts";

function geometryFor(shape: CompositePart["shape"]): THREE.BufferGeometry {
  if (shape === "box") return new THREE.BoxGeometry(1, 1, 1);
  if (shape === "sphere") return new THREE.SphereGeometry(0.5, 16, 12);
  if (shape === "cylinder") return new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  if (shape === "cone") return new THREE.ConeGeometry(0.5, 1, 12);
  if (shape === "torus") return new THREE.TorusGeometry(0.4, 0.16, 10, 18);
  if (shape === "capsule") return new THREE.CapsuleGeometry(0.28, 0.55, 4, 10);
  if (shape === "dodecahedron") return new THREE.DodecahedronGeometry(0.5);
  if (shape === "octahedron") return new THREE.OctahedronGeometry(0.5);
  return new THREE.PlaneGeometry(1, 1);
}

export function createComposite(parts: CompositePart[]): THREE.Group {
  const group = new THREE.Group();
  parts.forEach((part, index) => {
    const opacity = part.opacity ?? 1;
    const material = new THREE.MeshStandardMaterial({
      color: part.color,
      roughness: part.roughness ?? 0.62,
      metalness: part.metalness ?? 0.05,
      emissive: part.emissive ?? "#000000",
      emissiveIntensity: part.emissiveIntensity ?? 0,
      transparent: opacity < 1,
      opacity,
    });
    const mesh = new THREE.Mesh(geometryFor(part.shape), material);
    mesh.position.set(part.pos[0], part.pos[1], part.pos[2]);
    mesh.rotation.set(part.rot[0], part.rot[1], part.rot[2]);
    mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.base = {
      y: part.pos[1],
      rx: part.rot[0],
      ry: part.rot[1],
      rz: part.rot[2],
      sx: part.scale[0],
      sy: part.scale[1],
      sz: part.scale[2],
    };
    mesh.userData.anim = part.anim ?? null;
    mesh.name = `part-${index}`;
    group.add(mesh);
  });
  const bounds = new THREE.Box3().setFromObject(group);
  if (Number.isFinite(bounds.min.y)) {
    for (const child of group.children) child.position.y -= bounds.min.y;
    for (const child of group.children) {
      if (child.userData.base) child.userData.base.y = child.position.y;
    }
  }
  group.userData.composite = true;
  return group;
}

export function animateComposite(root: THREE.Object3D, time: number): void {
  root.traverse((child) => {
    const anim = child.userData.anim as CompositePart["anim"] | null;
    const base = child.userData.base as { y: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number } | undefined;
    if (!anim || !base || !(child instanceof THREE.Mesh)) return;
    const wave = Math.sin(time * (anim.speed ?? 1) + (anim.phase ?? 0));
    const amp = anim.amp ?? 0.2;
    if (anim.kind === "bob") child.position.y = base.y + wave * amp;
    if (anim.kind === "spin") child.rotation[anim.axis ?? "y"] = base[`r${anim.axis ?? "y"}` as "rx" | "ry" | "rz"] + time * (anim.speed ?? 1);
    if (anim.kind === "sway") child.rotation.z = base.rz + wave * amp;
    if (anim.kind === "wing_flap") child.rotation.z = base.rz + wave * amp;
    if (anim.kind === "pulse" || anim.kind === "breathe") {
      const scale = 1 + wave * amp;
      child.scale.set(base.sx * scale, base.sy * scale, base.sz * scale);
    }
  });
  const popUntil = Number(root.userData.popUntil ?? 0);
  if (popUntil) {
    const left = popUntil - performance.now();
    const t = Math.max(0, Math.min(1, 1 - left / 300));
    const scale = 0.2 + 0.8 * (1 - Math.pow(1 - t, 3));
    root.scale.setScalar(scale * Number(root.userData.baseScale ?? 1));
    if (left <= 0) root.userData.popUntil = 0;
  }
}
