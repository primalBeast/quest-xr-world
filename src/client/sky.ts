import { Lightning } from "./lightning.ts";
import * as THREE from "three";
import {
  blendedCover,
  skyFrame,
  type AtmosphereState,
  type WeatherState,
} from "../shared/atmosphere.ts";
import { bodyDirection } from "../shared/ephemeris.ts";
import { quantizeHour } from "../shared/xrPerf.ts";

export interface SkyRig {
  group: THREE.Group;
  update: (state: AtmosphereState, dt: number, time: number, playerX: number, playerY: number, playerZ: number, localSnow?:boolean) => {
    lightning: number;
    wind: number;
    cover: number;
  };
}

function moonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#c8c2b4";
  ctx.fillRect(0, 0, 512, 256);
  const maria = [[90, 120, 70, 48], [180, 140, 90, 40], [250, 100, 50, 28], [320, 150, 80, 36], [140, 80, 36, 22]];
  for (const [x, y, rx, ry] of maria) {
    ctx.fillStyle = "rgba(72, 74, 78, 0.72)";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 90; i++) {
    const x = (i * 47) % 512;
    const y = (i * 29) % 256;
    const r = 3 + (i % 7);
    ctx.strokeStyle = "rgba(90, 86, 78, 0.65)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(230, 226, 214, 0.35)";
    ctx.beginPath();
    ctx.arc(x - 1, y - 1, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function celestialSphere(radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

export function createSkyRig(scene: THREE.Scene): SkyRig {
  const group = new THREE.Group();
  const sunMat = new THREE.ShaderMaterial({
    depthWrite: false,
    fog: false,
    uniforms: { uHorizon: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vN; uniform float uHorizon; void main(){ float limb = pow(clamp(abs(vN.z), 0.0, 1.0), 0.45); vec3 core = mix(vec3(1.0, 0.72, 0.28), vec3(1.0, 0.96, 0.82), limb); vec3 low = vec3(1.0, 0.32, 0.08); gl_FragColor = vec4(mix(low, core, uHorizon), 1.0); }`,
  });
  const coronaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color("#ffd2a2") }, uCover: { value: 0 } },
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vN; uniform vec3 uColor; uniform float uCover; void main(){ float halo = pow(1.0 - clamp(abs(vN.z), 0.0, 1.0), 1.6); gl_FragColor = vec4(uColor, halo * (0.55 - uCover * 0.4)); }`,
  });
  const moonMat = new THREE.ShaderMaterial({
    depthWrite: false,
    fog: false,
    uniforms: { uMap: { value: moonTexture() }, uSun: { value: new THREE.Vector3(1, 0, 0) } },
    vertexShader: `varying vec3 vWorld; varying vec2 vUv; void main(){ vUv = uv; vec4 world = modelMatrix * vec4(position,1.0); vWorld = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * world; }`,
    fragmentShader: `varying vec3 vWorld; varying vec2 vUv; uniform sampler2D uMap; uniform vec3 uSun; void main(){ vec3 albedo = texture2D(uMap, vUv).rgb; float lit = smoothstep(-0.05, 0.18, dot(normalize(vWorld), normalize(uSun))); gl_FragColor = vec4(albedo * (0.05 + lit * 0.95), 1.0); }`,
  });
  const sun = celestialSphere(6.5, sunMat);
  const corona = celestialSphere(22, coronaMat);
  const moon = celestialSphere(8.2, moonMat);
  const halo = celestialSphere(12, new THREE.MeshBasicMaterial({ color: "#b9c7d6", transparent: true, opacity: 0.16, depthWrite: false, fog: false }));
  group.add(corona, sun, halo, moon);

  const starCount = 800;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.48;
    const radius = 520;
    starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * radius;
    starPos[i * 3 + 1] = Math.cos(phi) * radius;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * radius;
    const warm = Math.random();
    starCol[i * 3] = 0.75 + warm * 0.25;
    starCol[i * 3 + 1] = 0.8 + Math.random() * 0.15;
    starCol[i * 3 + 2] = 0.9 + Math.random() * 0.1;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 2.8, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, sizeAttenuation: false }));
  group.add(stars);

  const cloudCount = 22;
  const puffsPerCloud = 6;
  const cloudMat = new THREE.MeshBasicMaterial({
    color: "#f4f7fb",
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    fog: false,
  });
  const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), cloudMat, cloudCount * puffsPerCloud);
  clouds.frustumCulled = false;
  clouds.castShadow = false;
  clouds.receiveShadow = false;
  clouds.renderOrder = 2;
  clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const cloudState = Array.from({ length: cloudCount }, (_, i) => {
    const angle = (i / cloudCount) * Math.PI * 2;
    const radius = 168 + (i % 5) * 16;
    return {
      x: Math.cos(angle) * radius,
      y: 92 + (i % 4) * 8,
      z: Math.sin(angle) * radius,
      puffs: 4 + (i % 3),
    };
  });
  const puffDummy = new THREE.Object3D();
  const writeClouds = (active: number) => {
    let index = 0;
    for (let i = 0; i < cloudCount; i++) {
      const cloud = cloudState[i];
      for (let p = 0; p < puffsPerCloud; p++) {
        if (i < active && p < cloud.puffs) {
          const radius = 7.5 + (p % 3) * 1.8;
          puffDummy.position.set(cloud.x + (p - 2) * 5.5, cloud.y + (p % 2) * 1.4, cloud.z + (p % 3) * 2.2);
          puffDummy.scale.set(radius * 1.45, radius * 0.62, radius * 1.15);
        } else {
          puffDummy.position.set(0, -999, 0);
          puffDummy.scale.setScalar(0.001);
        }
        puffDummy.updateMatrix();
        clouds.setMatrixAt(index, puffDummy.matrix);
        index += 1;
      }
    }
    clouds.instanceMatrix.needsUpdate = true;
  };
  writeClouds(cloudCount);
  group.add(clouds);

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
  const flashColor=new THREE.Color("#d5e6ff");
  group.add(lightning.bolt);
  const sunPos = new THREE.Vector3();
  const moonPos = new THREE.Vector3();
  const moonSun = new THREE.Vector3();
  let cachedHour = Number.NaN;
  let cachedFrame = skyFrame(0);

  return {
    group,
    update(state, dt, time, playerX, playerY, playerZ, localSnow=false) {
      group.position.set(playerX, playerY, playerZ);
      const cover = blendedCover(state);
      const hour = quantizeHour(state.timeOfDay);
      if (hour !== cachedHour) {
        cachedHour = hour;
        cachedFrame = skyFrame(hour);
      }
      const frame = cachedFrame;
      const place = (altitude: number, azimuth: number, distance: number, target: THREE.Vector3) => {
        const dir = bodyDirection(altitude, azimuth);
        target.set(dir.x, dir.y, dir.z).multiplyScalar(distance);
      };
      place(frame.sun.altitude, frame.sun.azimuth, 260, sunPos);
      sun.position.copy(sunPos);
      corona.position.copy(sunPos);
      sun.visible = frame.sun.altitude > -3;
      corona.visible = sun.visible;
      const horizon = Math.max(0, Math.min(1, (frame.sun.altitude + 2) / 12));
      sunMat.uniforms.uHorizon.value = horizon;
      coronaMat.uniforms.uColor.value.set(horizon < 0.45 ? "#ff7a32" : "#ffe0a4");
      coronaMat.uniforms.uCover.value = cover;
      place(frame.moon.altitude, frame.moon.azimuth, 240, moonPos);
      moon.position.copy(moonPos);
      halo.position.copy(moonPos);
      moon.visible = frame.moon.altitude > -2;
      halo.visible = moon.visible;
      moonMat.uniforms.uSun.value.copy(moonSun.copy(sunPos).sub(moonPos).normalize());
      const nightStars = 1 - Math.max(0, Math.min(1, (frame.sun.altitude + 6) / 10));
      const starsOn = nightStars * (1 - cover * 0.82);
      (stars.material as THREE.PointsMaterial).opacity = starsOn * (0.75 + Math.sin(time * 2.2) * 0.08);

      const weather = state.blend < 0.5 ? state.weather : state.targetWeather;
      const active = Math.round(6 + cover * 16);
      for (const cloud of cloudState) {
        cloud.x += dt * (4 + cover * 8);
        if (cloud.x > 320) cloud.x = -320;
      }
      writeClouds(active);
      const dusk = frame.sun.altitude < 12 && frame.sun.altitude > -4;
      const night = frame.sun.altitude < -4;
      const storm = weather === "overcast" || weather === "rainstorm" || weather === "light_rain";
      cloudMat.opacity = 0.34 + cover * 0.28;
      if (storm) cloudMat.color.set("#9aa3ad");
      else if (night) cloudMat.color.set("#8ea0b3");
      else if (dusk) cloudMat.color.set("#f3d2c0");
      else cloudMat.color.set("#f7fbff");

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

      const flash=lightning.update(raining ? weather : "clear",dt,cloudState,active);
      if (flash>0) cloudMat.color.lerp(flashColor,flash);
      const wind = weather === "rainstorm" ? 1.8 : weather === "light_rain" || weather === "snow_flurry" ? 1.35 : 1;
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
    top = "#9aafc0";
    bottom = "#d5dee4";
    horizon = "#e4ecef";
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
