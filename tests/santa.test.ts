import { expect, it, vi } from "vitest";
import { Box3 } from "three";
import { animateSanta, isSantaObject, santaFigure } from "../src/client/santa.ts";
import { openWorld } from "../src/server/world.ts";
import { openSqlite } from "../src/server/sqlite.ts";
import { catalog } from "../src/shared/catalog.ts";

it("builds a sculpted Santa with an animated head and idle motion", () => {
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillRect() {},
        strokeRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        createRadialGradient: () => ({ addColorStop() {} }),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      }),
    }),
  });
  try {
    const santa = santaFigure();
    expect(santa.getObjectByName("santa-head")).toBeTruthy();
    expect(santa.getObjectByName("santa-arm-r")).toBeTruthy();
    const bounds = new Box3().setFromObject(santa);
    expect(bounds.max.y - bounds.min.y).toBeGreaterThan(1.7);
    animateSanta(santa, 1.2, 4);
    expect(santa.getObjectByName("santa-head")!.rotation.y).not.toBe(0);
    expect(isSantaObject("custom_composite", "Santa Claus")).toBe(true);
    expect(isSantaObject("santa_claus")).toBe(true);
    expect(catalog.some((item) => item.id === "santa_claus")).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("migrates the existing Santa Claus composite in place", () => {
  const db = openSqlite(":memory:");
  try {
    const world = openWorld(db);
    const santa = world.addObject({
      templateId: "custom_composite",
      name: "Santa Claus",
      position: { x: -5.44, y: 7.75, z: 75.94 },
      props: { parts: [{ shape: "box", color: "#bd8764" }] },
    });
    const id = santa.id;
    const position = { ...santa.position };
    world.restoreFromState(world.getState());
    const upgraded = world.objects.get(id)!;
    expect(world.templates.has("santa_claus")).toBe(true);
    expect(upgraded.templateId).toBe("santa_claus");
    expect(upgraded.position).toEqual(position);
    expect(upgraded.props.parts).toBeUndefined();
  } finally {
    db.close();
  }
});
