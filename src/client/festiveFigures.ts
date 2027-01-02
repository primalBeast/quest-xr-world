import { toymaker } from "./rowan.ts";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type XYZ = [number, number, number];
type Knot = [number, number, number, number];
const gold = "#ffc35c",
  ivory = "#ffedcc",
  red = "#ae142d",
  pine = "#075344",
  ink = "#21131e";
const sides = [-1, 1];

// Bake the sculpted pieces into vertex-coloured meshes per moving part.
// Local +Z is forward. Profiles run from bottom to top, or tail to nose.
export class Sculpt {
  constructor(readonly far = false) {}
  pieces: T.BufferGeometry[] = [];
  add(g: T.BufferGeometry, color: string, p: XYZ = [0, 0, 0], rot: XYZ = [0, 0, 0]) {
    g.rotateX(rot[0])
      .rotateZ(rot[2])
      .rotateY(rot[1])
      .translate(...p);
    g.deleteAttribute("uv");
    const c = new T.Color(color);
    const rgb = [];
    for (let i = 0; i < g.attributes.position.count; i++) {
      const shade = 0.86 + 0.14 * g.attributes.normal.getY(i);
      rgb.push(c.r * shade, c.g * shade, c.b * shade);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    this.pieces.push(g);
  }
  oval(c: string, p: XYZ, radii: XYZ, tilt = 0, yaw = 0, roll = 0) {
    const size = Math.max(...radii);
    if (this.far && size < 0.031) return;
    const n = this.far ? 6 : size > 0.096 ? 20 : size > 0.028 ? 14 : 8;
    this.add(new T.SphereGeometry(1, n, n / 2 + 1).scale(...radii), c, p, [tilt, yaw, roll]);
  }
  box(c: string, p: XYZ, size: XYZ, angle = 0) {
    this.add(new T.BoxGeometry(...size), c, p, [0, 0, angle]);
  }
  // Catmull-Rom centreline with smoothly varying thickness for tines, locks and limbs.
  sweep(c: string, knots: Knot[], squash = 1) {
    if (this.far && knots.every((k) => k[3] < 0.014)) return;
    const curve = new T.CatmullRomCurve3(knots.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const steps = (knots.length - 1) * (this.far ? 2 : 5);
    const segments = this.far ? 5 : 10;
    const g = new T.TubeGeometry(curve, steps, 1, segments, false);
    const pos = g.attributes.position;
    for (let i = 0; i <= steps; i++) {
      const t = curve.getUtoTmapping(i / steps, 0) * (knots.length - 1);
      const j = Math.min(knots.length - 2, Math.floor(t));
      const radius = T.MathUtils.lerp(knots[j][3], knots[j + 1][3], t - j);
      const p = curve.getPointAt(i / steps);
      for (let k = i * (segments + 1); k < (i + 1) * (segments + 1); k++) {
        pos.setXYZ(
          k,
          p.x + (pos.getX(k) - p.x) * radius,
          p.y + (pos.getY(k) - p.y) * radius,
          p.z + (pos.getZ(k) - p.z) * radius * squash,
        );
      }
    }
    g.computeVertexNormals();
    this.add(g, c);
  }
  // Each ring gives axial position, centre offset and the two elliptical radii.
  profile(c: string, rings: Knot[], forward = false) {
    const xyz: number[] = [],
      index: number[] = [];
    const count = this.far ? 10 : 28;
    rings.forEach(([axis, offset, w, h], i) => {
      for (let j = 0; j < count; j++) {
        const a = (j * 2 * Math.PI) / count;
        const x = Math.cos(a) * w,
          d = Math.sin(a) * h;
        if (forward) xyz.push(x, offset - d, axis);
        else xyz.push(x, axis, offset + d);
        if (i) {
          const k = i * count + j,
            next = i * count + ((j + 1) % count);
          index.push(k - count, k, next, k - count, next, next - count);
        }
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    this.add(g, c);
  }
  finish(parent: T.Object3D, pivot: XYZ = [0, 0, 0], light = false) {
    const g = mergeGeometries(this.pieces).translate(-pivot[0], -pivot[1], -pivot[2]);
    const mat = light
      ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
      : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.69 });
    // A little reflected light from the decorations keeps the colours legible at night.
    if (!light)
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(.26,.18,.13) * diffuseColor.rgb * (.7 + .3 * normal.y);",
        );
      };
    const mesh = new T.Mesh(g, mat);
    mesh.position.set(...pivot);
    mesh.castShadow = !light;
    mesh.receiveShadow = !light;
    parent.add(mesh);
    return mesh;
  }
}

function bell(m: Sculpt, x: number, y: number, z: number, r: number) {
  m.oval(gold, [x, y, z], [r, r, r]);
  m.oval("#ffe9aa", [x, y, z], [r * 1.06, r * 0.15, r * 1.06]);
  m.oval("#622414", [x, y - r * 0.45, z + r * 0.88], [r * 0.17, r * 0.18, r * 0.1]);
}
function reindeer(far: boolean) {
  const group = new T.Group(),
    coat = new Sculpt(far),
    head = new Sculpt(far);
  const sable = "#663328",
    brown = "#9b5937",
    cream = "#efce9b",
    dark = "#392126";
  coat.profile(
    brown,
    [
      [-0.79, 1.05, 0.002, 0.002],
      [-0.72, 1.02, 0.18, 0.21],
      [-0.58, 0.99, 0.27, 0.31],
      [-0.32, 0.98, 0.31, 0.345],
      [0, 0.99, 0.3, 0.345],
      [0.31, 1, 0.285, 0.33],
      [0.51, 1.04, 0.244, 0.31],
      [0.63, 1.07, 0.13, 0.23],
      [0.66, 1.06, 0.001, 0.001],
    ],
    true,
  );
  coat.oval(cream, [0, 0.75, -0.1], [0.235, 0.137, 0.48]);
  coat.oval(ivory, [0, 1.08, -0.77], [0.093, 0.16, 0.084], 0.64);
  coat.profile(cream, [
    [0.78, 0.42, 0.04, 0.02],
    [0.9, 0.46, 0.187, 0.22],
    [1.1, 0.47, 0.245, 0.27],
    [1.3, 0.54, 0.21, 0.22],
    [1.5, 0.63, 0.166, 0.17],
    [1.72, 0.69, 0.126, 0.135],
  ]);
  coat.oval(brown, [0, 1.32, 0.43], [0.182, 0.42, 0.155], 0.47);
  for (const s of sides) {
    // Hind hocks bend back, front knees bend forward. Stagger the hooves.
    for (const rear of [false, true]) {
      const x = s * 0.177,
        z = rear ? -0.5 : 0.38,
        step = s * (rear ? -0.1 : 0.087);
      const knee = z + (rear ? -0.155 : 0.002) + step * 0.5,
        foot = z + step - (rear ? 0.09 : 0);
      coat.oval(brown, [x, 0.89, z], [0.125, 0.305, rear ? 0.21 : 0.145], rear ? -0.29 : 0.12);
      coat.sweep(sable, [
        [x, 0.89, z, 0.115],
        [x, 0.63, z + (rear ? 0.072 : 0), 0.081],
        [x, 0.415, knee, 0.054],
        [x, 0.195, foot - 0.025, 0.035],
        [x, 0.1, foot, 0.048],
      ]);
      coat.sweep(cream, [
        [x, 0.208, foot - 0.025, 0.039],
        [x, 0.151, foot - 0.018, 0.045],
        [x, 0.09, foot, 0.047],
      ]);
      for (const split of sides)
        coat.oval(dark, [x + split * 0.026, 0.057, foot + 0.025], [0.033, 0.062, 0.086], -0.22);
    }
    for (let j = 0; j < 6; j++) {
      const x = s * (0.012 + j * 0.027);
      coat.sweep(j % 2 ? cream : ivory, [
        [x, 1.31 - j * 0.015, 0.716 - j * 0.014, 0.04],
        [x, 1.15 - j * 0.019, 0.751 - j * 0.014, 0.042],
        [x * 1.2, 0.89 + j * 0.028, 0.73 - j * 0.01, 0.001],
      ]);
    }
    for (let j = 0; j < 12; j++) {
      const z = -0.55 + j * 0.07,
        y = 1.16 + 0.045 * Math.sin(j * 4.7);
      coat.oval(
        "#dfae76",
        [s * (0.258 - (y - 1.16) * 0.62 - 0.07 * Math.max(0, -z - 0.3)), y, z],
        [0.014, 0.013, 0.024],
      );
    }
  }
  // Velvet saddle blanket with a double border and brass studs.
  for (const [j, c] of [gold, pine, red].entries()) {
    const g = new T.CylinderGeometry(1, 1, 0.56 - j * 0.041, 24, 1, true, -1.72 + j * 0.07, 3.44 - j * 0.14);
    g.rotateX(-Math.PI / 2).scale(0.319 + j * 0.006, 0.365 + j * 0.006, 1);
    coat.add(g, c, [0, 0.99, -0.146]);
  }
  for (const s of sides) {
    for (let j = -2; j <= 2; j++) bell(coat, s * 0.335, 1.036, -0.146 + j * 0.091, 0.018);
  }
  // Eight-point snowflake stitched onto each side of the saddle blanket.
  if (!far)
    for (const s of sides) {
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          dy = Math.sin(a),
          dz = Math.cos(a);
        const stitch = (r: number, w: number): Knot => [s * (0.335 - 0.22 * r * dy), 1.15 + r * dy, -0.146 + r * dz, w];
        coat.sweep(ivory, [stitch(0, 0.006), stitch(0.048, 0.006), stitch(0.083, 0.003)]);
        for (const dir of sides) {
          const tip = stitch(0.066, 0.002);
          tip[1] += dir * 0.016 * dz;
          tip[2] -= dir * 0.016 * dy;
          coat.sweep(gold, [stitch(0.043, 0.005), tip]);
        }
      }
      bell(coat, s * 0.343, 1.15, -0.146, 0.019);
    }
  for (const [i, c] of [gold, red, gold].entries()) {
    coatCollar(coat, c, 1.445 + i * 0.053, 0.602 + i * 0.023, i === 1 ? 0.061 : 0.017);
  }
  for (let j = -3; j <= 3; j++)
    bell(coat, 0.203 * Math.sin(j * 0.56), 1.43, 0.629 + 0.207 * Math.cos(j * 0.56), j === 0 ? 0.048 : 0.032);
  coat.finish(group);

  head.profile(
    brown,
    [
      [0.5, 1.71, 0.005, 0.003],
      [0.57, 1.72, 0.138, 0.152],
      [0.7, 1.73, 0.182, 0.195],
      [0.82, 1.72, 0.163, 0.168],
      [0.94, 1.67, 0.12, 0.117],
      [1.072, 1.61, 0.102, 0.087],
      [1.11, 1.6, 0.001, 0.001],
    ],
    true,
  );
  head.oval(cream, [0, 1.587, 0.997], [0.119, 0.09, 0.146], 0.25);
  head.oval("#f71934", [0, 1.64, 1.115], [0.082, 0.067, 0.061]);
  head.oval("#ffccc0", [-0.029, 1.669, 1.161], [0.017, 0.01, 0.008]);
  for (const s of sides) {
    head.oval(sable, [s * 0.234, 1.844, 0.643], [0.085, 0.204, 0.057], -0.3, 0, -s * 1.03);
    head.oval("#e2a581", [s * 0.25, 1.85, 0.684], [0.055, 0.149, 0.027], -0.27, 0, -s * 1.03);
    head.oval(cream, [s * 0.144, 1.762, 0.822], [0.048, 0.063, 0.077], -0.3, s * 0.3);
    head.oval(dark, [s * 0.157, 1.76, 0.839], [0.044, 0.047, 0.054]);
    head.oval("#120e17", [s * 0.171, 1.765, 0.853], [0.036, 0.04, 0.041]);
    head.oval("#ffffff", [s * 0.185, 1.782, 0.886], [0.009, 0.009, 0.009]);
    head.sweep(sable, [
      [s * 0.119, 1.825, 0.864, 0.006],
      [s * 0.143, 1.832, 0.811, 0.015],
      [s * 0.17, 1.803, 0.761, 0.003],
    ]);
    head.sweep(dark, [
      [s * 0.12, 1.588, 0.986, 0.002],
      [s * 0.113, 1.552, 1.026, 0.005],
      [s * 0.075, 1.543, 1.095, 0.005],
      [0, 1.54, 1.125, 0.004],
    ]);
    const tine = (points: Knot[]) =>
      head.sweep(
        "#b88046",
        points.map(([x, y, z, r]) => [x * s, y, z, r]),
      );
    tine([
      [0.09, 1.87, 0.68, 0.047],
      [0.166, 2.04, 0.63, 0.041],
      [0.34, 2.16, 0.48, 0.034],
      [0.423, 2.34, 0.44, 0.024],
      [0.387, 2.53, 0.53, 0.002],
    ]);
    tine([
      [0.139, 1.99, 0.646, 0.027],
      [0.18, 2.06, 0.803, 0.022],
      [0.158, 2.155, 0.91, 0.002],
    ]);
    tine([
      [0.236, 2.09, 0.56, 0.029],
      [0.255, 2.25, 0.65, 0.021],
      [0.202, 2.402, 0.735, 0.002],
    ]);
    tine([
      [0.345, 2.17, 0.48, 0.027],
      [0.49, 2.245, 0.483, 0.021],
      [0.571, 2.389, 0.535, 0.002],
    ]);
    tine([
      [0.41, 2.29, 0.44, 0.021],
      [0.38, 2.403, 0.645, 0.014],
      [0.313, 2.46, 0.698, 0.002],
    ]);
    tine([
      [0.417, 2.335, 0.445, 0.018],
      [0.513, 2.439, 0.412, 0.014],
      [0.52, 2.514, 0.444, 0.001],
    ]);
  }
  const face = head.finish(group, [0, 1.61, 0.67]);
  face.name = "stag-head";
  face.userData.anim = true;
  return group;
}

function coatCollar(m: Sculpt, c: string, y: number, z: number, h: number) {
  m.add(new T.CylinderGeometry(0.201, 0.215, h * 2, 24), c, [0, y, z], [0.38, 0, 0]);
}

export interface Uniform {
  cloth: string;
  trim: string;
  hair: string;
  light: string;
}
export function elf(gift: boolean, far: boolean, uniform?: Uniform) {
  const group = new T.Group(),
    suit = new Sculpt(far),
    head = new Sculpt(far);
  const cloth = uniform?.cloth ?? (gift ? red : pine),
    trim = uniform?.trim ?? (gift ? pine : red);
  const skin = gift ? "#b86d48" : "#f2b48a",
    blush = gift ? "#a24232" : "#ec806b";
  const hair = uniform?.hair ?? (gift ? "#37202a" : "#934025"),
    light = uniform?.light ?? (gift ? "#582e23" : "#cc6231");
  const boots = "#41222a";
  for (const s of sides) {
    const x = 0.087 * s;
    for (let j = 0; j < 8; j++)
      suit.add(new T.CylinderGeometry(0.056, 0.056, 0.033, 12), j % 2 ? ivory : trim, [x, 0.16 + j * 0.032, 0]);
    suit.oval(boots, [x, 0.094, 0.033], [0.081, 0.095, 0.115]);
    suit.sweep(boots, [
      [x, 0.087, 0.041, 0.076],
      [x, 0.058, 0.147, 0.058],
      [x + s * 0.027, 0.074, 0.217, 0.038],
      [x + s * 0.042, 0.127, 0.241, 0.003],
    ]);
    suit.oval(trim, [x, 0.169, 0], [0.086, 0.037, 0.084]);
    bell(suit, x + s * 0.042, 0.128, 0.24, 0.021);
  }
  suit.profile(cloth, [
    [0.33, 0, 0.01, 0.01],
    [0.334, 0, 0.202, 0.149],
    [0.36, 0, 0.207, 0.154],
    [0.495, 0, 0.151, 0.133],
    [0.656, 0, 0.174, 0.125],
    [0.712, 0, 0.112, 0.093],
    [0.732, 0, 0.065, 0.07],
  ]);
  suit.profile(gold, [
    [0.351, 0, 0.211, 0.155],
    [0.366, 0, 0.209, 0.156],
  ]);
  suit.profile(boots, [
    [0.46, 0, 0.171, 0.144],
    [0.52, 0, 0.163, 0.139],
  ]);
  suit.box(gold, [0, 0.49, 0.145], [0.089, 0.067, 0.015]);
  suit.box(boots, [0, 0.49, 0.155], [0.061, 0.042, 0.01]);
  suit.box(gold, [0.013, 0.49, 0.165], [0.044, 0.009, 0.008]);
  for (let j = 0; j < 3; j++) bell(suit, 0, 0.554 + j * 0.045, 0.132, 0.016);
  for (let j = 0; j < 26; j++) {
    const a = (2 * Math.PI * j) / 26;
    suit.oval(ivory, [0.199 * Math.sin(a), 0.39, 0.151 * Math.cos(a)], [0.009, 0.015, 0.009]);
  }
  for (const s of uniform ? [] : sides) {
    const reach = gift || s === 1;
    const hand: XYZ = gift ? [s * 0.163, 0.59, 0.291] : reach ? [0.344, 0.72, 0.155] : [-0.197, 0.477, 0.099];
    const elbow: XYZ = gift ? [s * 0.239, 0.535, 0.125] : reach ? [0.256, 0.566, 0.057] : [-0.269, 0.56, -0.006];
    suit.sweep(cloth, [
      [s * 0.117, 0.636, 0, 0.083],
      [...elbow, 0.072],
      [...hand, 0.051],
    ]);
    suit.oval(ivory, hand.map((v, i) => v * 0.74 + elbow[i] * 0.26) as XYZ, [0.071, 0.066, 0.068]);
    suit.oval(trim, hand, [0.063, 0.07, 0.067]);
    suit.oval(trim, [hand[0] - s * 0.043, hand[1] + 0.025, hand[2] + 0.035], [0.032, 0.041, 0.035]);
  }
  // Rolled wool scarf, striped fringe and a brass clasp.
  for (let j = 0; j < 3; j++)
    suit.oval(j === 1 ? gold : trim, [0, 0.697 + j * 0.029, 0], [0.176, 0.044, 0.161], 0, 0, 0.09);
  suit.sweep(
    trim,
    [
      [-0.105, 0.713, 0.12, 0.045],
      [-0.128, 0.599, 0.139, 0.045],
      [-0.101, 0.513, 0.154, 0.046],
    ],
    0.36,
  );
  for (let i = 0; i < 6; i++) suit.box(gold, [-0.14 + i * 0.015, 0.503, 0.155], [0.007, 0.042, 0.012]);
  bell(suit, -0.107, 0.699, 0.146, 0.032);
  if (uniform) {
    suit.box(ivory, [0,.49,.147], [.209,.224,.019]);
    suit.box(trim, [0,.426,.16], [.165,.065,.012]);
  } else if (gift) {
    suit.box("#06525a", [0, 0.602, 0.268], [0.288, 0.223, 0.218]);
    suit.box("#0b8882", [0, 0.704, 0.268], [0.301, 0.054, 0.233]);
    suit.box(gold, [0, 0.606, 0.268], [0.039, 0.259, 0.238]);
    suit.box(gold, [0, 0.609, 0.268], [0.304, 0.253, 0.036]);
    for (const s of sides)
      suit.add(
        new T.TorusGeometry(0.047, 0.009, 6, 16).scale(1, 0.55, 1),
        gold,
        [s * 0.047, 0.759, 0.268],
        [0, 0, s * 0.38],
      );
  } else {
    const x = 0.344,
      z = 0.155;
    suit.add(new T.TorusGeometry(0.066, 0.008, 6, 18), gold, [x, 0.653, z]);
    for (const y of [0.382, 0.58]) suit.add(new T.CylinderGeometry(0.104, 0.104, 0.031, 8), boots, [x, y, z]);
    suit.add(new T.CylinderGeometry(0.028, 0.11, 0.064, 8), gold, [x, 0.624, z]);
    for (let j = 0; j < 4; j++)
      suit.box(
        boots,
        [x + 0.067 * Math.cos(j * 1.571 + 0.785), 0.48, z + 0.067 * Math.sin(j * 1.571 + 0.785)],
        [0.014, 0.187, 0.014],
      );
    const glow = new Sculpt(far);
    glow.add(new T.CylinderGeometry(0.08, 0.08, 0.183, 8), "#ffba39", [x, 0.48, z]);
    for (let j = 0; j < 8; j++) {
      const a = ((j + 0.5) * Math.PI) / 4;
      glow.oval("#fff5bb", [x + 0.072 * Math.sin(a), 0.48, z + 0.072 * Math.cos(a)], [0.019, 0.064, 0.01], 0, a);
    }
    glow.finish(group, [0, 0, 0], true);
  }
  suit.finish(group);
  head.oval(hair, [0, 0.957, -0.043], [0.22, 0.231, 0.2]);
  head.profile(skin, [
    [0.744, 0.033, 0.035, 0.052],
    [0.78, 0.035, 0.105, 0.102],
    [0.838, 0.023, 0.169, 0.142],
    [0.904, 0.014, 0.195, 0.166],
    [1, 0.005, 0.196, 0.173],
    [1.106, 0, 0.145, 0.131],
    [1.146, 0, 0.002, 0.002],
  ]);
  for (const s of sides) {
    head.sweep(
      skin,
      [
        [s * 0.147, 0.917, 0.002, 0.063],
        [s * 0.247, 0.944, 0, 0.057],
        [s * 0.321, 1.026, -0.045, 0.002],
      ],
      0.55,
    );
    head.sweep(
      blush,
      [
        [s * 0.183, 0.914, 0.035, 0.022],
        [s * 0.238, 0.95, 0.03, 0.027],
        [s * 0.298, 0.996, -0.012, 0.001],
      ],
      0.4,
    );
    bell(head, s * 0.219, 0.887, 0.036, 0.02);
    const x = s * 0.081;
    head.oval("#fff5dc", [x, 0.934, 0.163], [0.044, 0.052, 0.019], 0, s * 0.37);
    head.oval(ink, [x, 0.94, 0.175], [0.037, 0.047, 0.019], 0, s * 0.32);
    head.oval(gift ? "#ac6334" : "#218b7d", [x, 0.935, 0.19], [0.029, 0.035, 0.013], 0, s * 0.28);
    head.oval(ink, [x, 0.94, 0.2], [0.021, 0.027, 0.01], 0, s * 0.22);
    head.oval("#ffffff", [x - 0.009, 0.954, 0.212], [0.008, 0.009, 0.005]);
    head.oval("#fffae7", [x + 0.01, 0.929, 0.211], [0.004, 0.004, 0.003]);
    head.sweep(hair, [
      [s * 0.043, 1, 0.169, 0.004],
      [s * 0.082, 1.014, 0.163, 0.011],
      [s * 0.13, 0.998, 0.137, 0.002],
    ]);
    head.oval(blush, [s * 0.118, 0.875, 0.143], [0.041, 0.02, 0.01], 0, s * 0.65);
    for (let j = 0; j < 3; j++)
      head.oval(hair, [s * (0.094 + j * 0.017), 0.88 + 0.006 * (j % 2), 0.17 - j * 0.012], [0.003, 0.003, 0.003]);
    if (!gift) {
      for (let i = 0; i < 7; i++)
        head.oval(
          i % 2 ? hair : light,
          [s * (0.186 + 0.013 * (i % 2)), 0.953 - i * 0.049, 0.053 + i * 0.014],
          [0.052 - i * 0.003, 0.057, 0.044],
          0,
          0,
          s * (i % 2 ? 0.6 : -0.6),
        );
      for (const dir of sides)
        head.oval(red, [s * 0.192 + dir * 0.032, 0.638, 0.156], [0.041, 0.027, 0.024], 0, 0, dir * 0.43);
      bell(head, s * 0.192, 0.638, 0.181, 0.019);
    }
  }
  head.oval(skin, [0, 0.891, 0.189], [0.031, 0.026, 0.03]);
  head.sweep("#70222a", [
    [-0.064, 0.853, 0.161, 0.002],
    [-0.032, 0.835, 0.166, 0.006],
    [0, 0.83, 0.166, 0.006],
    [0.035, 0.835, 0.166, 0.006],
    [0.064, 0.856, 0.161, 0.002],
  ]);
  for (let j = -4; j <= 4; j++) {
    const x = j * 0.042;
    head.oval(
      j % 3 ? hair : light,
      [x, 1.071 - 0.034 * Math.abs(j / 4), 0.163 - 0.065 * (j / 4) ** 2],
      [0.05, 0.061 + 0.018 * Math.sin(j), 0.039],
      0,
      0,
      gift ? -0.3 : 0.67,
    );
  }
  const bend = gift ? -1 : 1;
  head.sweep(cloth, [
    [0, 1.068, 0, 0.222],
    [0, 1.181, -0.02, 0.198],
    [bend * 0.05, 1.305, -0.036, 0.135],
    [bend * 0.181, 1.382, -0.028, 0.079],
    [bend * 0.293, 1.337, 0.007, 0.047],
    [bend * 0.324, 1.242, 0.042, 0.003],
  ]);
  head.profile(trim, [
    [1.057, 0, 0.221, 0.214],
    [1.066, 0, 0.235, 0.223],
    [1.14, 0, 0.233, 0.224],
    [1.152, 0, 0.212, 0.219],
  ]);
  for (const y of [1.07, 1.139])
    head.profile(gold, [
      [y - 0.006, 0, 0.236, 0.229],
      [y + 0.006, 0, 0.236, 0.229],
    ]);
  for (let j = 0; j < 24; j++) {
    const a = (j * Math.PI) / 12;
    const x = 0.236 * Math.sin(a),
      z = 0.227 * Math.cos(a);
    head.oval(ivory, [x, 1.104, z], [0.01, 0.021, 0.01]);
    if (j % 2 === 0) head.oval(ivory, [x, 1.104, z], [0.02, 0.007, 0.008], 0, a);
  }
  head.oval(ivory, [bend * 0.324, 1.218, 0.042], [0.063, 0.062, 0.063]);
  for (let j = 0; j < 15; j++)
    head.oval(
      ivory,
      [bend * 0.324 + 0.047 * Math.sin(j * 2), 1.218 + 0.029 * Math.cos(j), 0.042 + 0.037 * Math.cos(3 * j)],
      [0.026, 0.024, 0.026],
    );
  // Holly sprig tucked into the hat band.
  if (!far) {
    for (const a of [-0.9, 0.12, 1.12]) {
      head.oval(
        "#218658",
        [-0.117 + 0.046 * Math.sin(a), 1.133 + 0.052 * Math.cos(a), 0.209],
        [0.025, 0.061, 0.013],
        0,
        0,
        -a,
      );
    }
    for (const j of [-1, 0, 1]) {
      head.oval("#ed1a36", [-0.117 + j * 0.026, 1.112 + Math.abs(j) * 0.021, 0.232], [0.019, 0.019, 0.018]);
      head.oval("#ffa293", [-0.121 + j * 0.026, 1.119 + Math.abs(j) * 0.021, 0.247], [0.004, 0.004, 0.004]);
    }
  }
  const face = head.finish(group, [0, 0.755, 0]);
  face.name = gift ? "gift-head" : "lantern-head";
  face.userData.anim = true;
  return group;
}

// Cache both resolutions and share their geometry across the two islands.
const models = new Map<string, T.Group[]>();
export function festiveFigure(id: string) {
  let levels = models.get(id);
  if (!levels) {
    levels = [false, true].map((far) => (id==="starlight-rowan" || id==="starlight-rowan-v2" || id==="starlight-rowan-v3" || id==="starlight-rowan-v4" ? toymaker(far, id==="starlight-rowan-v4" ? "v4" : id==="starlight-rowan-v3" ? "v3" : id==="starlight-rowan-v2" ? "v2" : false) : id === "starlight-stag" ? reindeer(far) : elf(id === "starlight-gift", far)));
    models.set(id, levels);
  }
  const group = levels[0].clone();
  group.userData.festive = id;
  // Transporter opacity and emissive state belong to each instance.
  for (const child of group.children)
    if (child instanceof T.Mesh) {
      const base = child.material;
      child.material = base.clone();
      child.material.onBeforeCompile = base.onBeforeCompile;
    }
  return group;
}

export function animateFigure(group: T.Object3D, time: number, distance: number) {
  group.visible = distance < 95;
  if (!group.visible) return;
  const levels = models.get(group.userData.festive);
  if (!levels) return;
  const far = distance >= 18;
  if (group.userData.distant !== far) {
    const source = levels[far ? 1 : 0].children;
    source.forEach((part, i) => {
      const target = group.children[i];
      if (target instanceof T.Mesh && part instanceof T.Mesh) {
        target.geometry = part.geometry;
        target.castShadow = part.castShadow && !far;
      }
    });
    group.userData.distant = far;
  }
  if (far) return;
  const face = group.children.find((c) => c.userData.anim);
  if (!face) return;
  const stag = face.name === "stag-head";
  const phase = face.name === "gift-head" ? 2.4 : stag ? 4.8 : 0;
  face.rotation.y = Math.sin(time * 0.76 + phase) * (stag ? 0.18 : 0.13);
  face.rotation.x = 0.047 * Math.sin(time * 1.6 + phase);
  face.rotation.z = stag ? 0 : 0.063 * Math.sin(time * 0.91 + phase);
}
