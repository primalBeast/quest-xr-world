import * as THREE from "three";
import {
  blendedCover,
  moonElevation,
  starVisibility,
  sunElevation,
  type AtmosphereState,
  type WeatherState,
} from "../shared/atmosphere.ts";

export interface SkyRig {
  group: THREE.Group;
  update: (state: AtmosphereState, dt: number, time: number, playerX: number, playerY: number, playerZ: number) => {
    lightning: number;
    wind: number;
    cover: number;
  };
}

function disc(color: string, radius: number): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 16, 12),
    new THREE.MeshBasicMaterial({ color, fog: false, depthWrite: false }),
  );
}

export function createSkyRig(scene: THREE.Scene): SkyRig {
  const group = new THREE.Group();
  const sun = disc("#ffe6a8", 26);
  const corona = disc("#ffd27a", 40);
  (corona.material as THREE.MeshBasicMaterial).transparent = true;
  (corona.material as THREE.MeshBasicMaterial).opacity = 0.28;
  const moon = disc("#e7f0fa", 18);
  sun.renderOrder = 2;
  corona.renderOrder = 2;
  moon.renderOrder = 2;
  group.add(sun, corona, moon);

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

  const clouds: THREE.Group[] = [];
  for (let i = 0; i < 22; i++) {
    const cloud = new THREE.Group();
    const puffs = 4 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(14 + (p % 3) * 5, 8, 6),
        new THREE.MeshBasicMaterial({ color: "#f4f7fb", transparent: true, opacity: 0.82, depthWrite: false, fog: false }),
      );
      puff.position.set((p - 2) * 8, (p % 2) * 2, (p % 3) * 3);
      puff.scale.set(1.6, 0.7, 1.1);
      puff.renderOrder = 2;
      puff.frustumCulled = false;
      cloud.add(puff);
    }
    const angle = (i / 22) * Math.PI * 2;
    cloud.position.set(Math.cos(angle) * (70 + (i % 4) * 18), 36 + (i % 4) * 6, Math.sin(angle) * (70 + (i % 3) * 16));
    clouds.push(cloud);
    group.add(cloud);
  }

  const rainCount = 700;
  const rainPos = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 6] = (Math.random() - 0.5) * 40;
    rainPos[i * 6 + 1] = Math.random() * 24;
    rainPos[i * 6 + 2] = (Math.random() - 0.5) * 40;
    rainPos[i * 6 + 3] = rainPos[i * 6] + 0.15;
    rainPos[i * 6 + 4] = rainPos[i * 6 + 1] - 0.7;
    rainPos[i * 6 + 5] = rainPos[i * 6 + 2];
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: "#c5d7e6", transparent: true, opacity: 0 }));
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

  let nextFlash = 16;
  let flash = 0;

  return {
    group,
    update(state, dt, time, playerX, playerY, playerZ) {
      group.position.set(playerX, playerY, playerZ);
      const cover = blendedCover(state);
      const sunEl = THREE.MathUtils.degToRad(sunElevation(state.timeOfDay));
      const sunAz = ((state.timeOfDay - 6) / 12) * Math.PI;
      sun.position.set(Math.cos(sunAz) * 160, Math.max(28, Math.sin(sunEl) * 200), 150);
      corona.position.copy(sun.position);
      sun.visible = sunElevation(state.timeOfDay) > -2;
      corona.visible = sun.visible;
      const moonEl = THREE.MathUtils.degToRad(moonElevation(state.timeOfDay));
      const moonAz = ((state.timeOfDay - 18) / 12) * Math.PI;
      moon.position.set(Math.cos(moonAz) * 180, Math.max(40, Math.sin(moonEl) * 220), 160 + Math.sin(moonAz) * 40);
      moon.visible = moonElevation(state.timeOfDay) > -2;
      const starsOn = starVisibility(state.timeOfDay, cover);
      (stars.material as THREE.PointsMaterial).opacity = starsOn * (0.75 + Math.sin(time * 2.2) * 0.08);

      const weather = state.blend < 0.5 ? state.weather : state.targetWeather;
      const active = Math.round(6 + cover * 16);
      clouds.forEach((cloud, index) => {
        cloud.visible = index < active;
        cloud.position.x += dt * (4 + cover * 8);
        if (cloud.position.x > 320) cloud.position.x = -320;
        const hour = state.timeOfDay;
        const dusk = hour < 7.5 || hour > 16.5;
        const night = hour < 6 || hour > 19;
        const storm = weather === "overcast" || weather === "rainstorm" || weather === "light_rain";
        cloud.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const mat = child.material as THREE.MeshBasicMaterial;
          mat.opacity = 0.5 + cover * 0.4;
          if (storm) mat.color.set("#8d97a3");
          else if (night) mat.color.set("#9aadc0");
          else if (dusk) mat.color.set("#f0b39a");
          else mat.color.set("#f7fbff");
        });
      });

      const raining = weather === "light_rain" || weather === "rainstorm";
      const snowing = weather === "snow_flurry";
      (rain.material as THREE.LineBasicMaterial).opacity = raining ? (weather === "rainstorm" ? 0.7 : 0.4) * Math.max(state.blend, 0.35) : 0;
      (snow.material as THREE.PointsMaterial).opacity = snowing ? 0.8 : 0;
      const rainAttr = rain.geometry.attributes.position;
      for (let i = 0; i < rainCount; i++) {
        let y = rainAttr.getY(i * 2) - dt * (weather === "rainstorm" ? 28 : 18);
        if (y < 0) y = 22;
        const x = rainAttr.getX(i * 2) + dt * 3;
        rainAttr.setXYZ(i * 2, x, y, rainAttr.getZ(i * 2));
        rainAttr.setXYZ(i * 2 + 1, x + 0.2, y - 0.8, rainAttr.getZ(i * 2));
      }
      rainAttr.needsUpdate = true;
      const snowAttr = snow.geometry.attributes.position;
      for (let i = 0; i < snowCount; i++) {
        let y = snowAttr.getY(i) - dt * 2.2;
        if (y < 0) y = 20;
        snowAttr.setY(i, y);
        snowAttr.setX(i, snowAttr.getX(i) + Math.sin(time + i) * dt * 0.6);
      }
      snowAttr.needsUpdate = true;

      nextFlash -= dt;
      if (weather === "rainstorm" && nextFlash <= 0) {
        flash = 1;
        nextFlash = 12 + Math.random() * 13;
      }
      flash = Math.max(0, flash - dt * 3.2);
      const wind = weather === "rainstorm" ? 1.8 : weather === "light_rain" || weather === "snow_flurry" ? 1.35 : 1;
      return { lightning: flash, wind, cover };
    },
  };
}

export function skyPalette(timeOfDay: number, weather: WeatherState, cover: number) {
  const hour = timeOfDay;
  const night = hour < 5.5 || hour > 19.5;
  const dawn = hour >= 5.5 && hour < 8;
  const dusk = hour >= 17 && hour <= 19.5;
  let top = night ? "#07101f" : dawn || dusk ? "#6d88b5" : "#6ea8d8";
  let bottom = night ? "#152033" : dawn ? "#f0b48a" : dusk ? "#e89a78" : "#d7e6f2";
  if (cover > 0.6) {
    top = night ? "#101826" : "#8ea0b0";
    bottom = night ? "#1a2430" : "#c5d0d8";
  }
  if (weather === "misty_fog") {
    top = "#9aafc0";
    bottom = "#d5dee4";
  }
  return { top, bottom, night, dawn, dusk };
}
