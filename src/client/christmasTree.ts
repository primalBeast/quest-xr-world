import * as THREE from "three";

const tau = 2 * Math.PI;
const clock = { value: 0 };
const polar = (a: number, r: number, y: number) => new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a));
const radius = (y: number) => 2.48 * Math.pow(Math.max(0, 1 - (y - 1) / 7), 0.86);

// Paint a single fir spray once. Cutout edges write depth, including in stereo.
function firSpray(random: () => number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d")!;
  function line(x: number, y: number, u: number, v: number, width: number, color: string) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  line(256, 512, 256, 32, 9, "#695237");
  for (let i = 0; i < 44; i++) {
    const sign = i % 2 ? 1 : -1;
    const y = 505 - i * 10;
    const w = (46 + 165 * Math.sin(i / 44 * Math.PI + 0.35)) * (0.72 + random() * 0.32);
    const h = Math.min(y - 30, 70 + random() * 105);
    line(256, y, 256 + sign * w, y - h, 5, "#28543f");
    for (let j = 0; j < 66; j++) {
      const t = j / 66;
      const x = 256 + sign * w * t;
      const base = y - h * t;
      const length = (0.4 + random() * 0.6) * (1 - 0.4 * t);
      const color = new THREE.Color("#104334").lerp(new THREE.Color("#83bf96"), (random() + t) * 0.45);
      line(x, base, x + sign * length * (j % 2 ? 56 : -10), base - length * (j % 2 ? 5 : 55), 3 + random() * 3, color.getStyle());
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// All lamps share one draw. Expand each quad in the current eye's view plane.
function fairyLights(centres: THREE.Vector3[], random: () => number) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("lamp", new THREE.InstancedBufferAttribute(new Float32Array(
    centres.flatMap((p, i) => [p.x, p.y, p.z, i === 0 ? 1.38 : 0.13 + random() * 0.13])
  ), 4));
  geometry.instanceCount = centres.length;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 7);
  const material = new THREE.ShaderMaterial({
    uniforms: { clock },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 lamp;
      uniform float clock;
      varying vec2 offset;
      varying float glow;
      void main() {
        vec4 centre = modelViewMatrix * vec4(lamp.xyz, 1.);
        float phase = dot(lamp.xyz, vec3(37.,21.,43.));
        glow = .63 + .37 * sin(clock * 2. + phase);
        offset = position.xy;
        centre.xy += offset * lamp.w;
        centre.z += lamp.w * .16;
        gl_Position = projectionMatrix * centre;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float glow;
      void main() {
        float r = length(offset);
        float flare = exp(-95. * min(abs(offset.x),abs(offset.y))) * pow(glow, 6.);
        float halo = (exp(-4.6*r) + flare * .5) * (1.-smoothstep(.5,1.,r));
        vec3 warm = vec3(1.,.49,.12) * halo * glow;
        gl_FragColor = vec4(warm + vec3(1.,.95,.72)*(1.-smoothstep(.065,.14,r)),1.);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.raycast = () => {};
  return mesh;
}

function buildFir() {
  const tree = new THREE.Group();
  // Private sequence keeps decorations fixed across terrain rebuilds.
  let seed = 2512;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const transform = new THREE.Object3D();
  function batch(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, interactive = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    // The solid core receives controller hits for the entire canopy.
    if (!interactive) mesh.raycast = () => {};
    mesh.count = 0;
    tree.add(mesh);
    const place = (p: THREE.Vector3, w: number, h: number, d: number, color: string | THREE.Color, yaw = 0, pitch = 0, roll = 0) => {
      transform.position.copy(p);
      transform.rotation.set(pitch, yaw, roll, "YXZ");
      transform.scale.set(w, h, d);
      transform.updateMatrix();
      mesh.setColorAt(mesh.count, new THREE.Color(color));
      mesh.setMatrixAt(mesh.count++, transform.matrix);
    };
    return Object.assign(place, { mesh });
  }
  const wood = batch(new THREE.CylinderGeometry(.75, 1, 1, 10), new THREE.MeshStandardMaterial(), 128);
  wood(new THREE.Vector3(0, 1, 0), .29, 2.2, .29, "#643e2d");
  const core = batch(new THREE.ConeGeometry(1, 1, 16), new THREE.MeshStandardMaterial({ roughness: 1 }), 16);
  const needles = firSpray(rand);
  const frond = batch(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({
    map: needles, alphaTest: .34, side: THREE.DoubleSide, roughness: .95,
    emissiveMap: needles, emissive: "#608272",
  }), 1500, false);
  const frost = batch(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({
    map: needles, alphaTest: .44, side: THREE.DoubleSide,
    emissive: "#738298", roughness: 1,
  }), 600, false);
  for (let k = 0; k < 15; k++) {
    const y = 1 + k * .46;
    const r = radius(y);
    const count = 26 - k;
    core(new THREE.Vector3(0, y + .48, 0), r * .77, 1.35, r * .77, "#103c30", k);
    for (let i = 0; i < count; i++) {
      const a = (i + rand() * .42) * tau / count + k * 2.4;
      const tip = r * (.91 + rand() * .13);
      const base = y + rand() * .28;
      const size = .46 + .27 * r;
      for (let j = -2; j <= 2; j++) {
        const angle = a + j * .21;
        const pitch = 2.05 + rand() * .58 - k * .012;
        const centre = polar(a, tip - size * .43, base + .14);
        centre.add(polar(a + Math.PI / 2, j * size * .105, -Math.abs(j) * .055));
        const yaw = Math.PI / 2 - angle;
        frond(centre, size * .71, size, 1, rand() < .4 ? "#8bc4ac" : "#d5f9dd", yaw, pitch, j * .42);
        if (j === 0 || (Math.abs(j) === 1 && rand() < .38)) {
          centre.y += .055;
          frost(centre, size * .55, size * .88, 1, new THREE.Color(9, 4, 6), yaw, pitch, j * .42);
        }
      }
    }
  }

  // A painted studio reflection moves with the eye, without a cube-map pass.
  const glass = document.createElement("canvas");
  glass.width = glass.height = 256;
  const ctx = glass.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  ["#e8d7be", "#dbedff", "#aaacbe", "#42283a", "#867267", "#fff1d9"].forEach((c, i) => gradient.addColorStop(i / 5, c));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  for (const [x, y, w, h] of [[74, 63, 28, 9], [183, 97, 8, 27], [97, 81, 5, 5]]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, -.52, 0, tau);
    ctx.fill();
  }
  const reflection = new THREE.CanvasTexture(glass);
  reflection.colorSpace = THREE.SRGBColorSpace;
  const lacquer = new THREE.MeshMatcapMaterial({ matcap: reflection });
  const glassMaterial = lacquer.clone();
  // Preserve untinted window highlights and add a pair of fine gilded bands.
  glassMaterial.onBeforeCompile = shader => {
    shader.vertexShader = "varying float latitude;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n latitude = position.y;"
    );
    shader.fragmentShader = "varying float latitude;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>", `
        float band = abs(abs(latitude) - .25);
        float width = max(.001, fwidth(latitude));
        float gilding = 1. - smoothstep(.012, .012 + width, band);
        outgoingLight = mix(outgoingLight, vec3(1.,.55,.075) * (.45 + matcapColor.r), gilding * min(1., .025 / width));
        outgoingLight += vec3(1.6,1.38,1.1) * smoothstep(.91,1.,matcapColor.r);
        outgoingLight += vec3(.42,.28,.13) * pow(1. - abs(dot(normal,viewDir)), 3.);
        #include <opaque_fragment>`
    );
  };
  const detailed = new THREE.SphereGeometry(1, 16, 12);
  const distant = new THREE.SphereGeometry(1, 6, 4);
  const ball = batch(detailed, glassMaterial, 120, false);
  const colours = ["#ff1637", "#ffc34b", "#bd0935", "#ffedd1", "#087d92"];
  const lamps = [new THREE.Vector3(0, 8.48, 0)];
  const cord = batch(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), new THREE.MeshBasicMaterial({color: "#ffc568"}), 500, false);
  for (let tier = 0; tier < 8; tier++) {
    const y = 1.36 + tier * .82;
    const loops = 9 - Math.floor(tier * .75);
    const steps = loops * 8;
    function strand(i: number) {
      const a = tau * i / steps + tier * 1.75;
      const h = y + .21 * Math.cos(a * loops - tier * 1.75 * loops) + .09 * Math.sin(3 * a);
      return polar(a, radius(h) + .085, h);
    }
    for (let i = 0; i < steps; i++) {
      const p = strand(i);
      const next = strand(i + 1);
      const axis = next.clone().sub(p);
      cord(p.clone().lerp(next, .5), .012, axis.length() + .006, .012, "#ffffff",
        Math.atan2(axis.x, axis.z), Math.acos(axis.y / axis.length()));
      lamps.push(p);
      if (i % 4 === 0) {
        const s = (.11 + rand() * .065) * (1 - tier * .048);
        const drop = i % 8 === 0 ? 1.32 : 1;
        wood(p.clone().add(new THREE.Vector3(0, -.042, 0)), .038, .09, .038, "#ffc55a");
        const centre = p.clone();
        centre.y -= .07 + s * drop;
        ball(centre, s, s * drop, s, colours[Math.floor(rand() * colours.length)]);
      }
    }
  }
  for (let i = 0; i < 230; i++) {
    const y = 1.08 + Math.pow(rand(), 1.35) * 6.7;
    lamps.push(polar(rand() * tau, radius(y) * (.93 + .12 * rand()), y));
  }
  tree.add(fairyLights(lamps, rand));

  // Folded metal star with alternating bright and shaded triangular facets.
  const points: number[] = [], tints: number[] = [];
  function edge(i: number) {
    const a = tau * i / 10;
    const r = i % 2 ? .30 : .68;
    return [r * Math.sin(a), r * Math.cos(a), 0];
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      points.push(0, 0, side * .235, ...edge(i), ...edge(i + 1));
      const tint = new THREE.Color(i % 2 ? "#ff9816" : "#ffec83");
      tints.push(2, 1.7, .72, ...tint.toArray(), ...tint.toArray());
    }
  }
  const star = new THREE.BufferGeometry();
  star.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  star.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
  const crown = new THREE.Mesh(star, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
  crown.position.y = 8.48;
  tree.add(crown);
  wood(new THREE.Vector3(0, 7.89, 0), .05, .6, .05, "#ffc456");

  // Bake face shading so the gifts retain some colour on moonless nights.
  const box = new THREE.BoxGeometry();
  const faces = [.58, .58, 1, .25, .32, .32];
  box.setAttribute("color", new THREE.Float32BufferAttribute(faces.flatMap(v => Array(12).fill(v)), 3));
  const wrap = batch(box, new THREE.MeshBasicMaterial({ vertexColors: true }), 48);
  const bow = batch(new THREE.TorusGeometry(1, .18, 5, 14), lacquer, 24);
  for (let i = 0; i < 11; i++) {
    const a = tau * i / 11;
    const s = .39 + rand() * .28;
    const h = .32 + rand() * .33;
    const p = polar(a, 1.34 + rand() * .65, h / 2 - .04);
    const ribbon = i % 3 ? "#ffc85a" : "#fff8e7";
    wrap(p, s, h, s, ["#b80829", "#0e7666", "#244574", "#da292f"][i % 4], -a);
    wrap(p, .09, h + .01, s + .01, ribbon, -a);
    wrap(p, s + .01, h + .01, .09, ribbon, -a);
    for (const side of [-1, 1]) {
      bow(p.clone().add(polar(a, side * .09, h / 2 + .06)), .105, .052, .07, ribbon, -a, 0, side * .45);
    }
  }
  return {
    tree,
    animate(time: number, near: boolean) {
      clock.value = time;
      ball.mesh.geometry = near ? detailed : distant;
    },
  };
}

// The starter village is rebuilt on chunk changes. Reparent its one tree
// instead of reallocating buffers, textures and instance matrices.
let fir: ReturnType<typeof buildFir> | undefined;
export function heroTree(x: number, z: number, y: number) {
  fir ??= buildFir();
  fir.tree.visible = true;
  fir.tree.position.set(x, y, z);
  return fir.tree;
}

export function updateTree(time: number, near: boolean) {
  fir?.animate(time, near);
}

export function festiveFir() {
  fir ??= buildFir();
  const copy = fir.tree.clone();
  copy.visible = true;
  return copy;
}

export function tickFir(time: number) {
  clock.value = time;
}
