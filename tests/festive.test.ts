import { firePit } from "../src/client/hearth.ts";
import { describe, expect, it } from "vitest";
import { Mesh, Box3, Vector3 } from "three";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { FESTIVE_TEMPLATES } from "../src/shared/templates.ts";
import { sampleHeight } from "../src/shared/terrain.ts";
import { animateFigure, festiveFigure } from "../src/client/festiveFigures.ts";

describe("Starlight figures", () => {
  it("upgrades an old save beside existing figures without moving them, and keeps one village group", () => {
    const db = openSqlite(":memory:");
    const world = openWorld(db);
    const state = world.getState();
    state.objects = state.objects.filter((o) => !o.templateId.startsWith("starlight-"));
    state.templates = state.templates.filter((t) => !t.id.startsWith("starlight-"));
    const originals = ["Rudolph the Red-Nosed Reindeer", "Workshop Elf 1", "Elf #2"].map((name, i) => ({
      ...state.objects[0],
      templateId: "custom_composite",
      id: "old-" + i,
      name,
      position: { x: -13 + i * 6, y: 7, z: 56 },
    }));
    state.objects.push(...originals);
    world.restoreFromState(state);
    const saved = world.getState();
    world.restoreFromState(saved);
    expect([...world.objects.values()].filter((o) => o.templateId.startsWith("starlight-"))).toHaveLength(7);
    for (const [i, t] of FESTIVE_TEMPLATES.entries()) {
      if (t.id === "starlight-rowan" || t.id === "starlight-rowan-v2" || t.id === "starlight-rowan-v3" || t.id === "starlight-rowan-v4") continue;
      const old = originals[i];
      expect(world.objects.get(old.id)?.position).toEqual(old.position);
      const p = world.objects.get(t.id + "-shore")!.position;
      expect(Math.hypot(p.x - old.position.x, p.z - old.position.z)).toBeCloseTo(1.9);
      const q = world.objects.get(t.id + "-village")!.position;
      expect(Math.hypot(q.x - 6, q.z - 158)).toBeLessThan(6);
      for (const { x, y, z } of [p, q]) expect(y).toBe(sampleHeight(x, z, state.biomeRules, new Map()));
    }
    db.close();
  });
  it("handles a single combined elves object and an obstacle next to it", () => {
    const db = openSqlite(":memory:");
    const world = openWorld(db);
    const saved = world.getState();
    saved.templates = saved.templates.filter((t) => !t.id.startsWith("starlight-"));
    saved.objects = saved.objects.filter((o) => !o.templateId.startsWith("starlight-"));
    const original = {
      ...saved.objects[0],
      name: "Santa’s Elves",
      templateId: "custom_composite",
      id: "helpers",
      position: { x: -8, y: 7, z: 56 },
    };
    const obstacle = { ...original, name: "Parcel", id: "box", position: { x: -6.1, y: 7, z: 56 } };
    saved.objects.push(original, obstacle);
    world.restoreFromState(saved);
    const pair = ["lantern", "gift"].map((key) => world.objects.get("starlight-" + key + "-shore")!.position);
    for (const p of pair) {
      expect(Math.hypot(p.x + 8, p.z - 56)).toBeLessThan(3);
      expect(Math.hypot(p.x + 6.1, p.z - 56)).toBeGreaterThan(1.3);
    }
    expect(Math.hypot(pair[0].x - pair[1].x, pair[0].z - pair[1].z)).toBeGreaterThan(1.3);
    db.close();
  });
  it("keeps a fresh group at the cabin and respects later edits", () => {
    const db = openSqlite(":memory:");
    const world = openWorld(db);
    const saved = world.getState();
    const deer = saved.objects.find((o) => o.id === "starlight-stag-shore")!;
    expect(deer.position.z).toBe(52);
    deer.position.x = 21;
    saved.objects = saved.objects.filter((o) => o.id !== "starlight-gift-village");
    world.restoreFromState(saved);
    expect(world.objects.get(deer.id)?.position.x).toBe(21);
    expect(world.objects.has("starlight-gift-village")).toBe(false);
    db.close();
  });
  for (const { id } of FESTIVE_TEMPLATES)
    it(id + " shares geometry and switches detail independently", () => {
      const a = festiveFigure(id),
        b = festiveFigure(id);
      const triangles = () => a.children.reduce((n, c) => n + (c as Mesh).geometry.index!.count / 3, 0);
      const box = new Box3().setFromObject(a);
      expect(Math.abs(box.min.y)).toBeLessThan(0.025);
      expect(box.getSize(new Vector3()).y).toBeGreaterThan(1.3);
      const near = triangles();
      if (id === "starlight-rowan") expect(near).toBe(13248);
      if (id === "starlight-rowan-v2") expect(near).toBe(7856);
      if (id === "starlight-rowan-v3") expect(near).toBe(4944);
      if (id === "starlight-rowan-v4") expect(near).toBe(3320);
      expect((a.children[0] as Mesh).geometry).toBe((b.children[0] as Mesh).geometry);
      animateFigure(a, 1, 38);
      if (id === "starlight-rowan" || id === "starlight-rowan-v2") expect(triangles()).toBe(3816);
      else if (id === "starlight-rowan-v3") expect(triangles()).toBe(3704);
      else if (id === "starlight-rowan-v4") expect(triangles()).toBe(2296);
      else expect(triangles()).toBeLessThan(near * 0.45);
      expect((a.children[0] as Mesh).geometry).not.toBe((b.children[0] as Mesh).geometry);
      animateFigure(a, 2, 2);
      expect(triangles()).toEqual(near);
    });
});

it("keeps original Rowan unchanged and builds the low-tri Rowan from the same parts", () => {
  const original = festiveFigure("starlight-rowan");
  const low = festiveFigure("starlight-rowan-v2");
  const triangles = (group: typeof original) => group.children.reduce((n, c) => n + (c as Mesh).geometry.index!.count / 3, 0);
  expect(original.children.map((child) => child.name)).toEqual(low.children.map((child) => child.name));
  expect(low.children.some((child) => child.name === "rowan-head")).toBe(true);
  expect(triangles(original)).toBe(13248);
  expect(triangles(low)).toBe(7856);
  animateFigure(original, 1, 38);
  animateFigure(low, 1, 38);
  expect(triangles(original)).toBe(3816);
  expect(triangles(low)).toBe(3816);
  const ultra = festiveFigure("starlight-rowan-v3");
  expect(ultra.children.map((child) => child.name)).toEqual(original.children.map((child) => child.name));
  expect(triangles(ultra)).toBe(4944);
  animateFigure(ultra, 1, 38);
  expect(triangles(ultra)).toBe(3704);
  const lite = festiveFigure("starlight-rowan-v4");
  expect(lite.children.map((child) => child.name)).toEqual(original.children.map((child) => child.name));
  expect(triangles(lite)).toBe(3320);
  animateFigure(lite, 1, 38);
  expect(triangles(lite)).toBe(2296);
});

it("adds only Rowan to an existing v0.5.28 village and preserves earlier deletions", () => {
  const db = openSqlite(":memory:");
  const world = openWorld(db);
  const old = world.getState();
  old.objects = old.objects.filter((o) => o.templateId !== "starlight-rowan" && o.id !== "starlight-stag-shore");
  old.templates = old.templates.filter((t) => t.id !== "starlight-rowan");
  world.restoreFromState(old);
  const rowan = world.objects.get("starlight-rowan-village")!;
  expect(world.objects.size).toBe(old.objects.length + 1);
  expect(world.objects.has("starlight-rowan-shore")).toBe(false);
  for (const id of ["starlight-gift-village", "starlight-lantern-village"]) {
    const p = world.objects.get(id)!.position;
    expect(Math.hypot(p.x - rowan.position.x, p.z - rowan.position.z)).toBeLessThan(3);
  }
  expect(rowan.position.y).toBe(sampleHeight(rowan.position.x, rowan.position.z, old.biomeRules, new Map()));
  db.close();
});

it("shares the stone geometry but gives each hearth its own clock and terrain reflection", () => {
  const a = firePit(0, 0, 2, 0, (x, z) => 2 + 0.1 * x - 0.03 * z);
  const b = firePit(0, 0, 1, 1, () => 1);
  expect((a.group.children[0] as Mesh).geometry).toBe((b.group.children[0] as Mesh).geometry);
  expect(a.flame.material.uniforms.seconds).not.toBe(b.flame.material.uniforms.seconds);
  const p = a.spill.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    expect(p.getY(i)).toBeCloseTo(0.034 + 0.1 * p.getX(i) - 0.03 * p.getZ(i));
  }
});
