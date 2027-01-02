import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { APP_NAME, APP_VERSION } from "../src/shared/version.ts";

it("keeps package, badge, docs, and manifest on the current app version", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as { version: string; packages: { "": { version: string } } };
  const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as { name: string; version: string };
  expect(pkg.version).toBe(APP_VERSION);
  expect(lock.version).toBe(APP_VERSION);
  expect(lock.packages[""].version).toBe(APP_VERSION);
  expect(readFileSync("index.html", "utf8")).toContain(`v${APP_VERSION}`);
  expect(readFileSync("README.md", "utf8")).toContain(`Current version: **${APP_VERSION}**`);
  expect(readFileSync("APP_SPEC.md", "utf8")).toContain(`version **${APP_VERSION}**`);
  expect(manifest).toMatchObject({ name: APP_NAME, version: APP_VERSION });
  expect(APP_VERSION).not.toBe("0.1.0");
});
