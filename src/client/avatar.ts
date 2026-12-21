import * as THREE from "three";

function fabricTexture(base: string, weave: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = weave;
  ctx.globalAlpha = 0.28;
  for (let i = 0; i < 128; i += 3) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function skinTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#c99578";
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = `rgba(160,100,80,${0.05 + (i % 5) * 0.02})`;
    ctx.fillRect((i * 17) % 64, (i * 11) % 64, 2, 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function mat(color: string, roughness: number, map?: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, map });
}

function limb(radiusTop: number, radiusBottom: number, length: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 10), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createCharacter(accent = "#3f6458"): THREE.Group {
  const group = new THREE.Group();
  group.name = "player-avatar";
  const skinMap = skinTexture();
  const fleece = fabricTexture(accent, "#2a4038");
  const denim = fabricTexture("#2a3844", "#1b2630");
  const skin = mat("#d7b49a", 0.62, skinMap);
  const hair = mat("#2c241e", 0.72);
  const shirt = mat(accent, 0.88, fleece);
  const pants = mat("#2c3b48", 0.9, denim);
  const leather = mat("#4a3428", 0.55);
  const sole = mat("#1c1a18", 0.7);
  const pack = mat("#3a4638", 0.86, fleece);

  const hips = new THREE.Group();
  hips.position.y = 0.86;
  hips.name = "hips";
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), pants);
  pelvis.scale.set(1.15, 0.7, 0.85);
  pelvis.castShadow = true;
  hips.add(pelvis);

  const torso = new THREE.Group();
  torso.position.y = 0.18;
  torso.name = "torso";
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.46, 14), shirt);
  chest.position.y = 0.3;
  chest.scale.set(1.28, 1, 0.82);
  chest.castShadow = true;
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.145, 0.16, 12), shirt);
  waist.position.y = 0.02;
  waist.castShadow = true;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12), shirt);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.5;
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.016, 6, 14), leather);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = -0.02;
  torso.add(chest, waist, collar, belt);

  const neck = limb(0.045, 0.05, 0.1, skin);
  neck.position.y = 0.56;
  const head = new THREE.Group();
  head.position.y = 0.7;
  head.name = "head";
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 14), skin);
  skull.scale.set(0.94, 1.1, 0.98);
  skull.castShadow = true;
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), skin);
  jaw.position.set(0, -0.05, 0.03);
  jaw.scale.set(0.9, 0.7, 0.85);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), skin);
  nose.position.set(0, -0.01, 0.1);
  nose.scale.set(0.7, 1, 1.2);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skin);
    ear.position.set(side * 0.095, 0, 0);
    ear.scale.set(0.45, 1, 0.7);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), mat("#f4f1ea", 0.35));
    eye.position.set(side * 0.035, 0.02, 0.09);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), mat("#3a4a3a", 0.4));
    iris.position.set(side * 0.035, 0.02, 0.1);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, 0.012), hair);
    brow.position.set(side * 0.036, 0.042, 0.09);
    head.add(ear, eye, iris, brow);
  }
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), hair);
  hairCap.position.y = 0.035;
  hairCap.scale.set(1.04, 0.82, 1.05);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), hair);
  hairBack.position.set(0, -0.02, -0.05);
  hairBack.scale.set(1.05, 0.9, 0.7);
  head.add(skull, jaw, nose, hairCap, hairBack);
  torso.add(neck, head);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.12), pack);
  backpack.position.set(0, 0.28, -0.16);
  backpack.castShadow = true;
  torso.add(backpack);
  hips.add(torso);

  for (const side of [-1, 1] as const) {
    const arm = new THREE.Group();
    arm.name = side < 0 ? "armL" : "armR";
    arm.position.set(side * 0.24, 0.48, 0);
    const upper = limb(0.055, 0.048, 0.3, shirt);
    upper.position.y = -0.15;
    const elbow = new THREE.Group();
    elbow.name = "elbow";
    elbow.position.y = -0.3;
    const forearm = limb(0.046, 0.038, 0.27, shirt);
    forearm.position.y = -0.135;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skin);
    hand.position.y = -0.3;
    hand.scale.set(0.85, 1.2, 0.6);
    hand.castShadow = true;
    elbow.add(forearm, hand);
    arm.add(upper, elbow);
    torso.add(arm);

    const leg = new THREE.Group();
    leg.name = side < 0 ? "legL" : "legR";
    leg.position.set(side * 0.09, 0, 0);
    const thigh = limb(0.086, 0.07, 0.4, pants);
    thigh.position.y = -0.2;
    const knee = new THREE.Group();
    knee.name = "knee";
    knee.position.y = -0.4;
    const calf = limb(0.064, 0.05, 0.38, pants);
    calf.position.y = -0.19;
    const boot = new THREE.Group();
    boot.name = "boot";
    boot.position.y = -0.4;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.12, 10), leather);
    shaft.position.y = 0.02;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.2), leather);
    foot.position.set(0, -0.02, 0.04);
    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.035, 0.08), sole);
    heel.position.set(0, -0.05, -0.04);
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.02, 0.22), sole);
    tread.position.set(0, -0.055, 0.03);
    boot.add(shaft, foot, heel, tread);
    boot.traverse((child) => {
      if (child instanceof THREE.Mesh) child.castShadow = true;
    });
    knee.add(calf, boot);
    leg.add(thigh, knee);
    hips.add(leg);
  }

  group.add(hips);
  group.userData.rig = {
    hips,
    torso,
    head,
    armL: torso.getObjectByName("armL"),
    armR: torso.getObjectByName("armR"),
    legL: hips.getObjectByName("legL"),
    legR: hips.getObjectByName("legR"),
  };
  return group;
}

export function animateCharacter(group: THREE.Group, time: number, moving: boolean, speed: number): void {
  const rig = group.userData.rig as {
    hips: THREE.Group;
    torso: THREE.Group;
    head: THREE.Group;
    armL: THREE.Group;
    armR: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
  };
  if (!rig?.hips) return;
  const phase = time * (moving ? 7.2 : 1.4);
  const stride = moving ? Math.min(0.7, 0.28 + speed * 0.04) : 0.04;
  rig.torso.position.y = 0.18 + Math.sin(time * (moving ? 7.2 : 1.6)) * (moving ? 0.018 : 0.008);
  rig.torso.rotation.y = moving ? Math.sin(phase) * 0.08 : Math.sin(time * 0.4) * 0.03;
  rig.head.rotation.y = Math.sin(time * 0.35) * 0.12;
  rig.head.rotation.x = Math.sin(time * 0.5) * 0.03;
  rig.legL.rotation.x = Math.sin(phase) * stride;
  rig.legR.rotation.x = Math.sin(phase + Math.PI) * stride;
  const kneeL = rig.legL.getObjectByName("knee");
  const kneeR = rig.legR.getObjectByName("knee");
  if (kneeL) kneeL.rotation.x = Math.max(0, -Math.sin(phase)) * (moving ? 0.7 : 0.05);
  if (kneeR) kneeR.rotation.x = Math.max(0, -Math.sin(phase + Math.PI)) * (moving ? 0.7 : 0.05);
  rig.armL.rotation.x = Math.sin(phase + Math.PI) * stride * 0.8;
  rig.armR.rotation.x = Math.sin(phase) * stride * 0.8;
  const elbowL = rig.armL.getObjectByName("elbow");
  const elbowR = rig.armR.getObjectByName("elbow");
  if (elbowL) elbowL.rotation.x = -0.25 - (moving ? 0.15 : 0);
  if (elbowR) elbowR.rotation.x = -0.25 - (moving ? 0.15 : 0);
}
