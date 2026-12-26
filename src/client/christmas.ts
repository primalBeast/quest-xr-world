import { animateShopkeeper } from "./shopkeepers.ts";
import { market } from "../shared/market.ts";
import { marketStall } from "./market.ts";
import { snowfall } from "./winter.ts";
import {chalet, chaletDetail} from "./chalets.ts";
import {cottageYaw} from "../shared/structure.ts";
import { firePit } from "./hearth.ts";
import * as THREE from "three";
import { heroTree, updateTree } from "./christmasTree.ts";
import { CHRISTMAS_ISLAND, sampleHeight } from "../shared/terrain.ts";
import type { BiomeRules, TerrainChunkDelta } from "../shared/schema.ts";

export interface ChristmasWorld {
  group: THREE.Group;
  houses: THREE.Group[];
  originX:number;
  originZ:number;
  snow: ReturnType<typeof snowfall>;
  stalls: THREE.Group[];
  hearths: ReturnType<typeof firePit>[];
  smoke: THREE.Points[];

}

function heightAt(x: number, z: number, rules: BiomeRules, deltas: Map<string, TerrainChunkDelta>): number {
  return sampleHeight(x, z, rules, deltas);
}

let smokeMaterial: THREE.PointsMaterial;
function smokeColumn(): THREE.Points {
  if (!smokeMaterial) {
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=64;
    const ctx=canvas.getContext("2d")!;
    const haze=ctx.createRadialGradient(32,32,0,32,32,32);
    haze.addColorStop(0,"#ffffff");
    haze.addColorStop(.45,"#ffffff77");
    haze.addColorStop(1,"#ffffff00");
    ctx.fillStyle=haze;
    ctx.fillRect(0,0,64,64);
    smokeMaterial=new THREE.PointsMaterial({
      map:new THREE.CanvasTexture(canvas),color:0xd5dce4,size:.56,
      transparent:true,opacity:.23,depthWrite:false
    });
  }
  const count = 18;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 0.15;
    positions[i * 3 + 1] = Math.random() * 1.4;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(geo,smokeMaterial);
}

const flakes=snowfall();

export function buildChristmasVillage(
  rules: BiomeRules,
  deltas: Map<string, TerrainChunkDelta>,
  originX: number,
  originZ: number,
): ChristmasWorld {
  const group = new THREE.Group();
  const houses: THREE.Group[]=[];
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
    const house = chalet(index);
    house.position.set(x-originX,heightAt(x,z,rules,deltas),z-originZ);
    house.rotation.y=rot;
    house.userData.objectId = `xmas-cottage-${index}`;
    group.add(house);
    houses.push(house);
    const puff = smokeColumn();
    puff.position.fromArray(house.userData.flue);
    house.add(puff);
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
    const post = villageLamp();
    post.userData.objectId = "xmas-lamp-" + i;
    post.position.set(x-originX, y, z-originZ);
    group.add(post);
  }

  const stalls=market.map(({x,z},i)=>{
    const stall=marketStall(i);
    stall.position.set(x-originX,heightAt(x,z,rules,deltas),z-originZ);
    group.add(stall);
    return stall;
  });
  flakes.position.set(cx-originX,0,cz-originZ);
  group.add(flakes);
  return { group, snow:flakes, hearths, smoke, houses, stalls, originX, originZ };
}

export function updateChristmas(world: ChristmasWorld, time: number, dt: number, playerX = 0, playerZ = 0, presenting = false, cover=0, wind=1, flurry=false): void {
  const distance = Math.hypot(playerX - CHRISTMAS_ISLAND.x, playerZ - CHRISTMAS_ISLAND.z);
  const near = distance < 70;
  for (const [i,house] of world.houses.entries()) {
    const range=Math.hypot(playerX-world.originX-house.position.x,playerZ-world.originZ-house.position.z);
    chaletDetail(house,range);
    world.smoke[i].visible=house.visible && range<70;
  }
  world.group.visible = true;
  updateTree(time, distance < 32);
  for(const stall of world.stalls) {
    animateShopkeeper(stall,time,playerX-world.originX,playerZ-world.originZ);
    const cap=stall.getObjectByName("Powder")!;
    cap.position.y=cap.userData.base+cover*.075;
    cap.updateMatrix();
  }
  world.snow.visible = near;
  const u=world.snow.material.uniforms;
  u.time.value=time;
  u.drift.value+=dt*wind*(.49+.26*Math.sin(time*.37));
  u.intensity.value=(flurry?1:.83)*THREE.MathUtils.smoothstep(70-distance,0,20);
  world.snow.geometry.setDrawRange(0,flurry?5200:3400);
  world.hearths.forEach(({flame,light,spill},index)=>{
    const t=time+index*4.23;
    flame.material.uniforms.seconds.value=t;
    flame.geometry.instanceCount=distance<25?48:distance<55?12:4;

    light.visible=near && !presenting;
    light.intensity=3.7+.62*Math.sin(t*11)+.47*Math.sin(t*7.31)+.36*Math.sin(t*18.9);
    spill.visible=presenting && near;
    spill.material.opacity=light.intensity*.108;
  });
  for (const puff of world.smoke) {
    if (!puff.visible) continue;
    const pos = puff.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * 0.45;
      if (y > 1.8) y = 0;
      pos.setY(i, y);
      pos.setX(i,y*(.18+.094*Math.sin(time*1.2-y*2)+.064*Math.sin(i*4)));
      pos.setZ(i,y*.103*Math.cos(i+time*.77));
    }
    pos.needsUpdate = true;
  }
}

export function villageLamp() {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6), new THREE.MeshStandardMaterial({ color: "#4a3424", roughness: 0.85 }));
    pole.position.set(0, 1.1, 0);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshStandardMaterial({ color: "#ffe2a0", emissive: "#ffcc66", emissiveIntensity: 1.6 }),
    );
    lamp.position.set(0, 2.25, 0);
    const post = new THREE.Group();
    post.add(pole,lamp);
    return post;
}
