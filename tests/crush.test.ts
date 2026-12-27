import { expect, it } from "vitest";
import * as THREE from "three";
import { Flight, nearbySolids } from "../src/client/gravity.ts";
import { applyPhysicalForce, crushForce, defaultPhysics, readPhysics, supportTop } from "../src/shared/physics.ts";
import type { WorldObject } from "../src/shared/schema.ts";

function body(id: string, templateId: string, name: string, y: number): WorldObject {
  return {
    id, templateId, name,
    position: { x: 0, y, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: {},
    createdAt: "", updatedAt: "",
  };
}

it("gives a boulder far more mass than an elf and the elf far more crushability", () => {
  const boulder = defaultPhysics("granite-rock", "Boulder");
  const elf = defaultPhysics("starlight-rowan", "Rowan the Toymaker Elf");
  expect(boulder.mass).toBeGreaterThan(elf.mass * 5);
  expect(elf.crushability).toBeGreaterThan(boulder.crushability * 5);
});

it("crushes an elf under a dropped boulder and lets the boulder follow the crushed top", () => {
  const boulder = body("rock", "granite-rock", "Boulder", 4);
  const elf = body("elf", "starlight-rowan", "Rowan the Toymaker Elf", 0);
  const force = crushForce(boulder, elf, 8);
  expect(force).toBeGreaterThan(40);
  const hit = applyPhysicalForce(elf, { kind: "crush", force, direction: { x: 0, y: -1, z: 0 } });
  expect(hit.destroyed).toBe(true);
  elf.props.crush = 1;
  const crushedTop = supportTop({ ...elf, props: { ...elf.props, destroyed: false, crush: 1 } }, 1.6);
  expect(crushedTop).toBeLessThan(1.6);
  expect(readPhysics(elf).destroyed).toBe(true);
});

it("does not crush a boulder when a light crate lands on it", () => {
  const crate = body("crate", "crate", "Crate", 2);
  const boulder = body("rock", "granite-rock", "Boulder", 0);
  expect(crushForce(crate, boulder, 6)).toBe(0);
});

it("drops a boulder the rest of the way after its crushed support vanishes", () => {
  const group = new THREE.Group();
  const elf = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8), new THREE.MeshBasicMaterial());
  elf.position.y = 0.8;
  elf.userData.objectId = "elf";
  group.add(elf);
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 0.8, 0.4));
  const flight = new Flight(new THREE.Vector3(0, 3, 0), new THREE.Quaternion(), null, bounds);
  let landed = false;
  for (let i = 0; i < 240 && !landed; i++) {
    landed = flight.step(1 / 60, () => 0, nearbySolids([group], "rock", { x: 0, z: 0 }, flight, 1 / 60));
  }
  expect(flight.supported).toBe(true);
  expect(flight.position.y).toBeGreaterThan(1.4);
  group.remove(elf);
  const falling = new Flight(flight.position.clone(), flight.rotation.clone(), null, bounds);
  let grounded = false;
  for (let i = 0; i < 240 && !grounded; i++) {
    grounded = falling.step(1 / 60, () => 0, nearbySolids([group], "rock", { x: 0, z: 0 }, falling, 1 / 60));
  }
  expect(falling.supported).toBe(false);
  expect(falling.position.y).toBeLessThan(0.05);
  expect(grounded).toBe(true);
});
