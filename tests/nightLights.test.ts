import * as T from "three";
import { bridge, osgiliathSites, osgiliathTemplate } from "../src/shared/osgiliath.ts";
import { expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { REAL_LIGHT_BUDGET, activeRealLights, stepNightLight } from "../src/shared/nightLights.ts";
import { ShireLighting, nightGlow } from "../src/client/shireLighting.ts";
function lightsOn(id: string) {
  const root = catalogModel(id);
  if (!root) return 0;
  root.userData.objectId = id;
  modelTicks.get(root)?.(0, 0, 0, 0);
  let count = 0;
  root.traverse((node) => {
    const lights = node.userData.nightLights as unknown[] | undefined;
    if (lights?.length) count += lights.length;
    const panes = node.userData.shirePanes as { userData?: { sources?: unknown[] } }[] | undefined;
    if (panes?.length) for (const pane of panes) count += pane.userData?.sources?.length ?? 0;
  });
  const panes = root.userData.shirePanes as { userData?: { sources?: unknown[] } }[] | undefined;
  if (panes?.length) for (const pane of panes) count += pane.userData?.sources?.length ?? 0;
  return count;
}

it("registers night light sources for each authored place", () => {
  const places = [
    "bree-town", "bree-pony", "weathertop-ruins", "rivendell-house", "minas-tirith-lower",
    "helms-hornburg", "isengard-forges", "erebor-gate", "erebor-dale", "erebor-laketown",
    "barad-dur-base", "barad-dur-tower", "black-gate-doors", "cirith-tower", "cirith-tunnel",
    "fangorn-wood", "shire-bag",
  ];
  for (const id of places) expect(lightsOn(id), id).toBeGreaterThan(0);
});

it("keeps the real-light pool inside the Quest budget and fades swaps", () => {
  const lighting = new ShireLighting();
  expect(lighting.lights).toHaveLength(REAL_LIGHT_BUDGET);
  expect(activeRealLights(lighting.lights.map((light) => light.intensity))).toBe(0);
  let intensity = 0;
  for (let i = 0; i < 8; i++) {
    const next = stepNightLight(intensity, 32, 1 / 60);
    expect(Math.abs(next - intensity)).toBeLessThanOrEqual(96 / 60 + 1e-6);
    intensity = next;
  }
  expect(intensity).toBeGreaterThan(0);
  expect(intensity).toBeLessThan(32);
});

it("lights Osgiliath once per assembly through fades and drops demolished spans", () => {
  const lighting = new ShireLighting();
  const roots = osgiliathSites.map(site => {
    const root = catalogModel(osgiliathTemplate)!;
    root.userData.objectId = site.id;
    root.position.copy(site);
    const tick = modelTicks.get(root)!;
    tick(0, 0, site.x, site.z);
    expect(root.userData.nightLights.length).toBeGreaterThan(0);
    tick(0, 1, site.x + 170, site.z);
    expect(root.children).toHaveLength(2);
    return root;
  });
  const span = roots.find(root => root.userData.objectId === bridge)!;
  const eye = new T.Vector3(2441,16,3640);
  const forward = new T.Vector3(1,0,0);
  let time = 0;
  const update = (objects:T.Object3D[], altitude:number) => {
    lighting.update(objects,eye,forward,time+=.05,nightGlow(altitude),{x:0,z:0},()=>6);
    return lighting.lights.filter(light=>light.intensity>0);
  };
  expect(update(roots,-6)).toHaveLength(8);
  for(let i=0;i<10;i++)update(roots,-6);
  expect(lighting.halos.count).toBe(36);
  expect(lighting.halos.count).toBe(roots.reduce((sum,root)=>sum+root.userData.nightLights.length,0));
  expect(update(roots,-6)).toHaveLength(8);
  const distant = new T.Group();
  distant.userData.nightLights = Array.from({length:400},(_,i)=>({x:i,y:8,z:0,nx:0,nz:0,flame:true}));
  expect(update([distant,...roots],-6).some(l=>Math.abs(l.position.x-2441)<1)).toBe(true);
  expect(lighting.halos.count).toBe(384);
  const remaining = roots.filter(root=>root!==span);
  expect(update(remaining,-6).every(l=>l.position.x<2400 || l.position.x>2546)).toBe(true);
  for(let i=0;i<10;i++)update(remaining,1);
  expect(update(remaining,1).every(l=>l.intensity<20)).toBe(true);
  expect(update(remaining,7)).toHaveLength(0);
  expect(lighting.halos.count).toBe(0);
  expect(update([],-6)).toHaveLength(0);
  const tick=modelTicks.get(span)!;
  tick(0,3,span.position.x+600,span.position.z);
  expect(update([span],-6)).toHaveLength(8);
  tick(0,4,span.position.x+4300,span.position.z);
  expect(update([span],-6)).toHaveLength(0);
  expect(lighting.halos.count).toBe(0);
});
