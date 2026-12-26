import { describe, expect, it } from "vitest";
import { skyPalette } from "../src/client/sky.ts";

describe("sky palette", () => {
  it("keeps a blue daytime zenith and a pale horizon", () => {
    const day = skyPalette(42, "clear", 0.12);
    expect(day.top).toBe("#6ea8d8");
    expect(day.bottom).toBe("#d7e6f2");
    expect(day.horizonStrength).toBeLessThan(0.4);
    expect(day.night).toBe(false);
  });

  it("limits sunset orange to the horizon instead of painting the whole dome", () => {
    const sunset = skyPalette(3, "partly_cloudy", 0.3);
    expect(sunset.top).not.toBe(sunset.horizon);
    expect(sunset.horizon).toBe("#f0a06a");
    expect(sunset.bottom).not.toBe("#c45a32");
    expect(sunset.horizonStrength).toBeGreaterThan(0.5);
  });

  it("keeps night skies dark", () => {
    const night = skyPalette(-20, "clear", 0.1);
    expect(night.night).toBe(true);
    expect(night.top).toBe("#02040a");
    expect(night.horizonStrength).toBeLessThan(0.3);
  });
});

import { Lightning } from "../src/client/lightning.ts";
it("strikes from active clouds, fades, and cancels immediately when rain ends",()=>{
  const sky=new Lightning(()=>.5);
  const clouds=[{x:130,y:96,z:-60}];
  for (const weather of ["rainstorm","light_rain"] as const) {
    expect(sky.update(weather,.01,clouds,1)).toBe(0);
    expect(sky.update(weather,17,clouds,1)).toBeGreaterThan(0);
    expect(sky.bolt.visible).toBe(true);
    expect(sky.bolt.position.toArray()).toEqual([130,96,-60]);
    const geometry=sky.bolt.geometry;
    expect(geometry.drawRange.count).toBeGreaterThan(48*12);
    expect(geometry.drawRange.count).toBeLessThanOrEqual(geometry.attributes.position.count);
    expect(sky.update(weather,.5,clouds,1)).toBe(0);
    expect(sky.update(weather,20,clouds,1)>0).toBe(weather==="rainstorm");
    expect(sky.update("clear",.01,clouds,1)).toBe(0);
    expect(sky.bolt.visible).toBe(false);
    expect(sky.update("snow_flurry",120,clouds,1)).toBe(0);
  }
});

import * as T from "three";
import { vi } from "vitest";
import { createDome } from "../src/client/skyDome.ts";
import { createSkyRig } from "../src/client/sky.ts";
import { createAtmosphere } from "../src/shared/atmosphere.ts";
import type { CelestialFrame } from "../src/shared/ephemeris.ts";

function frame(azimuth:number,illumination:number):CelestialFrame {
  return {
    sun:{altitude:10,azimuth},
    moon:{altitude:23,azimuth:90,illumination,phase:.25,waxing:true}
  };
}

it("lights the Earth-facing lunar disc from the projected Sun at every phase",()=>{
  const {aim,interpolate,uniforms:u}=createDome();
  for(const f of [0,.1,.5,.8,1]){
    aim(frame(180,f),true);
    interpolate(0);
    expect(u.moonLight.value.length()).toBeCloseTo(1,6);
    expect((1+u.moonLight.value.z)/2).toBeCloseTo(f,6);
    expect(u.moonRight.value.dot(u.moonDir.value)).toBeCloseTo(0,6);
    expect(u.moonUp.value.dot(u.moonDir.value)).toBeCloseTo(0,6);
    if(f>0 && f<1){
      const direction=u.moonRight.value.clone().multiplyScalar(u.moonLight.value.x)
        .addScaledVector(u.moonUp.value,u.moonLight.value.y);
      expect(direction.dot(u.sunDir.value)).toBeGreaterThan(0);
    }
  }
});

it("interpolates the short arc across north and snaps cleanly when the hour changes",()=>{
  const {aim,interpolate,uniforms:u}=createDome();
  aim(frame(359,.4),true);
  aim(frame(1,.6));
  interpolate(.5);
  expect(u.sunDir.value.z).toBeLessThan(-.98);
  expect(u.sunDir.value.x).toBeCloseTo(0);
  expect(u.phase.value).toBeCloseTo(.5);
  aim(frame(180,1),true);
  interpolate(.1);
  expect(u.sunDir.value.z).toBeGreaterThan(.98);
});

it("keeps one static sky mesh and shared uniforms while wind and cover change",()=>{
  const loader=vi.spyOn(T.TextureLoader.prototype,"load").mockImplementation(()=>new T.Texture());
  try {
    const scene=new T.Scene();
    const {dome,group,update}=createSkyRig(scene);
    const sky=createAtmosphere(()=>.1);
    sky.weather="clear";sky.targetWeather="rainstorm";sky.blend=0;
    const u=dome.material.uniforms,field=u.field.value;
    const before=update(sky,.016,1,0,0,0);
    const offset=u.drift.value.x;
    sky.blend=1;
    const after=update(sky,.016,2,300,10,50);
    expect(after.cover).toBeGreaterThan(before.cover);
    expect(u.drift.value.x).toBeGreaterThan(offset);
    expect(u.field.value).toBe(field);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(scene.children.filter(o=>o instanceof T.Mesh)).toEqual([dome]);
    expect(dome.geometry.index!.count/3).toBeLessThan(600);
    expect(group.children.some(o=>o instanceof T.InstancedMesh)).toBe(false);
    expect(dome.material.depthWrite).toBe(false);
    expect(dome.material.transparent).toBe(false);
  } finally {loader.mockRestore();}
});
