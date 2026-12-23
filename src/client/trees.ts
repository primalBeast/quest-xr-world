import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type TreeSpecies = "oak" | "pine";

interface TreeMaps {
  oakBark: THREE.CanvasTexture;
  pineBark: THREE.CanvasTexture;
  oakBarkBump: THREE.CanvasTexture;
  pineBarkBump: THREE.CanvasTexture;
  oakLeaves: THREE.CanvasTexture;
  pineNeedles: THREE.CanvasTexture;
}

const cache = new Map<string, THREE.Group>();
let maps: TreeMaps | null = null;
let windTime = { value: 0 };

function hash(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function canvasTexture(size: number, paint: (ctx: CanvasRenderingContext2D, size: number) => void, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  paint(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function paintBark(kind: TreeSpecies, bump: boolean): THREE.CanvasTexture {
  return canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = bump ? "#808080" : kind === "oak" ? "#6a5646" : "#7a4630";
    ctx.fillRect(0, 0, size, size);
    if (kind === "oak") {
      for (let x = 0; x < size; x += 9) {
        const wobble = Math.sin(x * 0.2) * 3;
        ctx.strokeStyle = bump ? "rgba(40,40,40,0.85)" : `rgba(42,30,22,${0.45 + (x % 18) / 60})`;
        ctx.lineWidth = 2 + (x % 5) * 0.3;
        ctx.beginPath();
        ctx.moveTo(x + wobble, 0);
        for (let y = 0; y <= size; y += 16) ctx.lineTo(x + Math.sin(y * 0.08 + x) * 2.4, y);
        ctx.stroke();
      }
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = bump ? "rgba(180,180,180,0.25)" : "rgba(92,110,62,0.18)";
        ctx.beginPath();
        ctx.ellipse((i * 47) % size, (i * 29) % size, 6, 3, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      for (let y = 0; y < size; y += 14) {
        for (let x = 0; x < size; x += 18) {
          const ox = x + ((y / 14) % 2) * 8;
          ctx.fillStyle = bump ? "rgba(50,50,50,0.7)" : `rgba(${110 + (x % 30)},${58 + (y % 20)},${36},0.55)`;
          ctx.beginPath();
          ctx.moveTo(ox, y);
          ctx.lineTo(ox + 16, y + 4);
          ctx.lineTo(ox + 12, y + 13);
          ctx.lineTo(ox - 2, y + 10);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }, !bump);
}

function paintLeaves(): THREE.CanvasTexture {
  return canvasTexture(256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 90; i++) {
      const x = 18 + (i * 37) % 220;
      const y = 16 + (i * 53) % 224;
      const shade = 70 + (i * 13) % 70;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((i * 0.7) % Math.PI);
      ctx.fillStyle = `rgba(${40 + shade * 0.25},${90 + shade * 0.7},${36 + shade * 0.15},0.96)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(28,52,24,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function paintNeedles(): THREE.CanvasTexture {
  return canvasTexture(256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(46,62,32,0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(128, 240);
    ctx.lineTo(128, 24);
    ctx.stroke();
    for (let i = 0; i < 120; i++) {
      const y = 22 + i * 1.8;
      const reach = 36 + (i % 8) * 9;
      const tip = i % 3 === 0 ? "rgba(132,162,70,0.98)" : "rgba(34,78,42,0.98)";
      ctx.strokeStyle = tip;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.lineTo(128 - reach, y - 8);
      ctx.moveTo(128, y);
      ctx.lineTo(128 + reach, y - 8);
      ctx.stroke();
    }
  });
}

function treeMaps(): TreeMaps {
  if (maps) return maps;
  maps = {
    oakBark: paintBark("oak", false),
    pineBark: paintBark("pine", false),
    oakBarkBump: paintBark("oak", true),
    pineBarkBump: paintBark("pine", true),
    oakLeaves: paintLeaves(),
    pineNeedles: paintNeedles(),
  };
  maps.oakBark.repeat.set(2, 3);
  maps.pineBark.repeat.set(2, 3);
  return maps;
}

function barkMaterial(species: TreeSpecies): THREE.MeshStandardMaterial {
  const mapsNow = treeMaps();
  return new THREE.MeshStandardMaterial({
    map: species === "oak" ? mapsNow.oakBark : mapsNow.pineBark,
    bumpMap: species === "oak" ? mapsNow.oakBarkBump : mapsNow.pineBarkBump,
    bumpScale: 0.08,
    color: species === "oak" ? "#8a7058" : "#8d5538",
    roughness: 0.92,
    metalness: 0.02,
  });
}

function foliageMaterial(species: TreeSpecies, hue: number): THREE.MeshStandardMaterial {
  const mapsNow = treeMaps();
  const material = new THREE.MeshStandardMaterial({
    map: species === "oak" ? mapsNow.oakLeaves : mapsNow.pineNeedles,
    alphaTest: 0.38,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0,
    color: new THREE.Color().setHSL(species === "oak" ? 0.27 + hue * 0.04 : 0.3 + hue * 0.03, 0.42, 0.42 + hue * 0.08),
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWindTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float sway = sin(uWindTime * 1.3 + transformed.x * 0.7 + transformed.z * 0.5) * 0.045 * max(transformed.y, 0.0);
         transformed.x += sway;
         transformed.z += sway * 0.45;`,
      );
  };
  material.customProgramCacheKey = () => `tree-wind-${species}`;
  return material;
}

function card(width: number, height: number): THREE.PlaneGeometry {
  return new THREE.PlaneGeometry(width, height);
}

function addCard(target: THREE.BufferGeometry[], x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number): void {
  for (const turn of [0, Math.PI / 2]) {
    const geo = card(w, h);
    geo.rotateX(pitch);
    geo.rotateY(yaw + turn);
    geo.translate(x, y, z);
    target.push(geo);
  }
}

function tapered(radiusTop: number, radiusBottom: number, height: number, radial = 7): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radial, 1);
}

function buildOak(seed: number, lod: number): THREE.Group {
  const bark: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const lean = (hash(seed) - 0.5) * 0.18;
  const height = 3.4 + hash(seed + 2) * 0.8;
  const trunk = tapered(0.13, 0.28, height, lod === 0 ? 9 : 6);
  trunk.rotateZ(lean);
  trunk.translate(0, height * 0.5, 0);
  bark.push(trunk);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + hash(seed + i) * 0.4;
    const root = tapered(0.05, 0.12, 0.55, 5);
    root.rotateZ(1.15);
    root.rotateY(angle);
    root.translate(Math.cos(angle) * 0.22, 0.08, Math.sin(angle) * 0.22);
    bark.push(root);
  }
  const branches = lod === 0 ? 6 : 4;
  for (let i = 0; i < branches; i++) {
    const angle = (i / branches) * Math.PI * 2 + hash(seed + 10 + i);
    const pitch = 0.55 + hash(seed + 20 + i) * 0.4;
    const length = 1.15 + hash(seed + 30 + i) * 0.45;
    const branch = tapered(0.035, 0.07, length, 5);
    branch.rotateZ(Math.PI / 2 - pitch);
    branch.rotateY(angle);
    const y = height * (0.62 + hash(seed + i) * 0.18);
    branch.translate(Math.cos(angle) * 0.45, y, Math.sin(angle) * 0.45);
    bark.push(branch);
    if (lod === 0) {
      const sub = tapered(0.02, 0.035, length * 0.55, 4);
      sub.rotateZ(0.4);
      sub.rotateY(angle + 0.6);
      sub.translate(Math.cos(angle) * 0.9, y + 0.25, Math.sin(angle) * 0.9);
      bark.push(sub);
    }
  }
  const tufts = lod === 0 ? 42 : lod === 1 ? 26 : 16;
  for (let i = 0; i < tufts; i++) {
    const angle = hash(seed + 40 + i) * Math.PI * 2;
    const radius = 0.25 + hash(seed + 50 + i) * 1.35;
    const y = height * 0.68 + hash(seed + 60 + i) * 1.55;
    addCard(
      leaves,
      Math.cos(angle) * radius,
      y,
      Math.sin(angle) * radius,
      angle,
      (hash(seed + 70 + i) - 0.5) * 0.45,
      1.25 + hash(seed + 80 + i) * 0.45,
      1.05 + hash(seed + 90 + i) * 0.4,
    );
  }
  return assemble("oak", bark, leaves, hash(seed + 3));
}

function buildPine(seed: number, lod: number): THREE.Group {
  const bark: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const lean = (hash(seed) - 0.5) * 0.12;
  const height = 4.6 + hash(seed + 1) * 1.1;
  const trunk = tapered(0.05, 0.22, height, lod === 0 ? 8 : 6);
  trunk.rotateZ(lean);
  trunk.translate(0, height * 0.5, 0);
  bark.push(trunk);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const root = tapered(0.04, 0.1, 0.42, 5);
    root.rotateZ(1.2);
    root.rotateY(angle);
    root.translate(Math.cos(angle) * 0.16, 0.06, Math.sin(angle) * 0.16);
    bark.push(root);
  }
  const tiers = lod === 0 ? 7 : lod === 1 ? 5 : 4;
  for (let tier = 0; tier < tiers; tier++) {
    const y = 1.15 + tier * ((height - 1.5) / tiers);
    const reach = 1.35 - tier * 0.14;
    const spokes = lod === 0 ? 9 : 6;
    for (let i = 0; i < spokes; i++) {
      const angle = (i / spokes) * Math.PI * 2 + tier * 0.35 + hash(seed + tier);
      const droop = 0.35 + hash(seed + tier + i) * 0.25;
      if (lod === 0 && tier < 2) {
        const stub = tapered(0.015, 0.03, 0.35, 4);
        stub.rotateZ(1.2);
        stub.rotateY(angle);
        stub.translate(Math.cos(angle) * 0.2, y * 0.45, Math.sin(angle) * 0.2);
        bark.push(stub);
      }
      addCard(
        leaves,
        Math.cos(angle) * reach * 0.62,
        y - droop * 0.2,
        Math.sin(angle) * reach * 0.62,
        angle,
        -0.55 + droop * 0.4,
        reach * 1.05,
        1.05 + (1 - tier / tiers) * 0.4,
      );
    }
  }
  addCard(leaves, 0, height + 0.15, 0, 0.2, 0.1, 0.45, 0.8);
  return assemble("pine", bark, leaves, hash(seed + 4));
}

function assemble(species: TreeSpecies, bark: THREE.BufferGeometry[], leaves: THREE.BufferGeometry[], hue: number): THREE.Group {
  const group = new THREE.Group();
  const barkMesh = new THREE.Mesh(mergeGeometries(bark, false)!, barkMaterial(species));
  const leafMaterial = foliageMaterial(species, hue);
  const leafMesh = new THREE.Mesh(mergeGeometries(leaves, false)!, leafMaterial);
  leafMesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: leafMaterial.map,
    alphaTest: 0.38,
  });
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;
  leafMesh.name = "foliage";
  group.add(barkMesh, leafMesh);
  for (const geo of [...bark, ...leaves]) geo.dispose();
  return group;
}

export function treeSpecies(templateId: string): TreeSpecies {
  return templateId.includes("oak") ? "oak" : "pine";
}

export function createTree(species: TreeSpecies, seed: number, lod: number): THREE.Group {
  const variant = Math.floor(hash(seed) * 4);
  const key = `${species}:${variant}:${lod}`;
  let proto = cache.get(key);
  if (!proto) {
    proto = species === "oak" ? buildOak(variant * 17 + 3, lod) : buildPine(variant * 19 + 5, lod);
    cache.set(key, proto);
  }
  const tree = proto.clone(true);
  const lean = (hash(seed + 8) - 0.5) * 0.12;
  tree.rotation.z = lean;
  tree.rotation.y = hash(seed + 9) * Math.PI * 2;
  const scale = 0.86 + hash(seed + 11) * 0.32;
  tree.scale.setScalar(scale);
  tree.userData.tree = true;
  tree.userData.seed = seed;
  const foliage = tree.getObjectByName("foliage");
  if (foliage instanceof THREE.Mesh) {
    const material = (foliage.material as THREE.MeshStandardMaterial).clone();
    material.color.offsetHSL((hash(seed + 12) - 0.5) * 0.05, 0, (hash(seed + 13) - 0.5) * 0.06);
    foliage.material = material;
  }
  return tree;
}

export function treePrototype(species: TreeSpecies, lod: number): THREE.Group {
  const variant = 1;
  const key = `${species}:${variant}:${lod}`;
  let proto = cache.get(key);
  if (!proto) {
    proto = species === "oak" ? buildOak(variant * 17 + 3, lod) : buildPine(variant * 19 + 5, lod);
    cache.set(key, proto);
  }
  return proto;
}

export function setTreeWind(time: number): void {
  windTime.value = time;
}

export function seedFromId(id: string, x: number, z: number): number {
  let n = x * 12.9898 + z * 78.233;
  for (let i = 0; i < id.length; i++) n += id.charCodeAt(i) * (i + 1);
  return n;
}
