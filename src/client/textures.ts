import { cafe } from "../shared/cafe.ts";
import type { Powder } from "./winter.ts";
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

let gneiss: THREE.Texture | undefined;
export function cliffTexture() {
  if (gneiss) return gneiss;
  const cliff = new THREE.TextureLoader().load("/gneiss.webp");
  cliff.wrapS = cliff.wrapT = THREE.RepeatWrapping;
  cliff.colorSpace = THREE.SRGBColorSpace;
  cliff.anisotropy = 4;
  gneiss = cliff;
  return cliff;
}

export function makeTerrainMaterial(maps: ReturnType<typeof makeSurfaceMaps>, powder:Powder,cafePowder:Powder=powder): THREE.MeshStandardMaterial {
  const cliff = cliffTexture();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: maps.grass,
    bumpMap: maps.grassBump,
    bumpScale: 0.045,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  material.userData.cliff=cliff;
  material.userData.laneEnabled={value:false};
  material.onBeforeCompile = (shader) => {
    shader.uniforms.laneEnabled=material.userData.laneEnabled;
    shader.uniforms.coverDepth=powder.cover;
    shader.uniforms.laneBoots={value:cafePowder.texture};
    shader.uniforms.bootMap={value:powder.texture};
    shader.uniforms.cliffMap = { value: cliff };
    const varyings = "uniform float coverDepth; varying float blanket; varying vec3 terrainNormal; varying vec3 terrainPos; varying vec2 elevation;\n";
    shader.vertexShader = varyings + "attribute vec2 alpine;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `#include <begin_vertex>
       terrainNormal = normal;
       terrainPos = vec3(uv.x*8.,position.y,uv.y*8.);
       elevation = alpine;
       vec2 offsetXZ=terrainPos.xz-vec2(6.,158.);
       blanket=(1.-smoothstep(23.,28.,length(offsetXZ)))*smoothstep(.72,.94,color.b);
       float driftHeight=.042+.017*sin(terrainPos.x*.83+terrainPos.z*.57);
       transformed.y+=coverDepth*blanket*driftHeight;`);
    shader.fragmentShader = varyings + "uniform sampler2D cliffMap;\n" + shader.fragmentShader;
    shader.uniforms.rockMap = { value: maps.rock };
    shader.uniforms.snowMap = { value: maps.snow };
    shader.uniforms.sandMap = { value: maps.sand };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_pars_fragment>",
        `#include <map_pars_fragment>
         uniform bool laneEnabled; uniform sampler2D laneBoots; uniform sampler2D bootMap;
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
         vec3 tn = normalize(terrainNormal);
         float slope = 1.0 - clamp(tn.y, 0.0, 1.0);
         float snowMix = smoothstep(0.72, 0.9, vColor.b) * (1.0 - slope * 0.45);
         float sandMix = smoothstep(0.62, 0.78, vColor.r) * (1.0 - smoothstep(0.5, 0.7, vColor.b)) * (1.0 - slope);
         float rockMix = smoothstep(0.18, 0.55, slope);
         diffuseColor.rgb = mix(diffuseColor.rgb, sandSample.rgb, sandMix * 0.9);
         diffuseColor.rgb = mix(diffuseColor.rgb, rockSample.rgb, rockMix * 0.85);
         diffuseColor.rgb = mix(diffuseColor.rgb, snowSample.rgb, snowMix);
         if(blanket>0.) {
           vec2 trackUv=(terrainPos.xz-vec2(6.,158.))/56.+.5;
           float tread=texture2D(bootMap,trackUv).r;
           float edge=texture2D(bootMap,trackUv+vec2(.00052,.00052)).r-tread;
           vec3 powderColor=mix(diffuseColor.rgb,vec3(.9,.95,1.)*snowSample.rgb,coverDepth*.78);
           powderColor*=vec3(1.)-vec3(.56,.45,.32)*tread+vec3(.29*edge);
           diffuseColor.rgb=mix(diffuseColor.rgb,powderColor,blanket);
         }
         vec2 street=terrainPos.xz-vec2(${cafe.x}.,${cafe.z}.);
         if(laneEnabled && dot(street,street)<1156. && snowMix>.5) {
           float t=street.y+20.;
           float bend=sin(3.14159*clamp((t-7.)/28.,0.,1.));
           float x=abs(street.x+4.5*bend*bend+.035*sin(t*2.1));
           float drive=smoothstep(-6.,1.,t)*(1.-smoothstep(35.,40.,t));
           float track=abs(x-.85);
           float lane=1.-smoothstep(1.7,2.33,x);
           float groove=1.-smoothstep(.045,.19,track);
           float ridge=1.-smoothstep(.01,.08,abs(track-.2));
           float boots=texture2D(laneBoots,street/56.+.5).r*(1.-smoothstep(26.,28.,length(street)));
           diffuseColor.rgb*=1.-boots*.49+drive*(ridge*.17-groove*.31-lane*.13);
           // A blue shadow along the packed edge makes the wheel tracks legible at dusk.
           float bank=drive*(1.-smoothstep(.0,.48,abs(x-2.17)));
           diffuseColor.rgb*=vec3(1.)-vec3(.19,.14,.075)*bank;
           diffuseColor.rgb+=vec3(.12,.11,.10)*drive*(1.-smoothstep(.0,.28,abs(x-2.42)));
         }
         if(elevation.x > -10.) {
           // Project in three planes to keep texture scale on near-vertical faces.
           vec3 w = pow(abs(tn),vec3(4.));
           w /= max(dot(w,vec3(1.)),.001);
           vec3 p = terrainPos / 7.;
           p.y += .19*p.x-.11*p.z;
           vec3 stone = texture2D(cliffMap,p.zy).rgb*w.x
                      + texture2D(cliffMap,p.xz).rgb*w.y
                      + texture2D(cliffMap,p.xy).rgb*w.z;
           float fault = sin(terrainPos.y*1.4+terrainPos.x*.77+stone.r*4.);
           float drift = (stone.g-.22)*14. + fault*.55;
           float cap = smoothstep(-2.,5.,elevation.y+drift)
                     * smoothstep(.29,.68,tn.y+.015*elevation.y+drift*.045);
           vec3 ice = mix(vec3(.48,.66,.86),vec3(1.,.99,.96),clamp(tn.y+drift*.08,0.,1.));
           vec3 crags = stone*vec3(.76,.83,.94)*(.89+.11*fault);
           diffuseColor.rgb = mix(diffuseColor.rgb,mix(crags,ice,cap),smoothstep(-10.,0.,elevation.x+drift+3.*slope));
         }`,
      );
  };
  material.customProgramCacheKey = () => "terrain-pbr-v4";
  return material;
}
