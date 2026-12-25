import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("keeps ocean reflection blue instead of the orange sky tint", () => {
  const source = readFileSync("src/client/waterMaterial.ts", "utf8");
  expect(source).toContain('#7eb7d6');
  expect(source).not.toContain('#f0c27a');
  expect(source).toContain("fresnel * 0.28");
  expect(source).toContain("uSunDir");
});
