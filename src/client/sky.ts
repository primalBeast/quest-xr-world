import { Lightning } from "./lightning.ts";
import * as THREE from "three";
import {
  type atmosphereSnapshot,
  blendedCover,
  skyFrame,
  type AtmosphereState,
  type WeatherState,
} from "../shared/atmosphere.ts";
import { createDome } from "./skyDome.ts";
import { bodyDirection } from "../shared/ephemeris.ts";

const middaySun = new THREE.Color(0xfff2dc);
type Lighting = Pick<ReturnType<typeof atmosphereSnapshot>,
  "sunAltitude" | "sunAzimuth" | "moonAltitude" | "moonAzimuth" | "sunlight" | "moonlight">;

export function applyCelestialLights(key: THREE.DirectionalLight, fill: THREE.DirectionalLight, sky: Lighting, lightning = 0) {
  // Swap roles without moving the shadow map between Three.js lights.
  const solar = sky.sunlight >= sky.moonlight ? key : fill;
  const lunar = solar === key ? fill : key;
  solar.intensity = sky.sunlight;
  lunar.intensity = sky.moonlight;
  solar.color.set(0xff924c).lerp(middaySun, THREE.MathUtils.smoothstep(sky.sunAltitude, 1, 22));
  lunar.color.set(0xb8cef7);
  key.intensity += lightning * 1.4;
  key.castShadow = key.intensity > 0;
  fill.castShadow = false;
  aimLight(solar, sky.sunAltitude, sky.sunAzimuth);
  aimLight(lunar, sky.moonAltitude, sky.moonAzimuth);
}

function aimLight(light: THREE.DirectionalLight, altitude: number, azimuth: number) {
  // Limit grazing shadows to roughly 9.5 times the caster height.
  const toward = bodyDirection(light.castShadow ? Math.max(6, altitude) : altitude, azimuth);
  light.position.copy(light.target.position).addScaledVector(toward, 140);
}

export interface SkyRig {
  dome: ReturnType<typeof createDome>["dome"];
  group: THREE.Group;
  update: (state: AtmosphereState, dt: number, time: number, playerX: number, playerY: number, playerZ: number, localSnow?:boolean) => {
    lightning: number;
    wind: number;
    cover: number;
  };
}

export function createSkyRig(scene: THREE.Scene): SkyRig {
  const group = new THREE.Group();
  const {dome,uniforms,aim,interpolate,starMaterial,meteor}=createDome();
  scene.add(dome);
  const loader=new THREE.TextureLoader();
  uniforms.lunar.value=loader.load("/moon-lro.jpg",()=>{ uniforms.moonLoaded.value=1; });
  uniforms.lunar.value.colorSpace=THREE.SRGBColorSpace;

  // Lightning samples a tiny CPU copy of the height field. Never read the
  // framebuffer, and refresh candidate directions only when storms are active.
  let heights:Uint8ClampedArray|undefined;
  const field=loader.load("/cloud-field.jpg",texture=>{
    uniforms.loaded.value=1;
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=64;
    const ctx=canvas.getContext("2d");
    if(ctx){
      ctx.drawImage(texture.image as HTMLImageElement,0,0,64,64);
      heights=ctx.getImageData(0,0,64,64).data;
    }
  });
  field.wrapS=field.wrapT=THREE.RepeatWrapping;
  field.flipY=false;
  uniforms.field.value=field;
  const candidates=Array.from({length:32},(_,i)=>{
    const angle=i*2.39996,r=120+((i*37)%125);
    const x=r*Math.cos(angle),z=r*Math.sin(angle),y=98;
    const scale=.245/(y+.16*Math.hypot(r,y));
    return {x,y,z,u:x*scale,v:z*scale};
  });
  const banks=candidates.slice();
  let checkBanks=0;

  // Give the dust band a dense population of much fainter stars in the
  // existing Points draw. Its plane normal matches skyColor's latitude.
  const fieldStars=800,starCount=fieldStars+1600;
  const pole=new THREE.Vector3(.64,.6,.48);
  const along=new THREE.Vector3(-.6,0,.8);
  const across=new THREE.Vector3().crossVectors(along,pole);
  const direction=new THREE.Vector3();
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    if(i>=fieldStars){
      const a=Math.random()*Math.PI;
      const latitude=(Math.random()+Math.random()+Math.random()-1.5)*.21;
      direction.copy(along).multiplyScalar(Math.cos(a)).addScaledVector(across,Math.sin(a))
        .addScaledVector(pole,latitude).normalize().toArray(starPos,i*3);
      const light=.012+.125*Math.random()**3;
      starCol[i*3]=light*.86;
      starCol[i*3+1]=light*.92;
      starCol[i*3+2]=light;
      continue;
    }
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.48;
    const radius = 1;
    starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * radius;
    starPos[i * 3 + 1] = Math.cos(phi) * radius;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * radius;
    const warm = Math.random();
    starCol[i * 3] = 0.18 + warm * 0.82;
    starCol[i * 3 + 1] = 0.8 + Math.random() * 0.15;
    starCol[i * 3 + 2] = 0.9 + Math.random() * 0.1;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const stars=new THREE.Points(starGeo,starMaterial);
  stars.frustumCulled=false;
  stars.renderOrder=-100;
  group.add(stars);

  const rainCount = 700;
  const rainPos = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 6] = (Math.random() - 0.5) * 40;
    rainPos[i * 6 + 1] = Math.random() * 24;
    rainPos[i * 6 + 2] = (Math.random() - 0.5) * 40;
    rainPos[i * 6 + 3] = rainPos[i * 6] + 0.04;
    rainPos[i * 6 + 4] = rainPos[i * 6 + 1] - 0.38;
    rainPos[i * 6 + 5] = rainPos[i * 6 + 2];
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: "#c5d7e6", transparent: true, opacity: 0, depthWrite: false }));
  group.add(rain);

  const snowCount = 500;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 46;
    snowPos[i * 3 + 1] = Math.random() * 22;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 46;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: "#ffffff", size: 0.16, transparent: true, opacity: 0, depthWrite: false }));
  group.add(snow);
  scene.add(group);

  const lightning=new Lightning();
  let cachedHour = Number.NaN;
  let sunAltitude=0;

  return {
    group,dome,
    update(state, dt, time, playerX, playerY, playerZ, localSnow=false) {
      group.position.set(playerX, playerY, playerZ);
      const cover = blendedCover(state);
      const tick=state.timeOfDay*120;
      const sample=Math.floor(tick);
      if(sample!==cachedHour){
        if(sample!==cachedHour+1)aim(skyFrame(sample/120),true);
        const frame=skyFrame(Math.min((sample+1)/120,23.99999));
        aim(frame);
        sunAltitude=frame.sun.altitude;
        cachedHour=sample;
      }
      interpolate(tick-sample);
      meteor(dt);
      starMaterial.uniforms.brightness.value=(1-THREE.MathUtils.smoothstep(sunAltitude,-9,1))*.72;
      stars.visible=dome.visible && starMaterial.uniforms.brightness.value>0;
      const weather = state.blend < 0.5 ? state.weather : state.targetWeather;
      const wind = weather === "rainstorm" ? 1.8 : weather === "light_rain" || weather === "snow_flurry" ? 1.35 : 1;
      uniforms.cover.value=cover;
      const drift=uniforms.drift.value;
      drift.x=(drift.x+dt*wind*.0027)%20;
      drift.y=(drift.y+dt*wind*.00094)%20;

      const raining = !localSnow && (weather === "light_rain" || weather === "rainstorm");
      const snowing = !localSnow && weather === "snow_flurry";
      rain.visible = raining;
      snow.visible = snowing;
      (rain.material as THREE.LineBasicMaterial).opacity = raining ? (weather === "rainstorm" ? 0.38 : 0.22) * Math.max(state.blend, 0.35) : 0;
      (snow.material as THREE.PointsMaterial).opacity = snowing ? 0.8 : 0;
      if (raining) {
        const rainAttr = rain.geometry.attributes.position;
        for (let i = 0; i < rainCount; i++) {
          let y = rainAttr.getY(i * 2) - dt * (weather === "rainstorm" ? 28 : 18);
          if (y < 0) y = 22;
          const x = rainAttr.getX(i * 2) + dt * 3;
          rainAttr.setXYZ(i * 2, x, y, rainAttr.getZ(i * 2));
          rainAttr.setXYZ(i * 2 + 1, x + 0.05, y - 0.38, rainAttr.getZ(i * 2));
        }
        rainAttr.needsUpdate = true;
      }
      if (snowing) {
        const snowAttr = snow.geometry.attributes.position;
        for (let i = 0; i < snowCount; i++) {
          let y = snowAttr.getY(i) - dt * 2.2;
          if (y < 0) y = 20;
          snowAttr.setY(i, y);
          snowAttr.setX(i, snowAttr.getX(i) + Math.sin(time + i) * dt * 0.6);
        }
        snowAttr.needsUpdate = true;
      }

      if(raining && heights && time>=checkBanks) {
        checkBanks=time+1;
        banks.length=0;
        for(const bank of candidates){
          const x=Math.floor(64*(bank.u-drift.x))&63;
          const y=Math.floor(64*(bank.v-drift.y))&63;
          if(heights[(y*64+x)*4]>128)banks.push(bank);
        }
      }
      const sources=banks.length?banks:candidates;
      const flash=lightning.update(raining ? weather : "clear",dt,sources,sources.length);
      uniforms.flash.value=flash;
      return { lightning: flash, wind, cover };
    },
  };
}

export function skyPalette(sunAltitude: number, weather: WeatherState, cover: number) {
  const night = sunAltitude < -6;
  const twilight = sunAltitude < 8;
  const sunset = sunAltitude > -4 && sunAltitude < 8;
  let top = night ? "#02040a" : twilight ? "#3d5d86" : "#6ea8d8";
  let bottom = night ? "#070b14" : sunset ? "#e7b089" : twilight ? "#c5d4e4" : "#d7e6f2";
  let horizon = night ? "#0b1220" : sunset ? "#f0a06a" : "#e7f1f8";
  let horizonStrength = sunset ? 0.72 : night ? 0.18 : 0.28;
  if (cover > 0.6) {
    top = night ? "#070b12" : "#6d7c8a";
    bottom = night ? "#10161e" : "#b7c2ca";
    horizon = night ? "#121820" : "#c5ced6";
    horizonStrength = 0.22;
  }
  if (weather === "misty_fog") {
    top = night ? "#0a101b" : "#9aafc0";
    bottom = night ? "#1a2029" : "#d5dee4";
    horizon = night ? "#222933" : "#e4ecef";
    horizonStrength = 0.35;
  }
  return {
    top,
    bottom,
    horizon,
    horizonStrength,
    night,
    dawn: sunAltitude > -2 && sunAltitude < 8,
    dusk: sunAltitude > -2 && sunAltitude < 8,
  };
}
