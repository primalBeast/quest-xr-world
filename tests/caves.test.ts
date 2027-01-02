import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { groundCrushability, impactDent } from "../src/shared/groundCrush.ts";
import { defaultBiomeRules } from "../src/shared/schema.ts";
import * as THREE from "three";
import { StackContacts, seatOnMesh, visibleBottom } from "../src/client/contact.ts";

it("dents the ground for a heavy fast boulder and ignores a light drop", () => {
  const rules = defaultBiomeRules();
  const soft = groundCrushability(0, 40, rules, new Map());
  expect(soft).toBeGreaterThan(0.12);
  const dent = impactDent(800, 8, 0.42, soft);
  expect(dent).toBeTruthy();
  expect(dent!.radius).toBeCloseTo(0.42);
  expect(dent!.radius).toBeLessThan(0.5);
  expect(impactDent(14, 2, 0.4, soft)).toBeNull();
});

it("seats one visible mesh on another without a bounding-box gap", () => {
  const lower = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial());
  lower.position.set(0, 0.5, 0);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshBasicMaterial());
  upper.position.set(0, 1.6, 0);
  const helper = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  helper.name = "hitbox";
  upper.add(helper);
  seatOnMesh(upper, lower);
  const gap = visibleBottom(upper) - 1;
  expect(Math.abs(gap)).toBeLessThan(0.03);
});

it("keeps a landed alien at the drop position", () => {
  const source = readFileSync("src/client/main.ts", "utf8");
  expect(source).not.toContain("resumeHome(");
});

it("rechecks distant stacks after either body moves or a crushed support fades", () => {
  const contacts = new StackContacts();
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  const upper = lower.clone();
  lower.position.set(200, 7, 0);
  upper.position.set(200, 8.1, 0);
  expect(contacts.resolve("box", true, upper, lower)).toBe(true);
  expect(upper.position.y).toBeCloseTo(8);
  upper.position.y += .1;
  contacts.resolve("box", true, upper, lower);
  expect(upper.position.y).toBeCloseTo(8);
  lower.position.y -= 5;
  contacts.resolve("box", true, upper, lower);
  expect(upper.position.y).toBeCloseTo(3);
  lower.position.y += 6;
  contacts.resolve("box", true, upper, lower);
  expect(upper.position.y).toBeCloseTo(9);
  expect(contacts.resolve("box", false, upper, lower)).toBe(false);
  lower.position.x += 2;
  expect(contacts.resolve("box", true, upper, lower)).toBe(false);
});
