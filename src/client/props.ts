import * as THREE from "three";
import type { AssetTemplate, WorldObject } from "../shared/schema.ts";
import type { makeSurfaceMaps } from "./textures.ts";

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
  const group = new THREE.Group();
  group.userData.objectId = object.id;
  group.userData.templateId = template.id;
  const color = new THREE.Color(template.color);

  if (template.category === "tree" || template.lod[0]?.primitive === "tree") {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.28, 2.4, lod === 0 ? 10 : 6),
      new THREE.MeshStandardMaterial({ map: maps.bark, color: "#6a4630", roughness: 0.94, metalness: 0.02 }),
    );
    trunk.position.y = 1.2;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);
    const foliageMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.88,
      metalness: 0.0,
    });
    const layers = lod === 0 ? 5 : lod === 1 ? 3 : 2;
    for (let i = 0; i < layers; i++) {
      const radius = 1.35 - i * 0.2;
      const geo = new THREE.ConeGeometry(radius, 1.15, lod === 0 ? 9 : 6);
      displace(geo, 0.08, i + object.position.x);
      const leaf = new THREE.Mesh(geo, foliageMat);
      leaf.position.set((hash(i + 2) - 0.5) * 0.12, 1.7 + i * 0.55, (hash(i + 8) - 0.5) * 0.12);
      leaf.castShadow = lod === 0;
      group.add(leaf);
    }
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
    const windowMat = new THREE.MeshPhysicalMaterial({
      color: "#9ec7de",
      roughness: 0.08,
      metalness: 0.1,
      transmission: 0.55,
      transparent: true,
      opacity: 0.85,
    });
    const winL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.06), windowMat);
    winL.position.set(-1.1, 1.4, 1.72);
    const winR = winL.clone();
    winR.position.x = 1.1;
    group.add(walls, roofL, roofR, chimney, winL, winR, porch);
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
      new THREE.MeshPhysicalMaterial({
        color: "#ffd9a0",
        emissive: "#ffb45a",
        emissiveIntensity: object.props.on === false ? 0.05 : 1.4,
        roughness: 0.15,
        metalness: 0.05,
        transmission: 0.4,
        transparent: true,
      }),
    );
    glass.position.y = 1.9;
    glass.name = "lantern-glass";
    const light = new THREE.PointLight("#ffcc88", object.props.on === false ? 0 : 2.2, 16, 2);
    light.position.y = 1.9;
    light.castShadow = false;
    light.name = "lantern-light";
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
  } else if (template.id === "dock") {
    const plankMat = new THREE.MeshStandardMaterial({ map: maps.wood, color: "#8a6238", roughness: 0.84, metalness: 0.03 });
    const boat = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 12, 8),
      new THREE.MeshStandardMaterial({ map: maps.wood, color: "#6d4a2c", roughness: 0.7, metalness: 0.04 }),
    );
    boat.scale.set(1.6, 0.35, 0.7);
    boat.position.set(2.2, 0.15, 0.4);
    boat.name = "rowboat";
    group.add(boat);
    for (let i = 0; i < 7; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.42), plankMat);
      plank.position.set(0, 0.55, i * 0.48 - 1.4);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }
    for (const x of [-1.0, 1.0]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.11, 1.3, 8),
        new THREE.MeshStandardMaterial({ map: maps.bark, color: "#5a3b24", roughness: 0.9, metalness: 0.02 }),
      );
      post.position.set(x, 0.2, 1.5);
      post.castShadow = true;
      group.add(post);
    }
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
      child.castShadow = child.castShadow || lod === 0;
      child.receiveShadow = true;
    }
  });
  return group;
}

export function createCharacter(): THREE.Group {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: "#2f4f46", roughness: 0.62, metalness: 0.04 });
  const skin = new THREE.MeshStandardMaterial({ color: "#d7b49a", roughness: 0.58, metalness: 0.02 });
  const pants = new THREE.MeshStandardMaterial({ color: "#24343c", roughness: 0.7, metalness: 0.03 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.52, 6, 12), cloth);
  torso.position.y = 1.18;
  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), pants);
  hips.position.y = 0.86;
  hips.scale.set(1.05, 0.7, 0.8);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 14), skin);
  head.position.y = 1.68;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), new THREE.MeshStandardMaterial({ color: "#2a211c", roughness: 0.8 }));
  hair.position.y = 1.74;
  hair.scale.set(1, 0.7, 1);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.46, 4, 8), pants);
    leg.position.set(side * 0.1, 0.38, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.22), pants);
    boot.position.set(side * 0.1, 0.04, 0.03);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), cloth);
    arm.position.set(side * 0.3, 1.16, 0);
    arm.rotation.z = side * 0.18;
    group.add(leg, boot, arm);
  }
  group.add(torso, hips, head, hair);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) child.castShadow = true;
  });
  group.name = "player-avatar";
  return group;
}
