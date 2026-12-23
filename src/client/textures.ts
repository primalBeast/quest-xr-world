import * as THREE from "three";

function canvasTexture(size: number, paint: (ctx: CanvasRenderingContext2D, size: number) => void, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  paint(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

function noise(ctx: CanvasRenderingContext2D, size: number, alpha: number, scale = 1): void {
  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 255 * alpha * scale;
    image.data[i] = Math.max(0, Math.min(255, image.data[i] + n));
    image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + n));
    image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
}

export function makeSurfaceMaps() {
  const grass = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#3f6d32";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.strokeStyle = `rgba(${36 + Math.random() * 50},${88 + Math.random() * 80},${28 + Math.random() * 28},${0.28 + Math.random() * 0.4})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 4, y - 4, x + (Math.random() - 0.5) * 5, y - 7 - Math.random() * 8);
      ctx.stroke();
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = `rgba(${70 + Math.random() * 40},${90 + Math.random() * 30},${40},0.35)`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * size, Math.random() * size, 3, 2, Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
    noise(ctx, size, 0.08);
  });
  const grassBump = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.35})`;
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 3, y - 6);
      ctx.stroke();
    }
  }, false);
  const sand = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#cbb98a";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(${150 + Math.random() * 60},${130 + Math.random() * 40},${90},0.35)`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
    noise(ctx, size, 0.1);
  });
  const rock = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#6d6862";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(${80 + Math.random() * 50},${76 + Math.random() * 40},${70 + Math.random() * 30},0.35)`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * size, Math.random() * size, 8 + Math.random() * 22, 6 + Math.random() * 16, Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
    noise(ctx, size, 0.18);
  });
  const snow = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#eef3f8";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
    }
    noise(ctx, size, 0.06);
  });
  const snowBump = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#909090";
    ctx.fillRect(0, 0, size, size);
    noise(ctx, size, 0.2);
  }, false);
  const bark = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#5a3b24";
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 7) {
      ctx.fillStyle = `rgba(40,24,14,${0.25 + Math.random() * 0.3})`;
      ctx.fillRect(x, 0, 2 + Math.random() * 3, size);
    }
    noise(ctx, size, 0.16);
  });
  const wood = canvasTexture(256, (ctx, size) => {
    for (let y = 0; y < size; y++) {
      const shade = 110 + Math.sin(y * 0.18) * 18 + Math.random() * 10;
      ctx.fillStyle = `rgb(${shade + 30},${shade - 10},${shade - 40})`;
      ctx.fillRect(0, y, size, 1);
    }
    noise(ctx, size, 0.1);
  });
  const roof = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#4a3428";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 10) {
      ctx.fillStyle = y % 20 === 0 ? "#3b291f" : "#553c2d";
      ctx.fillRect(0, y, size, 8);
    }
    noise(ctx, size, 0.12);
  });
  const water = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#1d4f6e";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(180,220,240,${0.08 + Math.random() * 0.12})`;
      ctx.beginPath();
      ctx.arc(Math.random() * size, Math.random() * size, 8 + Math.random() * 28, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  grass.repeat.set(28, 28);
  grassBump.repeat.set(28, 28);
  sand.repeat.set(16, 16);
  rock.repeat.set(10, 10);
  snow.repeat.set(18, 18);
  snowBump.repeat.set(18, 18);
  bark.repeat.set(2, 4);
  wood.repeat.set(2, 2);
  roof.repeat.set(3, 3);
  water.repeat.set(6, 6);
  return { grass, grassBump, sand, rock, snow, snowBump, bark, wood, roof, water };
}

export function makeTerrainMaterial(maps: ReturnType<typeof makeSurfaceMaps>): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: maps.grass,
    bumpMap: maps.grassBump,
    bumpScale: 0.045,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockMap = { value: maps.rock };
    shader.uniforms.snowMap = { value: maps.snow };
    shader.uniforms.sandMap = { value: maps.sand };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_pars_fragment>",
        `#include <map_pars_fragment>
         uniform sampler2D rockMap;
         uniform sampler2D snowMap;
         uniform sampler2D sandMap;`,
      )
      .replace(
        "void main() {",
        "precision highp float;\nvoid main() {",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         vec4 rockSample = texture2D(rockMap, vMapUv * 0.7);
         vec4 snowSample = texture2D(snowMap, vMapUv * 0.85);
         vec4 sandSample = texture2D(sandMap, vMapUv * 1.1);
         float slope = 1.0 - clamp(vNormal.y, 0.0, 1.0);
         float snowMix = smoothstep(0.72, 0.9, vColor.b) * (1.0 - slope * 0.45);
         float sandMix = smoothstep(0.62, 0.78, vColor.r) * (1.0 - smoothstep(0.5, 0.7, vColor.b)) * (1.0 - slope);
         float rockMix = smoothstep(0.18, 0.55, slope);
         diffuseColor.rgb = mix(diffuseColor.rgb, sandSample.rgb, sandMix * 0.9);
         diffuseColor.rgb = mix(diffuseColor.rgb, rockSample.rgb, rockMix * 0.85);
         diffuseColor.rgb = mix(diffuseColor.rgb, snowSample.rgb, snowMix);`,
      );
  };
  material.customProgramCacheKey = () => "terrain-pbr-v2";
  return material;
}
