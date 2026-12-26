import * as THREE from "three";
import type { DebrisBody, MaterialKind } from "../shared/physics.ts";
import { bodyAsleep } from "../shared/xrPerf.ts";

interface LiveDebris {
  body: DebrisBody;
  mesh: THREE.Mesh;
  born: number;
  settled: number;
  asleep: boolean;
}

const COLORS: Record<MaterialKind, string> = {
  wood: "#6b4428",
  stone: "#8a847c",
  metal: "#9aa3ad",
  glass: "#cfe8f2",
  organic: "#3f6d32",
  snow: "#eef3f8",
};

const debrisGeometry = new THREE.BoxGeometry(1, 0.7, 1.1);
const debrisMaterials = new Map<MaterialKind, THREE.MeshStandardMaterial>();

function materialForDebris(kind: MaterialKind): THREE.MeshStandardMaterial {
  let material = debrisMaterials.get(kind);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color: COLORS[kind],
      roughness: kind === "glass" ? 0.2 : 0.86,
      metalness: kind === "metal" ? 0.45 : 0.04,
      transparent: true,
    });
    debrisMaterials.set(kind, material);
  }
  return material;
}

export class DebrisField {
  readonly group = new THREE.Group();
  private live: LiveDebris[] = [];

  clear() {
    for (const {mesh} of this.live) (mesh.material as THREE.Material).dispose();
    this.live.length=0;
    this.group.clear();
  }

  spawn(bodies: DebrisBody[], originX: number, originZ: number, now: number): void {
    for (const body of bodies) {
      if (this.live.length > 180) break;
      const mesh = new THREE.Mesh(debrisGeometry, materialForDebris(body.material).clone());
      mesh.scale.setScalar(body.size);
      mesh.position.set(body.position.x - originX, body.position.y, body.position.z - originZ);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.group.add(mesh);
      this.live.push({
        body: { ...body, position: { ...body.position }, velocity: { ...body.velocity }, angular: { ...body.angular } },
        mesh,
        born: now,
        settled: 0,
        asleep: false,
      });
    }
  }

  tick(
    dt: number,
    now: number,
    originX: number,
    originZ: number,
    waterLevel: number,
    groundY: (x: number, z: number) => number,
    onHit: (x: number, z: number, speed: number, mass: number) => void,
  ): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const item = this.live[i];
      const body = item.body;
      const age = (now - item.born) / 1000;
      if (item.asleep && age <= 12) {
        const fade = 1;
        (item.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
        continue;
      }
      if (item.asleep && age > 12) item.asleep = false;
      body.velocity.y -= 9.81 * dt;
      body.position.x += body.velocity.x * dt;
      body.position.y += body.velocity.y * dt;
      body.position.z += body.velocity.z * dt;
      item.mesh.rotation.x += body.angular.x * dt;
      item.mesh.rotation.y += body.angular.y * dt;
      item.mesh.rotation.z += body.angular.z * dt;
      const ground = groundY(body.position.x, body.position.z);
      if (body.position.y < ground + body.size * 0.4) {
        body.position.y = ground + body.size * 0.4;
        if (body.velocity.y < 0) body.velocity.y *= -0.28;
        body.velocity.x *= 0.72;
        body.velocity.z *= 0.72;
        body.angular.x *= 0.6;
        body.angular.y *= 0.6;
        body.angular.z *= 0.6;
        const speed = Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z);
        if (speed > 3.2) onHit(body.position.x, body.position.z, speed, body.material === "stone" ? 16 : 8);
        if (speed < 0.45) item.settled += dt;
        else item.settled = 0;
        if (bodyAsleep(speed, item.settled)) {
          item.asleep = true;
          body.velocity.x = 0;
          body.velocity.y = 0;
          body.velocity.z = 0;
        }
      }
      if (body.position.y < waterLevel) {
        body.velocity.x *= 0.9;
        body.velocity.z *= 0.9;
        body.velocity.y *= 0.4;
      }
      const fade = age > 12 ? Math.max(0, 1 - (age - 12) / 6) : 1;
      (item.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
      item.mesh.position.set(body.position.x - originX, body.position.y, body.position.z - originZ);
      if (age > 18 || fade <= 0) {
        this.group.remove(item.mesh);
        (item.mesh.material as THREE.Material).dispose();
        this.live.splice(i, 1);
      }
    }
  }
}
