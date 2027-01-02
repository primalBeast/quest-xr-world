import { expect, it } from "vitest";
import { followTerrain } from "../src/shared/followTerrain.ts";
import { applyPhysicalForce, defaultPhysics } from "../src/shared/physics.ts";
import type { WorldObject } from "../src/shared/schema.ts";

function actor(id: string, templateId: string, y: number): WorldObject {
  const object: WorldObject = {
    id, templateId, name: id,
    position: { x: 0, y, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    props: { ...defaultPhysics(templateId, id) },
    createdAt: "", updatedAt: "",
  };
  return object;
}

it("drops a slightly raised grounded prop when the terrain falls", () => {
  const rock = actor("rock", "granite-rock", 4.8);
  followTerrain([rock], () => 4, () => 1.2);
  expect(rock.position.y).toBeCloseTo(1.2);
});

it("crushes an elf into a pancake without spawning shatter debris", () => {
  const elf = actor("elf", "starlight-rowan", 2);
  const result = applyPhysicalForce(elf, { kind: "crush", force: 80, direction: { x: 0, y: -1, z: 0 } });
  expect(result.debris).toEqual([]);
  expect(elf.props.crushed).toBe(true);
  expect(Number(elf.props.crush)).toBeGreaterThan(0.9);
  expect(result.destroyed).toBe(true);
});
