import { expect, it } from "vitest";
import * as THREE from "three";
import { applyWireframe, setWireframe, wireframeOn } from "../src/client/wireframe.ts";

it("turns world meshes into untextured wireframes and restores them", () => {
  const scene = new THREE.Scene();
  const map = new THREE.Texture();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map, color: "#884422" }));
  scene.add(mesh);
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map }));
  menu.name = "vr-tool-menu";
  menu.userData.ui = true;
  scene.add(menu);

  setWireframe(scene, true);
  expect(wireframeOn()).toBe(true);
  expect((mesh.material as THREE.MeshStandardMaterial).wireframe).toBe(true);
  expect((mesh.material as THREE.MeshStandardMaterial).map).toBeNull();
  expect((menu.material as THREE.MeshBasicMaterial).map).toBe(map);

  const later = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map }));
  scene.add(later);
  applyWireframe(later);
  expect((later.material as THREE.MeshStandardMaterial).wireframe).toBe(true);

  setWireframe(scene, false);
  expect((mesh.material as THREE.MeshStandardMaterial).wireframe).toBe(false);
  expect((mesh.material as THREE.MeshStandardMaterial).map).toBe(map);
  expect((later.material as THREE.MeshStandardMaterial).map).toBe(map);
});
