import { expect, it } from "vitest";
import { catalogModel, modelTicks } from "../src/client/catalogModels.ts";
import { REAL_LIGHT_BUDGET, activeRealLights, stepNightLight } from "../src/shared/nightLights.ts";
import { ShireLighting } from "../src/client/shireLighting.ts";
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
