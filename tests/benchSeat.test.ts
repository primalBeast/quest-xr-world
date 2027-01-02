import { expect, test } from "vitest";
import * as T from "three";
import { BENCH_SEAT_TOP, bridge, seatShireBridge, SHIRE_X, SHIRE_Z } from "../src/shared/shire.ts";
import { SHIRE_HOBBITS } from "../src/shared/shireHobbits.ts";
import { createHobbitRig } from "../src/client/shireHobbitModels.ts";
import { HobbitAnimator } from "../src/client/shireHobbitAnim.ts";
import { createGandalfRig } from "../src/client/shireGandalfModels.ts";
import { GandalfAnimator } from "../src/client/shireGandalfAnim.ts";

function seatHits(root: T.Object3D, mesh: T.SkinnedMesh) {
  root.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);
  const position = mesh.geometry.getAttribute("position");
  const point = new T.Vector3();
  let inside = 0;
  let thighMin = Infinity;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    mesh.applyBoneTransform(i, point);
    mesh.localToWorld(point);
    if (Math.abs(point.x) < 0.98 && point.z > -0.29 && point.z < 0.29 && point.y > 0.49 && point.y < BENCH_SEAT_TOP - 0.004) inside++;
    if (Math.abs(point.x) < 0.7 && point.z > -0.16 && point.z < 0.16 && point.y > 0.3) thighMin = Math.min(thighMin, point.y);
  }
  return { inside, thighMin };
}

test("a seated hobbit rests on the bench with thighs above the seat and shins in front", () => {
  const profile = SHIRE_HOBBITS.find((item) => item.role === "bench-smoker")!;
  const rig = createHobbitRig(profile);
  const anim = new HobbitAnimator(rig, profile, 0);
  for (let i = 0; i < 8; i++) anim.update(0.2, { clip: "smoke", seated: true });
  const height = profile.appearance.height;
  const lift = BENCH_SEAT_TOP - (0.266 * height - 0.083 * height);
  rig.root.position.set(0, lift, 0.16);
  const hit = seatHits(rig.root, rig.lod0);
  expect(hit.inside).toBe(0);
  const thigh = rig.bones.thighL.getWorldPosition(new T.Vector3());
  expect(thigh.y).toBeGreaterThan(BENCH_SEAT_TOP);
  expect(thigh.y).toBeLessThan(BENCH_SEAT_TOP + 0.12);
  const knee = rig.bones.shinL.getWorldPosition(new T.Vector3());
  const foot = rig.bones.footL.getWorldPosition(new T.Vector3());
  expect(knee.z).toBeGreaterThan(0.28);
  expect(foot.y).toBeLessThan(BENCH_SEAT_TOP);
  expect(foot.y).toBeGreaterThan(0.2);
  anim.dispose();
  rig.dispose();
});

test("Gandalf sits clear of the bench seat", () => {
  const rig = createGandalfRig();
  const anim = new GandalfAnimator(rig, 0);
  for (let i = 0; i < 24; i++) anim.update(0.1, { clip: "smoke", seated: true });
  rig.root.position.set(0, 0.32, 0.14);
  const mesh = rig.root.getObjectByName("shire-gandalf-grey-lod0") as T.SkinnedMesh;
  const hit = seatHits(rig.root, mesh);
  expect(hit.inside).toBe(0);
  const foot = rig.bones.footL.getWorldPosition(new T.Vector3());
  expect(foot.z).toBeGreaterThan(0.28);
  expect(foot.y).toBeLessThan(0.5);
  anim.dispose();
  rig.dispose();
});

test("a lifted Shire bridge is seated back on the banks", () => {
  const objects = [{ id: bridge.id, templateId: bridge.id, position: { x: SHIRE_X - 0.07, y: 20.37, z: SHIRE_Z - 61.6 }, props: {} }];
  expect(seatShireBridge(objects)).toBe(true);
  expect(objects[0].position).toEqual({ x: SHIRE_X + bridge.x, y: bridge.y, z: SHIRE_Z + bridge.z });
});
