import { expect, it } from "vitest";
import { buildChunkGeometry } from "../src/client/terrainMesh.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";

function edgeGap(fineRes: number, coarseRes: number) {
  const rules = defaultBiomeRules();
  const deltas = new Map();
  const fine = buildChunkGeometry(0, -1, rules, deltas, fineRes, 0, 0, { east: coarseRes });
  const coarse = buildChunkGeometry(1, -1, rules, deltas, coarseRes, 0, 0, { west: fineRes });
  const fp = fine.getAttribute("position");
  const cp = coarse.getAttribute("position");
  const fineVerts = fineRes + 1;
  const coarseVerts = coarseRes + 1;
  let maxGap = 0;
  for (let iz = 0; iz <= fineRes; iz++) {
    const fi = iz * fineVerts + fineRes;
    const z = fp.getZ(fi);
    const y = fp.getY(fi);
    let best = Infinity;
    for (let j = 0; j < coarseRes; j++) {
      const a = j * coarseVerts;
      const b = (j + 1) * coarseVerts;
      const z0 = cp.getZ(a), z1 = cp.getZ(b);
      if (z < Math.min(z0, z1) - 1e-4 || z > Math.max(z0, z1) + 1e-4) continue;
      const t = (z - z0) / ((z1 - z0) || 1);
      best = Math.min(best, Math.abs(y - (cp.getY(a) + (cp.getY(b) - cp.getY(a)) * t)));
    }
    maxGap = Math.max(maxGap, best);
  }
  return maxGap;
}

it("stitches the starter-island mountain across chunk LOD borders", () => {
  expect(edgeGap(32, 24)).toBeLessThan(1e-4);
  expect(edgeGap(32, 12)).toBeLessThan(1e-4);
  expect(edgeGap(64, 32)).toBeLessThan(1e-4);
  expect(edgeGap(24, 12)).toBeLessThan(1e-4);
});

it("keeps equal-resolution mountain chunk edges on the same heights", () => {
  const rules = defaultBiomeRules();
  const deltas = new Map();
  const left = buildChunkGeometry(0, -1, rules, deltas, 32, 0, 0, { east: 32 });
  const right = buildChunkGeometry(1, -1, rules, deltas, 32, 0, 0, { west: 32 });
  const lp = left.getAttribute("position");
  const rp = right.getAttribute("position");
  for (let iz = 0; iz <= 32; iz++) {
    expect(lp.getY(iz * 33 + 32)).toBeCloseTo(rp.getY(iz * 33), 5);
  }
});
