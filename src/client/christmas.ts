import {frame,walls} from "./collapse.ts";
import {cottageYaw} from "../shared/structure.ts";
import { firePit } from "./hearth.ts";
import * as THREE from "three";
import { heroTree, updateTree } from "./christmasTree.ts";
import { CHRISTMAS_ISLAND, sampleHeight } from "../shared/terrain.ts";
import type { BiomeRules, TerrainChunkDelta } from "../shared/schema.ts";

export interface ChristmasWorld {
  group: THREE.Group;
  snow: THREE.Points;
  hearths: ReturnType<typeof firePit>[];
  smoke: THREE.Points[];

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
  walls(group,body);
  frame(group,false,true);
  group.add(base, roofL, roofR, door, wreath, chimney, lights);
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
  const hearths: ReturnType<typeof firePit>[] = [];
  const smoke: THREE.Points[] = [];

  const cx = CHRISTMAS_ISLAND.x;
  const cz = CHRISTMAS_ISLAND.z;
  const cy = heightAt(cx, cz, rules, deltas);
  const tree = heroTree(cx - originX, cz - originZ, cy);
  tree.userData.objectId = "xmas-tree";
  group.add(tree);

  const cottages = [[-8,-6],[8,-5],[-9,6],[8.5,6.5],[.5,-10]];
  cottages.forEach(([dx,dz],index)=>{
    const rot=cottageYaw[index];
    const x = cx + dx;
    const z = cz + dz;
    const house = cottage(x - originX, z - originZ, heightAt(x, z, rules, deltas), rot);
    house.userData.objectId = `xmas-cottage-${index}`;
    group.add(house);
    const puff = smokeColumn();
    puff.position.set(x - originX + 1.1, heightAt(x, z, rules, deltas) + 3.6, z - originZ - 0.3);
    house.attach(puff);
    smoke.push(puff);
  });

  const pits: Array<[number, number]> = [[-3.2, 2.4], [3.4, 2.2], [0.2, 4.6], [-4.5, -2.2]];
  pits.forEach(([dx, dz], index) => {
    const x = cx + dx;
    const z = cz + dz;
    const pit = firePit(x - originX, z - originZ, heightAt(x, z, rules, deltas), index,(dx,dz)=>heightAt(x+dx,z+dz,rules,deltas));
    pit.group.userData.objectId = `xmas-fire-${index}`;
    group.add(pit.group);
    hearths.push(pit);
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
    const post = new THREE.Group();
    post.userData.objectId = "xmas-lamp-" + i;
    post.position.set(x-originX, y, z-originZ);
    post.attach(pole);
    post.attach(lamp);
    group.add(post);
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
  return { group, snow, hearths, smoke };
}

export function updateChristmas(world: ChristmasWorld, time: number, dt: number, playerX = 0, playerZ = 0, presenting = false): void {
  const distance = Math.hypot(playerX - CHRISTMAS_ISLAND.x, playerZ - CHRISTMAS_ISLAND.z);
  const near = distance < 70;
  world.group.visible = true;
  updateTree(time, distance < 32);
  world.snow.visible = near;
  world.hearths.forEach(({flame,light,spill},index)=>{
    const t=time+index*4.23;
    flame.material.uniforms.seconds.value=t;
    flame.geometry.instanceCount=distance<25?48:distance<55?12:4;

    light.visible=near && !presenting;
    light.intensity=3.7+.62*Math.sin(t*11)+.47*Math.sin(t*7.31)+.36*Math.sin(t*18.9);
    spill.visible=presenting && near;
    spill.material.opacity=light.intensity*.108;
  });
  if (!near) return;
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
