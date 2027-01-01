import { greyAlien } from "./greyAlien.ts";
import { frame, walls as wallCourses } from "./collapse.ts";
import * as THREE from "three";
import { festiveFigure } from "./festiveFigures.ts";
import { FESTIVE_TEMPLATES } from "../shared/templates.ts";
import type { AssetTemplate, WorldObject } from "../shared/schema.ts";
import type { makeSurfaceMaps } from "./textures.ts";
import { createCharacter as buildCharacter } from "./avatar.ts";
import { createTree, seedFromId, treeSpecies } from "./trees.ts";

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function displace(geometry: THREE.BufferGeometry, amount: number, seed: number): void {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = (hash(x * 12.2 + y * 3.1 + seed) - 0.5) * amount;
    const len = Math.hypot(x, y, z) || 1;
    pos.setXYZ(i, x + (x / len) * n, y + (y / len) * n * 0.7, z + (z / len) * n);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

export function createProp(
  object: WorldObject,
  template: AssetTemplate,
  maps: ReturnType<typeof makeSurfaceMaps>,
  lod: number,
): THREE.Group {
  if (template.id === "village-grey") return greyAlien();
  if (FESTIVE_TEMPLATES.some(t => t.id === template.id)) return festiveFigure(template.id);
  const group = new THREE.Group();
  group.userData.objectId = object.id;
  group.userData.templateId = template.id;
  const color = new THREE.Color(template.color);

  if (template.category === "tree" || template.lod[0]?.primitive === "tree") {
    group.add(createTree(treeSpecies(template.id), seedFromId(object.id, object.position.x, object.position.z), lod));
  } else if (template.lod[0]?.primitive === "cabin" || template.id === "cabin") {
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 2.6, 3.6),
      new THREE.MeshStandardMaterial({ map: maps.wood, color: "#8d5a34", roughness: 0.78, metalness: 0.04 }),
    );
    walls.position.y = 1.3;
    walls.castShadow = true;
    walls.receiveShadow = true;
    const roofMat = new THREE.MeshStandardMaterial({ map: maps.roof, color: "#3a261c", roughness: 0.9, metalness: 0.03 });
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.12, 2.3), roofMat);
    roofL.position.set(0, 3.05, 0.95);
    roofL.rotation.x = 0.62;
    roofL.castShadow = true;
    const roofR = roofL.clone();
    roofR.position.set(0, 3.05, -0.95);
    roofR.rotation.x = -0.62;
    const porch = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.12, 1.3),
      new THREE.MeshStandardMaterial({ map: maps.wood, color: "#7a5434", roughness: 0.84, metalness: 0.03 }),
    );
    porch.position.set(0, 0.08, 2.2);
    porch.receiveShadow = true;
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 1.3, 0.45),
      new THREE.MeshStandardMaterial({ color: "#6d6660", roughness: 0.9, metalness: 0.05 }),
    );
    chimney.position.set(1.3, 3.3, -0.8);
    chimney.castShadow = true;
    const windowMat = new THREE.MeshStandardMaterial({
      color: "#9ec7de",
      roughness: 0.12,
      metalness: 0.08,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const winL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.06), windowMat);
    winL.position.set(-1.1, 1.4, 1.82);
    const winR = winL.clone();
    winR.position.x = 1.1;
    frame(group);
    wallCourses(group,walls);
    group.add(roofL, roofR, chimney, winL, winR, porch);
  } else if (template.category === "rock" || template.lod[0]?.primitive === "rock") {
    const geo = new THREE.DodecahedronGeometry(0.9, lod === 0 ? 1 : 0);
    displace(geo, 0.28, object.position.z);
    const rock = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: maps.rock, color, roughness: 0.95, metalness: 0.04 }),
    );
    rock.scale.set(1.2, 0.75, 1.05);
    rock.position.y = 0.45;
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  } else if (template.category === "lantern" || template.lod[0]?.primitive === "lantern") {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.07, 1.8, 8),
      new THREE.MeshStandardMaterial({ color: "#3d342c", roughness: 0.55, metalness: 0.45 }),
    );
    post.position.y = 0.9;
    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.38, 8),
      new THREE.MeshStandardMaterial({ color: "#c9a15a", roughness: 0.35, metalness: 0.7 }),
    );
    housing.position.y = 1.9;
    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 10),
      new THREE.MeshStandardMaterial({
        color: "#ffd9a0",
        emissive: "#ffb45a",
        emissiveIntensity: object.props.on === false ? 0.05 : 1.4,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.88,
      }),
    );
    glass.position.y = 1.9;
    glass.name = "lantern-glass";
    glass.renderOrder = 4;
    const light = new THREE.PointLight("#ffcc88", 0, 16, 2);
    light.position.y = 1.9;
    light.castShadow = false;
    light.name = "lantern-light";
    group.userData.nightLights = object.props.on === false ? [] : [{ x: 0, y: 1.9, z: 0, nx: 0, nz: 0, flame: true }];
    group.add(post, housing, glass, light);
  } else if (template.lod[0]?.primitive === "door") {
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 2.0, 0.08),
      new THREE.MeshStandardMaterial({ map: maps.wood, color: "#6a4328", roughness: 0.7, metalness: 0.05 }),
    );
    door.position.set(0.45, 1.0, 0);
    door.name = "door-leaf";
    door.castShadow = true;
    group.add(door);
  } else if (template.lod[0]?.primitive === "switch") {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.06),
      new THREE.MeshStandardMaterial({ color: "#d5d0c4", roughness: 0.4, metalness: 0.35 }),
    );
    plate.position.y = 1.2;
    const toggle = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.12, 0.08),
      new THREE.MeshStandardMaterial({ color: "#444", roughness: 0.35, metalness: 0.5 }),
    );
    toggle.position.set(0, 1.2, 0.05);
    toggle.name = "switch-toggle";
    group.add(plate, toggle);
  } else if (template.id === "rowboat") {
    const wood = new THREE.MeshStandardMaterial({ map: maps.wood, color: "#6d4a2c", roughness: 0.72, metalness: 0.04 });
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 10), wood);
    hull.scale.set(1.85, 0.38, 0.72);
    hull.position.y = 0.16;
    hull.name = "rowboat";
    hull.castShadow = true;
    const gunwale = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 6, 18), wood);
    gunwale.rotation.x = Math.PI / 2;
    gunwale.scale.set(1.7, 0.72, 1);
    gunwale.position.y = 0.34;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.22), wood);
    seat.position.set(0, 0.28, 0);
    const thwart = seat.clone();
    thwart.position.z = 0.42;
    const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), wood);
    oar.rotation.z = Math.PI / 2;
    oar.position.set(0.15, 0.38, 0.18);
    group.add(hull, gunwale, seat, thwart, oar);
  } else if (template.id === "dock") {
    const plankMat = new THREE.MeshStandardMaterial({ map: maps.wood, color: "#8a6238", roughness: 0.84, metalness: 0.03 });
    for (let i = 0; i < 7; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.42), plankMat);
      plank.position.set(0, 0.55, i * 0.48 - 1.4);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.2), plankMat);
    rail.position.set(-1.15, 0.95, 0);
    const railR = rail.clone();
    railR.position.x = 1.15;
    group.add(rail, railR);
    frame(group,true);
  } else if (template.movable || template.lod[0]?.primitive === "crate") {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.8, 0.8),
      new THREE.MeshStandardMaterial({ map: maps.wood, color: "#b5814a", roughness: 0.82, metalness: 0.03 }),
    );
    crate.position.y = 0.4;
    crate.castShadow = true;
    crate.receiveShadow = true;
    group.add(crate);
  } else if (template.lod.some((tier) => tier.gltfUrl)) {
    const placeholder = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12),
      new THREE.MeshStandardMaterial({ color, roughness: template.roughness, metalness: template.metalness }),
    );
    placeholder.position.y = 0.5;
    group.add(placeholder);
  } else {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12),
      new THREE.MeshStandardMaterial({ color, roughness: template.roughness, metalness: template.metalness }),
    );
    mesh.position.y = 0.5;
    group.add(mesh);
  }

  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const tiny = child.geometry.type === "SphereGeometry" && child.scale.x < 0.3;
      child.castShadow = !tiny && (child.castShadow || lod === 0);
      child.receiveShadow = true;
    }
  });
  return group;
}

export function createCharacter(accent?: string): THREE.Group {
  return buildCharacter(accent);
}
