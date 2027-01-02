import * as T from "three";

type XYZ = [number, number, number];
type Ring = [number, number, number, number];

const maps = new Map<string, T.CanvasTexture>();

function canvasTexture(key: string, paint: (ctx: CanvasRenderingContext2D, size: number) => void) {
  let map = maps.get(key);
  if (map || typeof document === "undefined") return map ?? null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paint(ctx, 256);
  map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  maps.set(key, map);
  return map;
}

function noise(ctx: CanvasRenderingContext2D, size: number, alpha: number, scale = 1) {
  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (Math.sin(i * 12.9898 * scale) * 43758.5453) % 1;
    const shade = 0.82 + Math.abs(n) * 0.28;
    image.data[i] = Math.min(255, image.data[i] * shade);
    image.data[i + 1] = Math.min(255, image.data[i + 1] * shade);
    image.data[i + 2] = Math.min(255, image.data[i + 2] * shade);
    image.data[i + 3] = Math.min(255, image.data[i + 3] * (1 - alpha + alpha * Math.abs(n)));
  }
  ctx.putImageData(image, 0, 0);
}

function velvetMap() {
  return canvasTexture("velvet", (ctx, size) => {
    ctx.fillStyle = "#9d1230";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(255,170,180,0.16)";
    for (let y = 0; y < size; y += 3) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + 1);
      ctx.stroke();
    }
    noise(ctx, size, 0.18, 0.7);
  });
}

function furMap() {
  return canvasTexture("fur", (ctx, size) => {
    ctx.fillStyle = "#f4efe6";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const x = (i * 47) % size;
      const y = (i * 91) % size;
      ctx.strokeStyle = i % 3 ? "rgba(255,255,255,0.55)" : "rgba(210,200,188,0.45)";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 2, y + 7);
      ctx.stroke();
    }
    noise(ctx, size, 0.12, 1.3);
  });
}

function leatherMap() {
  return canvasTexture("leather", (ctx, size) => {
    ctx.fillStyle = "#3a2418";
    ctx.fillRect(0, 0, size, size);
    noise(ctx, size, 0.22, 1.8);
  });
}

function skinMap() {
  return canvasTexture("skin", (ctx, size) => {
    const gradient = ctx.createRadialGradient(128, 110, 20, 128, 128, 150);
    gradient.addColorStop(0, "#f0c2a0");
    gradient.addColorStop(1, "#d59a78");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    noise(ctx, size, 0.08, 2.1);
  });
}

function burlapMap() {
  return canvasTexture("burlap", (ctx, size) => {
    ctx.fillStyle = "#b08958";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(90,60,30,0.35)";
    for (let i = 0; i < size; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    noise(ctx, size, 0.16, 0.9);
  });
}

function pbr(color: string, map: T.Texture | null, roughness: number, metalness = 0) {
  const material = new T.MeshStandardMaterial({ color, map: map ?? undefined, roughness, metalness });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(.18,.12,.09) * diffuseColor.rgb * (.65 + .35 * normal.y);",
    );
  };
  return material;
}

class SantaSculpt {
  pieces: { geometry: T.BufferGeometry; material: T.Material }[] = [];
  constructor(readonly far: boolean, readonly mats: Record<string, T.Material>) {}
  add(geometry: T.BufferGeometry, material: T.Material, p: XYZ = [0, 0, 0], rot: XYZ = [0, 0, 0]) {
    geometry.rotateX(rot[0]).rotateZ(rot[2]).rotateY(rot[1]).translate(...p);
    this.pieces.push({ geometry, material });
  }
  oval(material: T.Material, p: XYZ, radii: XYZ, tilt = 0, yaw = 0, roll = 0) {
    const size = Math.max(...radii);
    if (this.far && size < 0.028) return;
    const n = this.far ? 7 : size > 0.1 ? 22 : size > 0.03 ? 14 : 10;
    this.add(new T.SphereGeometry(1, n, Math.max(6, n / 2 + 1)).scale(...radii), material, p, [tilt, yaw, roll]);
  }
  sweep(material: T.Material, knots: Array<[number, number, number, number]>, squash = 1) {
    if (this.far && knots.every((k) => k[3] < 0.016)) return;
    const curve = new T.CatmullRomCurve3(knots.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const steps = (knots.length - 1) * (this.far ? 2 : 6);
    const segments = this.far ? 6 : 12;
    const geometry = new T.TubeGeometry(curve, steps, 1, segments, false);
    const pos = geometry.attributes.position;
    for (let i = 0; i <= steps; i++) {
      const t = curve.getUtoTmapping(i / steps, 0) * (knots.length - 1);
      const j = Math.min(knots.length - 2, Math.floor(t));
      const radius = T.MathUtils.lerp(knots[j][3], knots[j + 1][3], t - j);
      const point = curve.getPointAt(i / steps);
      for (let k = i * (segments + 1); k < (i + 1) * (segments + 1); k++) {
        pos.setXYZ(
          k,
          point.x + (pos.getX(k) - point.x) * radius,
          point.y + (pos.getY(k) - point.y) * radius,
          point.z + (pos.getZ(k) - point.z) * radius * squash,
        );
      }
    }
    geometry.computeVertexNormals();
    this.add(geometry, material);
  }
  profile(material: T.Material, rings: Ring[]) {
    const xyz: number[] = [];
    const index: number[] = [];
    const count = this.far ? 10 : 28;
    rings.forEach(([y, z, w, h], i) => {
      for (let j = 0; j < count; j++) {
        const a = (j * 2 * Math.PI) / count;
        xyz.push(Math.cos(a) * w, y, z + Math.sin(a) * h);
        if (i) {
          const k = i * count + j;
          const next = i * count + ((j + 1) % count);
          index.push(k - count, k, next, k - count, next, next - count);
        }
      }
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    this.add(geometry, material);
  }
  finish(parent: T.Object3D, pivot: XYZ = [0, 0, 0]) {
    const group = new T.Group();
    group.position.set(...pivot);
    for (const piece of this.pieces) {
      piece.geometry.translate(-pivot[0], -pivot[1], -pivot[2]);
      const mesh = new T.Mesh(piece.geometry, piece.material);
      mesh.castShadow = !this.far;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    parent.add(group);
    return group;
  }
}

function materials() {
  return {
    velvet: pbr("#b11634", velvetMap(), 0.78),
    fur: pbr("#f7f2ea", furMap(), 0.94),
    leather: pbr("#3b2418", leatherMap(), 0.5),
    skin: pbr("#e2a888", skinMap(), 0.52),
    blush: pbr("#d9786a", skinMap(), 0.58),
    burlap: pbr("#b08958", burlapMap(), 0.86),
    brass: pbr("#d4a24a", null, 0.28, 0.86),
    white: pbr("#fffaf2", furMap(), 0.7),
    ink: pbr("#1a1210", null, 0.35),
    iris: pbr("#4d7ea8", null, 0.22),
    glass: new T.MeshStandardMaterial({ color: "#d7ecff", roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.28, depthWrite: false }),
    giftA: pbr("#1f7a4d", null, 0.55),
    giftB: pbr("#c9a227", null, 0.4, 0.2),
  };
}

function buildSanta(far: boolean) {
  const mats = materials();
  const root = new T.Group();
  const body = new SantaSculpt(far, mats);
  const head = new SantaSculpt(far, mats);
  const armL = new SantaSculpt(far, mats);
  const armR = new SantaSculpt(far, mats);

  for (const side of [-1, 1]) {
    const x = side * 0.13;
    body.profile(mats.leather, [
      [0.015, 0.05, 0.085, 0.15],
      [0.07, 0.055, 0.1, 0.17],
      [0.18, 0.03, 0.095, 0.13],
      [0.28, 0.01, 0.09, 0.11],
    ]);
    const boot = body.pieces[body.pieces.length - 1];
    boot.geometry.translate(x, 0, 0);
    body.oval(mats.fur, [x, 0.3, 0.01], [0.11, 0.045, 0.12]);
    body.oval(mats.brass, [x, 0.2, 0.12], [0.028, 0.022, 0.012]);
    body.profile(mats.velvet, [
      [0.3, 0.0, 0.1, 0.11],
      [0.48, 0.0, 0.11, 0.12],
      [0.7, 0.0, 0.115, 0.125],
      [0.86, 0.0, 0.12, 0.13],
    ]);
    body.pieces[body.pieces.length - 1].geometry.translate(x, 0, 0);
  }

  body.profile(mats.velvet, [
    [0.84, 0.0, 0.2, 0.16],
    [0.98, 0.02, 0.24, 0.2],
    [1.12, 0.06, 0.27, 0.26],
    [1.26, 0.04, 0.25, 0.22],
    [1.4, 0.0, 0.22, 0.17],
    [1.5, -0.01, 0.16, 0.13],
  ]);
  body.oval(mats.velvet, [0, 1.16, 0.16], [0.22, 0.16, 0.16]);
  body.profile(mats.fur, [
    [0.86, 0.0, 0.22, 0.18],
    [0.9, 0.0, 0.23, 0.19],
  ]);
  body.oval(mats.leather, [0, 1.02, 0.02], [0.26, 0.045, 0.2]);
  body.oval(mats.brass, [0, 1.02, 0.2], [0.055, 0.045, 0.018]);
  body.oval(mats.leather, [0, 1.02, 0.215], [0.028, 0.022, 0.01]);
  body.profile(mats.fur, [
    [1.46, 0.0, 0.17, 0.14],
    [1.52, 0.0, 0.15, 0.12],
  ]);
  body.sweep(mats.fur, [
    [0, 1.5, 0.12, 0.035],
    [0, 1.28, 0.2, 0.04],
    [0, 1.08, 0.22, 0.038],
  ]);

  // Toy sack over the left shoulder, with wrapped gifts peeking out.
  body.oval(mats.burlap, [-0.28, 1.18, -0.16], [0.16, 0.22, 0.14], 0.2, 0.4);
  body.sweep(mats.leather, [
    [-0.16, 1.46, -0.02, 0.018],
    [-0.28, 1.34, -0.12, 0.02],
    [-0.3, 1.22, -0.16, 0.018],
  ]);
  if (!far) {
    body.oval(mats.giftA, [-0.3, 1.34, -0.12], [0.05, 0.045, 0.045]);
    body.oval(mats.giftB, [-0.24, 1.36, -0.18], [0.04, 0.04, 0.04]);
    body.oval(mats.velvet, [-0.34, 1.33, -0.18], [0.035, 0.035, 0.035]);
  }

  const torso = body.finish(root);
  torso.name = "santa-torso";

  for (const [side, sculpt] of [[-1, armL], [1, armR]] as const) {
    sculpt.sweep(mats.velvet, [
      [side * 0.22, 1.4, 0.0, 0.075],
      [side * 0.34, 1.22, 0.02, 0.065],
      [side * 0.4, 1.02, 0.04, 0.055],
    ]);
    sculpt.oval(mats.fur, [side * 0.41, 0.98, 0.045], [0.07, 0.04, 0.07]);
    sculpt.oval(mats.leather, [side * 0.42, 0.9, 0.05], [0.055, 0.07, 0.05]);
    sculpt.oval(mats.leather, [side * 0.45, 0.88, 0.09], [0.028, 0.04, 0.03]);
    const arm = sculpt.finish(root, [side * 0.22, 1.4, 0]);
    arm.name = side < 0 ? "santa-arm-l" : "santa-arm-r";
    arm.userData.anim = true;
  }

  head.profile(mats.skin, [
    [1.5, 0.0, 0.05, 0.05],
    [1.54, 0.01, 0.09, 0.08],
    [1.6, 0.02, 0.13, 0.12],
    [1.68, 0.015, 0.145, 0.135],
    [1.76, 0.0, 0.13, 0.12],
    [1.82, -0.01, 0.08, 0.07],
  ]);
  head.oval(mats.skin, [0, 1.66, 0.02], [0.145, 0.16, 0.14]);
  head.oval(mats.blush, [-0.08, 1.62, 0.11], [0.035, 0.022, 0.016]);
  head.oval(mats.blush, [0.08, 1.62, 0.11], [0.035, 0.022, 0.016]);
  head.oval(mats.skin, [0, 1.64, 0.14], [0.028, 0.04, 0.03]);
  for (const side of [-1, 1]) {
    const x = side * 0.048;
    head.oval(mats.white, [x, 1.69, 0.125], [0.028, 0.022, 0.012]);
    head.oval(mats.iris, [x, 1.688, 0.136], [0.016, 0.016, 0.01]);
    head.oval(mats.ink, [x, 1.688, 0.144], [0.008, 0.01, 0.006]);
    if (!far) {
      head.oval(mats.white, [x - 0.006, 1.696, 0.15], [0.005, 0.005, 0.003]);
      head.oval(mats.skin, [x, 1.708, 0.128], [0.03, 0.01, 0.012]);
    }
    head.sweep(mats.white, [
      [side * 0.02, 1.735, 0.12, 0.012],
      [side * 0.055, 1.745, 0.115, 0.016],
      [side * 0.09, 1.73, 0.1, 0.01],
    ]);
    if (!far) {
      head.add(new T.TorusGeometry(0.034, 0.004, 8, 18), mats.brass, [x, 1.69, 0.145]);
    }
  }
  if (!far) head.add(new T.CylinderGeometry(0.004, 0.004, 0.03, 6).rotateZ(Math.PI / 2), mats.brass, [0, 1.69, 0.145]);
  head.sweep(mats.white, [
    [-0.07, 1.64, 0.14, 0.018],
    [-0.03, 1.625, 0.16, 0.022],
    [0.03, 1.625, 0.16, 0.022],
    [0.07, 1.64, 0.14, 0.018],
  ]);
  for (const [y, w, d] of [[1.58, 0.12, 0.1], [1.5, 0.14, 0.12], [1.42, 0.13, 0.11], [1.34, 0.1, 0.09], [1.26, 0.07, 0.06]] as const) {
    head.oval(mats.white, [0, y, 0.1], [w, 0.055, d]);
  }
  head.profile(mats.velvet, [
    [1.78, -0.01, 0.14, 0.13],
    [1.86, -0.02, 0.13, 0.12],
    [1.96, -0.06, 0.09, 0.09],
    [2.04, -0.12, 0.05, 0.05],
    [2.08, -0.16, 0.02, 0.02],
  ]);
  head.profile(mats.fur, [
    [1.76, 0.0, 0.155, 0.145],
    [1.8, 0.0, 0.16, 0.15],
  ]);
  head.oval(mats.fur, [0.02, 2.08, -0.17], [0.045, 0.045, 0.045]);

  const face = head.finish(root, [0, 1.5, 0]);
  face.name = "santa-head";
  face.userData.anim = true;
  root.userData.santa = true;
  return root;
}

const levels: T.Group[] = [];
export function santaFigure() {
  if (!levels.length) levels.push(buildSanta(false), buildSanta(true));
  const group = levels[0].clone(true);
  group.userData.santa = true;
  group.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    const base = child.material;
    child.material = Array.isArray(base) ? base.map((item) => item.clone()) : base.clone();
    if (!Array.isArray(child.material) && !Array.isArray(base)) child.material.onBeforeCompile = base.onBeforeCompile;
  });
  return group;
}

export function animateSanta(group: T.Object3D, time: number, distance: number) {
  group.visible = distance < 95;
  if (!group.visible) return;
  if (!levels.length) levels.push(buildSanta(false), buildSanta(true));
  const far = distance >= 18;
  if (group.userData.distant !== far) {
    const source = levels[far ? 1 : 0];
    group.userData.distant = far;
    for (const part of source.children) {
      const target = group.getObjectByName(part.name);
      if (!target) continue;
      part.children.forEach((mesh, i) => {
        const dest = target.children[i];
        if (dest instanceof T.Mesh && mesh instanceof T.Mesh) {
          dest.geometry = mesh.geometry;
          dest.castShadow = mesh.castShadow && !far;
        }
      });
    }
  }
  if (far) return;
  const head = group.getObjectByName("santa-head");
  const torso = group.getObjectByName("santa-torso");
  const arm = group.getObjectByName("santa-arm-r");
  if (head) {
    head.rotation.y = Math.sin(time * 0.7) * 0.16;
    head.rotation.x = 0.04 * Math.sin(time * 1.35);
    head.rotation.z = 0.03 * Math.sin(time * 0.9);
  }
  if (torso) torso.scale.y = 1 + Math.sin(time * 1.7) * 0.012;
  if (arm) arm.rotation.z = -0.18 + Math.sin(time * 2.1) * 0.22;
}

export function isSantaObject(templateId: string, name = "") {
  return templateId === "santa_claus" || (templateId === "custom_composite" && /^santa claus$/i.test(name.trim()));
}
