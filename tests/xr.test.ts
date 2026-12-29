import { menuCommand, menuPosition, WORLD_BUTTONS, travelCommand, MENU_CANVAS_HEIGHT } from "../src/client/xr.ts";
import { describe, expect, it } from "vitest";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import * as THREE from "three";
import {
  faceButtonAction,
  groundedRigY,
  headsetWorldForward,
  menuFaceAngles,
  snapTurn,
  stickAxes,
  stickMove,
  teleportRigXZ,
} from "../src/shared/xrControls.ts";

describe("xr rig grounding", () => {
  it("places the rig on terrain height at any x,z and never leaves it at y = 0", () => {
    const rules = defaultBiomeRules();
    const deltas = new Map();
    for (const [x, z] of [[0, 62], [6, 68], [6, 146], [6, 158]] as const) {
      const height = sampleHeight(x, z, rules, deltas);
      expect(height).toBeGreaterThan(rules.waterLevel);
      const rigY = groundedRigY(height, 0, true);
      expect(rigY).toBeCloseTo(height, 5);
      expect(rigY).toBeGreaterThan(1);
    }
    const start = sampleHeight(6, 68, rules, deltas);
    const moved = sampleHeight(6, 80, rules, deltas);
    expect(groundedRigY(moved, 0, true)).toBeCloseTo(moved, 5);
    expect(groundedRigY(start, 0, true)).not.toBe(0);
    expect(groundedRigY(start, 0, false)).toBeCloseTo(start + 1.6, 5);
    expect(groundedRigY(start, 0.8, true)).toBeCloseTo(start + 0.8, 5);
    expect(groundedRigY(start, 0, true, 12)).toBeCloseTo(start - 12, 5);
    expect(groundedRigY(start, 0, true, 1.6)).toBeCloseTo(start, 5);
  });
});

describe("vr menu facing", () => {
  it("points the menu front face at the headset when the rig is far from the origin", () => {
    const scene = new THREE.Scene();
    const xrRig = new THREE.Group();
    xrRig.position.set(-74, 7.8, 32);
    xrRig.rotation.y = 1.2;
    scene.add(xrRig);
    xrRig.updateMatrixWorld(true);

    const xrCam = new THREE.PerspectiveCamera();
    xrCam.position.set(0, 1.6, 0);
    expect(xrCam.parent).toBeNull();

    const eye = xrCam.position.clone();
    xrRig.localToWorld(eye);
    expect(eye.distanceTo(new THREE.Vector3(0, 1.6, 0))).toBeGreaterThan(10);

    const menu = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.28));
    scene.add(menu);
    menu.position.set(-73.6, 9.1, 32.4);
    const delta = eye.clone().sub(menu.position);
    const facing = menuFaceAngles(delta.x, delta.y, delta.z);
    menu.rotation.order = "YXZ";
    menu.rotation.y = facing.yaw;
    menu.rotation.x = facing.pitch;
    menu.rotation.z = 0;
    menu.updateMatrixWorld(true);

    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(menu.getWorldQuaternion(new THREE.Quaternion()));
    const towardEyes = eye.clone().sub(menu.position).normalize();
    expect(normal.dot(towardEyes)).toBeGreaterThan(0.9999);
  });
});

describe("vr headset forward", () => {
  it("rotates the look direction by the rig without using the camera world matrix", () => {
    const rig = new THREE.Group();
    rig.rotation.y = Math.PI;
    rig.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera();
    camera.quaternion.identity();
    expect(camera.parent).toBeNull();
    const forward = headsetWorldForward(camera.quaternion, rig.quaternion);
    expect(forward.x).toBeCloseTo(0, 5);
    expect(forward.z).toBeCloseTo(1, 5);
  });
});

describe("quest controller mapping", () => {
  it("reads thumbsticks with deadzone, snap turn, and face buttons", () => {
    expect(stickAxes([0.05, -0.04, 0.08, 0.02])).toEqual({ x: 0, y: 0 });
    expect(stickAxes([0, 0, 0.8, -0.6])).toEqual({ x: 0.8, y: -0.6 });
    expect(stickAxes([0.7, -0.5])).toEqual({ x: 0.7, y: -0.5 });
    const turned = snapTurn(0.9, true);
    expect(turned.yawDelta).toBeCloseTo(-Math.PI / 6, 5);
    expect(turned.armed).toBe(false);
    expect(snapTurn(0.9, false).yawDelta).toBe(0);
    expect(snapTurn(0.1, false).armed).toBe(true);
    const buttons = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }, { pressed: true }, { pressed: false }];
    expect(faceButtonAction("right", buttons)).toBe("jump");
    expect(faceButtonAction("left", buttons)).toBe("spawn");
    const alt = [{ pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }, { pressed: false }, { pressed: true }];
    expect(faceButtonAction("right", alt)).toBe("blast");
    expect(faceButtonAction("left", alt)).toBe("island");
  });

  it("moves forward when the Quest stick is pushed forward, including after a rig turn", () => {
    const ahead = stickMove(0, -1, 0, -1);
    expect(ahead.z).toBeLessThan(-0.9);
    expect(Math.abs(ahead.x)).toBeLessThan(0.05);
    const right = stickMove(1, 0, 0, -1);
    expect(right.x).toBeGreaterThan(0.9);
    const turned = stickMove(0, -1, 1, 0);
    expect(turned.x).toBeGreaterThan(0.9);
    const back = stickMove(0, 1, 0, -1);
    expect(back.z).toBeGreaterThan(0.9);
  });

  it("lands the headset on the teleport target instead of offsetting by the rig", () => {
    const rules = defaultBiomeRules();
    const height = sampleHeight(6, 146, rules, new Map());
    const rig = teleportRigXZ(6, 146, 0.2, -0.1, Math.PI);
    expect(height).toBeGreaterThan(rules.waterLevel);
    expect(rig.x).toBeCloseTo(6.2, 5);
    expect(rig.z).toBeCloseTo(145.9, 5);
    expect(groundedRigY(height, 0, true)).toBeCloseTo(height, 5);
  });
});

describe("stationary VR panel", () => {
  it("opens three metres along headset gaze including rig yaw and physical head offset", () => {
    const rig = new THREE.Group();
    rig.position.set(-74, 8, 32);
    rig.rotation.y = 1.2;
    const camera = new THREE.Camera();
    camera.position.set(.6, 1.7, -.4);
    camera.rotation.set(.25, -.4, 0);
    const centre = menuPosition(rig, camera, new THREE.Vector3());
    const eye = rig.localToWorld(camera.position.clone());
    expect(centre.distanceTo(eye)).toBeCloseTo(3);
    const gaze = new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion).applyQuaternion(rig.quaternion);
    expect(centre.sub(eye).normalize().dot(gaze)).toBeCloseTo(1);
  });

  it("hits Exit VR with the right ray and ignores padding and inter-row gaps", () => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.1,2.13*1280/1040));
    panel.position.z = -3;
    panel.updateMatrixWorld();
    const origin = new THREE.Vector3(.35,-.25,0);
    const target = new THREE.Vector3((753/1024-.5)*2.1,(.5-833/MENU_CANVAS_HEIGHT)*2.13*MENU_CANVAS_HEIGHT/1040,-3);
    const uv = new THREE.Raycaster(origin,target.sub(origin).normalize()).intersectObject(panel)[0].uv!;
    expect(menuCommand(uv.x,uv.y)).toBe("Exit VR");
    expect(menuCommand(.25,.96)).toBeNull();
    expect(menuCommand(.25,1-140/MENU_CANVAS_HEIGHT)).toBeNull();
    expect(menuCommand(.75,1-107/MENU_CANVAS_HEIGHT)).toBe("Playing");
    expect(menuCommand(.75,1-767/MENU_CANVAS_HEIGHT)).toBe("Headlamp");
    expect(menuCommand(.25,1-833/MENU_CANVAS_HEIGHT)).toBe("Wireframe");
  });
});

it("keeps a rocky alpine shoulder below a snow-covered summit", () => {
  const rules = defaultBiomeRules();
  const heights = Array.from({length:36},(_,i)=>sampleHeight(18,-8+i,rules,new Map()));
  expect(heights[0]).toBeGreaterThan(rules.snowLine+16);
  expect(heights.some(h=>h>rules.treeLine && h<rules.snowLine)).toBe(true);
  expect(heights[35]).toBeLessThan(rules.treeLine);
});

it("routes both VR destination names and Next World without a write permission",async()=>{
  const visits:string[]=[];
  const ctx={
    visitShire:async()=>{visits.push("shire");},
    visitCafe:async()=>{visits.push("cafe");},
    visitMall:async()=>{visits.push("mall");},
    visitIsland:async()=>{visits.push("island");},
    cycleWorld:async()=>{visits.push("next");}
  };
  for (const [x,y] of [[250,107],[750,107],[750,173],[250,239],[250,305]]) {
    const button=menuCommand(x/1024,1-y/MENU_CANVAS_HEIGHT,WORLD_BUTTONS);
    await travelCommand(button!,ctx)?.();
  }
  expect(visits).toEqual(["mall","island","next","cafe","shire"]);
  expect(travelCommand("Delete",ctx)).toBeUndefined();
});
