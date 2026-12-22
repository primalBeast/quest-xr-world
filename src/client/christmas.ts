import * as THREE from "three";
import { CHRISTMAS_ISLAND, sampleHeight } from "../shared/terrain.ts";
import type { BiomeRules, TerrainChunkDelta } from "../shared/schema.ts";

export interface ChristmasWorld {
  group: THREE.Group;
  snow: THREE.Points;
  flames: THREE.Mesh[];
  smoke: THREE.Points[];
  lights: THREE.PointLight[];
}

function heightAt(x: number, z: number, rules: BiomeRules, deltas: Map<string, TerrainChunkDelta>): number {
  return sampleHeight(x, z, rules, deltas);
}

function cottage(x: number, z: number, y: number, rot: number): THREE.Group {
  const group = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: "#6d4a32", roughness: 0.86 });
  const stone = new THREE.MeshStandardMaterial({ color: "#8a847c", roughness: 0.9 });
  const snow = new THREE.MeshStandardMaterial({ color: "#f4f7fb", roughness: 0.78 });
  const wood = new THREE.MeshStandardMaterial({ color: "#4a2e1c", roughness: 0.8 });
  const glow = new THREE.MeshStandardMaterial({ color: "#ffcc77", emissive: "#ffb24a", emissiveIntensity: 1.6, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.4, 3.4), wall);
  body.position.y = 1.2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.45, 3.6), stone);
  base.position.y = 0.22;
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 2.3), snow);
  roofL.position.set(0, 2.85, 0.85);
  roofL.rotation.x = 0.62;
  const roofR = roofL.clone();
  roofR.position.z = -0.85;
  roofR.rotation.x = -0.62;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, 0.08), wood);
  door.position.set(0, 0.85, 1.74);
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 6, 12), new THREE.MeshStandardMaterial({ color: "#1f6b32", roughness: 0.7 }));
  wreath.position.set(0, 1.15, 1.8);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, 0.45), stone);
  chimney.position.set(1.3, 3.3, -0.4);
  for (const wx of [-1.2, 1.2]) {
    const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.06), glow);
    windowMesh.position.set(wx, 1.45, 1.74);
    group.add(windowMesh);
  }
  const lights = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.03, 5, 18),
    new THREE.MeshStandardMaterial({ color: "#ff5a6a", emissive: "#ff8844", emissiveIntensity: 1.4 }),
  );
  lights.rotation.x = Math.PI / 2;
  lights.position.y = 2.45;
  for (let i = 0; i < 5; i++) {
    const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.28, 5), snow);
    icicle.position.set(-1.6 + i * 0.8, 2.35, 1.55);
    icicle.rotation.x = Math.PI;
    group.add(icicle);
  }
  group.add(body, base, roofL, roofR, door, wreath, chimney, lights);
  group.position.set(x, y, z);
  group.rotation.y = rot;
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const tiny = child.geometry.type === "ConeGeometry" || child.geometry.type === "TorusGeometry";
    child.castShadow = !tiny && child !== door;
    child.receiveShadow = true;
    child.matrixAutoUpdate = false;
    child.updateMatrix();
  });
  group.matrixAutoUpdate = true;
  return group;
}

function firePit(x: number, z: number, y: number): { group: THREE.Group; flame: THREE.Mesh; light: THREE.PointLight } {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: "#6f6a64", roughness: 0.92 });
  for (let i = 0; i < 8; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), stone);
    const a = (i / 8) * Math.PI * 2;
    rock.position.set(Math.cos(a) * 0.55, 0.12, Math.sin(a) * 0.55);
    group.add(rock);
  }
  const logMat = new THREE.MeshStandardMaterial({ color: "#3a2418", roughness: 0.9 });
  for (const rot of [0.4, -0.5, 1.2]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 6), logMat);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = rot;
    log.position.y = 0.16;
    group.add(log);
  }
  const ember = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 12),
    new THREE.MeshStandardMaterial({ color: "#ff6a22", emissive: "#ff3b10", emissiveIntensity: 1.8 }),
  );
  ember.rotation.x = -Math.PI / 2;
  ember.position.y = 0.08;
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.7, 7),
    new THREE.MeshStandardMaterial({ color: "#ffb347", emissive: "#ff6a1a", emissiveIntensity: 2.2, transparent: true, opacity: 0.88 }),
  );
  flame.position.y = 0.5;
  const light = new THREE.PointLight("#ff8a3a", 2.4, 14, 2);
  light.position.y = 0.8;
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.32), new THREE.MeshStandardMaterial({ color: "#5a3b28", roughness: 0.86 }));
  bench.position.set(0, 0.28, 1.15);
  const benchSnow = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.05, 0.34), new THREE.MeshStandardMaterial({ color: "#f2f6fa", roughness: 0.8 }));
  benchSnow.position.set(0, 0.38, 1.15);
  group.add(ember, flame, light, bench, benchSnow);
  group.position.set(x, y, z);
  return { group, flame, light };
}

function heroTree(x: number, z: number, y: number): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 2.2, 8), new THREE.MeshStandardMaterial({ color: "#5a3824", roughness: 0.9 }));
  trunk.position.y = 1.1;
  group.add(trunk);
  for (let i = 0; i < 6; i++) {
    const tier = new THREE.Mesh(
      new THREE.ConeGeometry(1.7 - i * 0.22, 1.15, 10),
      new THREE.MeshStandardMaterial({ color: i % 2 ? "#1f5a32" : "#184a2a", roughness: 0.82 }),
    );
    tier.position.y = 1.7 + i * 0.7;
    group.add(tier);
    const snow = new THREE.Mesh(new THREE.ConeGeometry(1.55 - i * 0.2, 0.18, 10), new THREE.MeshStandardMaterial({ color: "#f4f8fb", roughness: 0.75 }));
    snow.position.y = 2.15 + i * 0.7;
    group.add(snow);
  }
  const colors = ["#ffd36a", "#ff5d6c", "#6ad1ff", "#8dff9a"];
  for (let i = 0; i < 28; i++) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 8, 6),
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], emissive: colors[i % colors.length], emissiveIntensity: 1.8 }),
    );
    const a = i * 0.7;
    const yb = 1.8 + (i % 6) * 0.55;
    const r = 1.35 - (i % 6) * 0.16;
    bulb.position.set(Math.cos(a) * r, yb, Math.sin(a) * r);
    group.add(bulb);
  }
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshStandardMaterial({ color: "#fff4c2", emissive: "#ffe08a", emissiveIntensity: 2.4 }),
  );
  star.position.y = 6.1;
  group.add(star);
  group.position.set(x, y, z);
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = child.geometry.type !== "SphereGeometry" && child.geometry.type !== "OctahedronGeometry";
    child.matrixAutoUpdate = false;
    child.updateMatrix();
  });
  return group;
}

function smokeColumn(): THREE.Points {
  const count = 18;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 0.15;
    positions[i * 3 + 1] = Math.random() * 1.4;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: "#d9dde2", size: 0.16, transparent: true, opacity: 0.45, depthWrite: false }));
}

export function buildChristmasVillage(
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
  originX: number,
  originZ: number,
): ChristmasWorld {
  const group = new THREE.Group();
  const flames: THREE.Mesh[] = [];
  const smoke: THREE.Points[] = [];
  const lights: THREE.PointLight[] = [];
  const cx = CHRISTMAS_ISLAND.x;
  const cz = CHRISTMAS_ISLAND.z;
  const cy = heightAt(cx, cz, rules, deltas);
  const tree = heroTree(cx - originX, cz - originZ, cy);
  tree.userData.objectId = "xmas-tree";
  group.add(tree);

  const cottages: Array<[number, number, number]> = [
    [-8, -6, 0.4],
    [8, -5, -0.5],
    [-9, 6, 2.4],
    [8.5, 6.5, -2.5],
    [0.5, -10, 0.1],
  ];
  cottages.forEach(([dx, dz, rot], index) => {
    const x = cx + dx;
    const z = cz + dz;
    const house = cottage(x - originX, z - originZ, heightAt(x, z, rules, deltas), rot);
    house.userData.objectId = `xmas-cottage-${index}`;
    group.add(house);
    const puff = smokeColumn();
    puff.position.set(x - originX + 1.1, heightAt(x, z, rules, deltas) + 3.6, z - originZ - 0.3);
    group.add(puff);
    smoke.push(puff);
  });

  const pits: Array<[number, number]> = [[-3.2, 2.4], [3.4, 2.2], [0.2, 4.6], [-4.5, -2.2]];
  pits.forEach(([dx, dz], index) => {
    const x = cx + dx;
    const z = cz + dz;
    const pit = firePit(x - originX, z - originZ, heightAt(x, z, rules, deltas));
    pit.group.userData.objectId = `xmas-fire-${index}`;
    group.add(pit.group);
    flames.push(pit.flame);
    lights.push(pit.light);
  });

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = cx + Math.cos(a) * 16;
    const z = cz + Math.sin(a) * 16;
    const y = heightAt(x, z, rules, deltas);
    if (y < rules.waterLevel + 1.6) continue;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6), new THREE.MeshStandardMaterial({ color: "#4a3424", roughness: 0.85 }));
    pole.position.set(x - originX, y + 1.1, z - originZ);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshStandardMaterial({ color: "#ffe2a0", emissive: "#ffcc66", emissiveIntensity: 1.6 }),
    );
    lamp.position.set(x - originX, y + 2.25, z - originZ);
    group.add(pole, lamp);
  }

  const snowCount = 700;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = cx - originX + (Math.random() - 0.5) * 60;
    snowPos[i * 3 + 1] = 4 + Math.random() * 16;
    snowPos[i * 3 + 2] = cz - originZ + (Math.random() - 0.5) * 60;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: "#ffffff", size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }));
  group.add(snow);
  return { group, snow, flames, smoke, lights };
}

export function updateChristmas(world: ChristmasWorld, time: number, dt: number, playerX = 0, playerZ = 0, presenting = false): void {
  const near = Math.hypot(playerX - 6, playerZ - 158) < 70;
  world.group.visible = true;
  world.snow.visible = near;
  for (const light of world.lights) light.visible = near && !presenting;
  if (!near) return;
  world.flames.forEach((flame, index) => {
    flame.matrixAutoUpdate = true;
    flame.scale.y = 0.85 + Math.sin(time * 9 + index) * 0.18;
    flame.rotation.y += dt * 1.4;
  });
  if (!presenting) {
    world.lights.forEach((light, index) => {
      light.intensity = 2.1 + Math.sin(time * 11 + index) * 0.5;
    });
  }
  for (const puff of world.smoke) {
    const pos = puff.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * 0.45;
      if (y > 1.8) y = 0;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(time + i) * dt * 0.05);
    }
    pos.needsUpdate = true;
  }
  const snow = world.snow.geometry.attributes.position;
  for (let i = 0; i < snow.count; i++) {
    let y = snow.getY(i) - dt * 1.6;
    if (y < 1) y = 18;
    snow.setY(i, y);
    snow.setX(i, snow.getX(i) + Math.sin(time * 0.4 + i) * dt * 0.3);
  }
  snow.needsUpdate = true;
}
