import * as T from "three";

// The profiles are measured on the two 1024 x 1536 costume plates. Each
// section supplies its height, left/right silhouette, half-depth and centre Z.
type Section = [number, number, number, number, number?];
const unit = 1.54 / 1500;
const maps = new Map<string, T.Texture>();
function texture(url: string) {
  let map = maps.get(url);
  if (!map && typeof document !== "undefined") {
    map = new T.TextureLoader().load(url);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    maps.set(url, map);
  }
  return map ?? null;
}

// Blend both projections at grazing angles. One material per moving part
// keeps the hat, skin and wool continuous as the viewer walks around Rowan.
function fabric() {
  const m = new T.MeshStandardMaterial({ map: texture("/rowan.webp"), roughness: 0.84 });
  const back = texture("/rowan-back.webp");
  m.onBeforeCompile = (shader) => {
    shader.uniforms.rearMap = { value: back };
    shader.vertexShader =
      "attribute vec2 rear; varying vec2 vRear;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vRear=rear;");
    shader.fragmentShader =
      "uniform sampler2D rearMap; varying vec2 vRear;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      #ifdef USE_MAP
        vec4 frontTexel=texture2D(map,vMapUv);
        vec4 backTexel=texture2D(rearMap,vec2(vRear.x,vMapUv.y));
        diffuseColor*=mix(frontTexel,backTexel,smoothstep(0.,1.,vRear.y));
      #endif
    `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance+=vec3(.22,.18,.15)*diffuseColor.rgb;",
        );
  };
  return m;
}

// Low relief for the brow, sockets, bridge, cheekbones, lips and chin.
function faceDepth(x: number, y: number) {
  const dx = x - 505;
  const lobe = (u: number, v: number, w: number, h: number) =>
    Math.exp(-(((Math.abs(dx) - u) / w) ** 2 + ((y - v) / h) ** 2));
  return (
    24 * lobe(0, 181, 16, 13) +
    12 * lobe(0, 161, 13, 27) +
    6 * lobe(31, 134, 29, 13) -
    4 * lobe(31, 154, 19, 10) +
    11 * lobe(38, 176, 20, 15) +
    12 * lobe(0, 205, 40, 12) +
    9 * lobe(0, 232, 42, 21)
  );
}

class Tailor {
  xyz: number[] = [];
  uv: number[] = [];
  rear: number[] = [];
  indices = [[] as number[], [] as number[]];
  seams: [number, number][] = [];
  constructor(readonly far: boolean) {}
  loft(rows: Section[], feature: "face" | "coat" | "plain" = "plain", segmentsPerHalf?: number, farSegmentsPerHalf?: number) {
    const n = this.far ? farSegmentsPerHalf ?? 6 : segmentsPerHalf ?? (feature === "face" ? 48 : 18);
    const stride = n + 1;
    const first = this.xyz.length / 3;
    for (const side of [0, 1]) {
      const start = this.xyz.length / 3;
      for (const [i, [y, l, r, d, z = 0]] of rows.entries()) {
        const centre = (l + r) / 2,
          radius = (r - l) / 2;
        for (let j = 0; j <= n; j++) {
          const a = (j * Math.PI) / n;
          const x = centre - radius * Math.cos(a);
          const f = Math.sin(a);
          let depth = z + (side ? -1 : 1) * d * f;
          if (side === 0) {
            if (feature === "face") depth += faceDepth(x, y) * f;
            if (feature === "coat") {
              const bump = (u: number, v: number, w: number, h: number) =>
                Math.exp(-(((x - u) / w) ** 4 + ((y - v) / h) ** 4));
              depth += f * (32 * bump(615, 702, 58, 63) + 12 * bump(505, 628, 38, 31) + 18 * bump(598, 459, 49, 129));
            }
          }
          this.xyz.push((x - 505) * unit, (1514 - y) * unit, depth * unit);
          // Inset the UVs around silhouette edges to keep the studio backdrop out of the mip chain.
          const inset = Math.min(radius * 0.37, feature === "face" ? 4 : feature === "coat" ? 14 : 18);
          const u = x + Math.cos(a) * inset * (1 - f * 0.65);
          const back = 1018 - u + (y > 1200 ? (centre > 505 ? -5 : 4) : 0);
          this.uv.push(u / 1024, 1 - y / 1536);
          this.rear.push(back / 1024, 0.5 + (side ? 1 : -1) * Math.min(0.5, f * 1.4));
          const k = start + i * stride + j;
          if (side && (j === 0 || j === n)) this.seams.push([first + i * stride + j, k]);
          if (i && j) {
            const a = k - stride - 1,
              b = k - stride,
              c = k - 1;
            this.indices[side].push(...(side ? [a, b, c, c, b, k] : [a, c, b, c, k, b]));
          }
        }
      }
    }
  }
  mesh(materials: T.Material, pivot = 1514) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("rear", new T.Float32BufferAttribute(this.rear, 2));
    g.setIndex(this.indices[0].concat(this.indices[1]));

    g.computeVertexNormals();
    const normals = g.attributes.normal;
    for (const [a, b] of this.seams) {
      const v = new T.Vector3()
        .fromBufferAttribute(normals, a)
        .add(new T.Vector3().fromBufferAttribute(normals, b))
        .normalize();
      normals.setXYZ(a, v.x, v.y, v.z);
      normals.setXYZ(b, v.x, v.y, v.z);
    }
    const lift = (1514 - pivot) * unit;
    const mesh = new T.Mesh(g.translate(0, -lift, 0), materials);
    mesh.position.y = lift;
    mesh.castShadow = !this.far;
    mesh.receiveShadow = true;
    return mesh;
  }
}

// Near-LOD segment counts for starlight-rowan-v2. Far LOD stays at 6.
export const ROWAN_V2_SEGMENTS = [16, 8, 10, 8, 6, 8, 10, 10, 8, 6, 8, 10, 36, 6, 6, 12, 8, 8] as const;
export const ROWAN_V3_NEAR = [12, 6, 6, 6, 4, 6, 6, 6, 6, 4, 6, 6, 22, 4, 4, 8, 4, 6] as const;
export const ROWAN_V3_FAR = [6, 6, 6, 6, 4, 6, 6, 6, 6, 4, 6, 6, 10, 4, 4, 6, 4, 6] as const;
export const ROWAN_V4_NEAR = [10, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 16, 4, 4, 6, 4, 4] as const;
export const ROWAN_V4_FAR = [6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 8, 4, 4, 6, 4, 4] as const;

export function toymaker(far: boolean, variant: boolean | "v2" | "v3" | "v4" = false) {
  const kind = variant === true || variant === "v2" ? "v2" : variant === "v3" ? "v3" : variant === "v4" ? "v4" : "v1";
  const group = new T.Group(),
    body = new Tailor(far),
    head = new Tailor(far);
  const materials = fabric();
  let loftIndex = 0;
  const detail = () => {
    const index = loftIndex++;
    if (kind === "v2") return [ROWAN_V2_SEGMENTS[index], undefined] as const;
    if (kind === "v3") return [ROWAN_V3_NEAR[index], ROWAN_V3_FAR[index]] as const;
    if (kind === "v4") return [ROWAN_V4_NEAR[index], ROWAN_V4_FAR[index]] as const;
    return [undefined, undefined] as const;
  };
  const lodRows = (rows: Section[], farRows?: Section[]) => (kind === "v4" && far && farRows ? farRows : rows);
  const torso: Section[] = [
    [252, 505, 505, 0],
    [273, 422, 590, 102],
    [290, 398, 618, 128],
    [311, 352, 657, 133],
    [333, 320, 682, 127],
    [355, 337, 671, 137],
    [400, 352, 656, 146],
    [466, 363, 645, 148],
    [520, 365, 646, 137],
    [580, 371, 641, 125],
    [596, 360, 651, 137],
    [625, 355, 654, 138],
    [643, 356, 653, 139],
    [660, 354, 658, 137],
    [697, 342, 670, 141],
    [744, 331, 678, 149],
    [770, 326, 680, 153],
    [837, 312, 691, 166],
    [894, 301, 703, 175],
    [950, 288, 715, 182],
    [963, 330, 673, 167],
    [970, 503, 503, 0],
  ];
  const coat = detail();
  const coatRows: Section[] = kind === "v4"
    ? lodRows([
      [252, 505, 505, 0], [273, 422, 590, 102], [290, 398, 618, 128], [333, 320, 682, 127], [355, 337, 671, 137],
      [400, 352, 656, 146], [466, 363, 645, 148], [580, 371, 641, 125], [596, 360, 651, 137], [625, 355, 654, 138],
      [643, 356, 653, 139], [660, 354, 658, 137], [697, 342, 670, 141], [744, 331, 678, 149], [837, 312, 691, 166],
      [950, 288, 715, 182], [963, 330, 673, 167], [970, 503, 503, 0],
    ], [
      [252, 505, 505, 0], [273, 422, 590, 102], [290, 398, 618, 128], [333, 320, 682, 127], [400, 352, 656, 146],
      [466, 363, 645, 148], [580, 371, 641, 125], [596, 360, 651, 137], [625, 355, 654, 138], [660, 354, 658, 137],
      [697, 342, 670, 141], [744, 331, 678, 149], [837, 312, 691, 166], [950, 288, 715, 182], [963, 330, 673, 167],
      [970, 503, 503, 0],
    ])
    : kind === "v3" ? torso.filter((_, index) => index !== 16 && index !== 18) : torso;
  body.loft(coatRows, "coat", coat[0], coat[1]);
  const neck = detail();
  body.loft(kind === "v4" ? [
    [223, 503, 503, 0],
    [236, 437, 575, 58],
    [271, 409, 601, 89],
    [295, 397, 620, 139],
    [336, 463, 564, 144],
    [341, 510, 510, 0],
  ] : [
    [223, 503, 503, 0],
    [236, 437, 575, 58],
    [271, 409, 601, 89],
    [295, 397, 620, 139],
    [315, 413, 601, 143],
    [336, 463, 564, 144],
    [341, 510, 510, 0],
  ], "plain", neck[0], neck[1]);
  for (const right of [false, true]) {
    function pair(rows: Section[]) {
      const next = detail();
      body.loft(rows.map(([y, l, r, d, z]) => (right ? [y, 1012 - r, 1012 - l, d, z] : [y, l, r, d, z])), "plain", next[0], next[1]);
    }
    const sleeve: Section[] = [
      [331, 338, 338, 0],
      [350, 317, 372, 50],
      [394, 305, 373, 58],
      [415, 298, 373, 56],
      [452, 280, 369, 54],
      [491, 262, 362, 51],
      [522, 254, 356, 54],
      [548, 253, 345, 46],
      [583, 234, 332, 51],
      [629, 219, 316, 51],
      [652, 209, 303, 54],
      [705, 187, 282, 52],
      [725, 190, 271, 45],
      [749, 198, 260, 34],
      [760, 229, 229, 0],
    ];
    pair(kind === "v4" ? lodRows([
      [331, 338, 338, 0], [350, 317, 372, 50], [394, 305, 373, 58], [522, 254, 356, 54], [548, 253, 345, 46],
      [583, 234, 332, 51], [705, 187, 282, 52], [749, 198, 260, 34], [760, 229, 229, 0],
    ], [
      [331, 338, 338, 0], [350, 317, 372, 50], [394, 305, 373, 58], [522, 254, 356, 54], [548, 253, 345, 46],
      [705, 187, 282, 52], [749, 198, 260, 34], [760, 229, 229, 0],
    ]) : kind === "v3" ? sleeve.filter((_, index) => index !== 3 && index !== 4 && index !== 9) : sleeve);
    const mitten: Section[] = [
      [733, 225, 225, 0],
      [745, 198, 257, 32],
      [781, 187, 263, 37, 6],
      [809, 181, 242, 38, 11],
      [859, 187, 239, 33, 22],
      [891, 197, 237, 26, 27],
      [910, 210, 233, 15, 29],
      [916, 220, 220, 0, 29],
    ];
    pair(kind === "v4" ? lodRows(mitten, [
      [733, 225, 225, 0], [745, 198, 257, 32], [781, 187, 263, 37, 6], [809, 181, 242, 38, 11],
      [859, 187, 239, 33, 22], [910, 210, 233, 15, 29], [916, 220, 220, 0, 29],
    ]) : mitten);
    pair([
      [776, 236, 236, 0],
      [794, 220, 259, 24, 16],
      [827, 245, 267, 15, 31],
      [843, 261, 261, 0, 42],
    ]);
    pair(kind === "v4" ? [
      [885, 407, 407, 0], [928, 348, 470, 79], [1045, 337, 460, 69, 11], [1084, 353, 450, 56, 20],
      [1155, 339, 448, 63, 3], [1180, 344, 436, 52], [1200, 335, 445, 57], [1244, 350, 427, 46], [1250, 388, 388, 0],
    ] : [
      [885, 407, 407, 0],
      [928, 348, 470, 79],
      [978, 348, 474, 73],
      [1045, 337, 460, 69, 11],
      [1084, 353, 450, 56, 20],
      [1123, 341, 451, 62, 13],
      [1155, 339, 448, 63, 3],
      [1180, 344, 436, 52],
      [1200, 335, 445, 57],
      [1244, 350, 427, 46],
      [1250, 388, 388, 0],
    ]);
    const boot: Section[] = [
      [1219, 388, 388, 0],
      [1226, 326, 452, 62],
      [1252, 318, 454, 70],
      [1277, 331, 446, 61],
      [1293, 343, 434, 53],
      [1355, 347, 430, 51],
      [1401, 343, 430, 58, 6],
      [1430, 337, 427, 81, 24],
      [1467, 334, 422, 116, 54],
      [1493, 322, 424, 123, 58],
      [1509, 333, 415, 119, 57],
      [1514, 379, 379, 0, 57],
    ];
    pair(kind === "v4" ? lodRows([
      [1219, 388, 388, 0], [1226, 326, 452, 62], [1252, 318, 454, 70], [1293, 343, 434, 53], [1355, 347, 430, 51],
      [1401, 343, 430, 58, 6], [1467, 334, 422, 116, 54], [1493, 322, 424, 123, 58], [1509, 333, 415, 119, 57],
      [1514, 379, 379, 0, 57],
    ], [
      [1219, 388, 388, 0], [1226, 326, 452, 62], [1252, 318, 454, 70], [1293, 343, 434, 53], [1401, 343, 430, 58, 6],
      [1467, 334, 422, 116, 54], [1493, 322, 424, 123, 58], [1509, 333, 415, 119, 57], [1514, 379, 379, 0, 57],
    ]) : boot);
  }
  const faceRows: Section[] = [
    [64, 505, 505, 0],
    [90, 438, 576, 75],
    [113, 430, 580, 95],
    [132, 426, 581, 101],
    [143, 423, 582, 102],
    [153, 423, 582, 100],
    [162, 422, 582, 100],
    [172, 422, 582, 99],
    [181, 424, 581, 99],
    [189, 428, 578, 98],
    [200, 432, 576, 96],
    [211, 435, 574, 92, 5],
    [225, 438, 570, 87, 8],
    [242, 447, 560, 70, 22],
    [258, 466, 544, 54, 51],
    [269, 505, 505, 0, 88],
  ];
  head.loft(
    lodRows(faceRows, [
      [64, 505, 505, 0], [90, 438, 576, 75], [132, 426, 581, 101], [153, 423, 582, 100], [172, 422, 582, 99],
      [181, 424, 581, 99], [200, 432, 576, 96], [211, 435, 574, 92, 5], [225, 438, 570, 87, 8], [242, 447, 560, 70, 22],
      [258, 466, 544, 54, 51], [269, 505, 505, 0, 88],
    ]),
    "face",
    ...detail(),
  );
  const earLeft = detail();
  head.loft([
    [158, 376, 376, 0],
    [166, 390, 437, 10],
    [181, 405, 444, 14],
    [206, 430, 441, 9],
    [212, 436, 436, 0],
  ], "plain", earLeft[0], earLeft[1]);
  const earRight = detail();
  head.loft([
    [144, 627, 627, 0],
    [155, 575, 613, 9],
    [175, 566, 598, 15],
    [197, 575, 581, 7],
    [201, 578, 578, 0],
  ], "plain", earRight[0], earRight[1]);
  const hat = detail();
  head.loft([
    [15, 465, 465, 0],
    [21, 433, 487, 35],
    [44, 385, 535, 78],
    [66, 375, 570, 98],
    [97, 399, 596, 110],
    [123, 395, 601, 114],
    [143, 402, 590, 109],
    [154, 426, 571, 95],
    [160, 500, 500, 0],
  ], "plain", hat[0], hat[1]);
  const tail = detail();
  head.loft(kind === "v4" ? [
    [48, 397, 397, 0],
    [73, 366, 414, 38],
    [136, 333, 390, 34],
    [162, 334, 366, 26],
    [190, 336, 361, 16],
    [213, 345, 345, 0],
  ] : [
    [48, 397, 397, 0],
    [73, 366, 414, 38],
    [101, 349, 400, 40],
    [136, 333, 390, 34],
    [162, 334, 366, 26],
    [190, 336, 361, 16],
    [213, 345, 345, 0],
  ], "plain", tail[0], tail[1]);
  const pom = detail();
  head.loft([
    [202, 339, 339, 0],
    [212, 311, 366, 27],
    [240, 298, 377, 40],
    [261, 304, 370, 33],
    [275, 320, 356, 18],
    [279, 338, 338, 0],
  ], "plain", pom[0], pom[1]);
  const face = head.mesh(materials, 249);
  face.name = "rowan-head";
  face.userData.anim = true;
  group.add(body.mesh(materials), face);
  return group;
}
