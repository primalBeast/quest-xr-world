import { expect, it } from "vitest";
import * as THREE from "three";
import { greyAlien } from "../src/client/greyAlien.ts";
import { alienRuns, livePosition, runnerId } from "../src/shared/runner.ts";

it("gives each alien its own opaque materials", () => {
  const a = greyAlien();
  const b = greyAlien();
  const matA = (a.getObjectByName("torso")!.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
  const matB = (b.getObjectByName("torso")!.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
  expect(matA).not.toBe(matB);
  matA.transparent = true;
  matA.opacity = 0.08;
  expect(matB.transparent).toBe(false);
  expect(matB.opacity).toBe(1);
});

it("lets a newly added alien run while a relocated original stays put", () => {
  expect(alienRuns({ id: runnerId, templateId: "village-grey", position: { x: 6, y: 4, z: 166.4 } })).toBe(true);
  expect(alienRuns({ id: runnerId, templateId: "village-grey", position: { x: 21, y: 4, z: 38 } })).toBe(false);
  const spawned = { id: "obj_new_alien", templateId: "village-grey", position: { x: -4, y: 7, z: 70 } };
  expect(alienRuns(spawned)).toBe(true);
  const live = livePosition(spawned, () => 7);
  expect(Math.hypot(live.x - spawned.position.x, live.z - spawned.position.z)).toBeGreaterThan(1);
});
