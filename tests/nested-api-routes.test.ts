import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const NESTED = [
  ["play", "preset", "play-preset"],
  ["worlds", "travel", "worlds-travel"],
  ["worlds", "open", "worlds-open"],
  ["worlds", "close", "worlds-close"],
  ["worlds", "rename", "worlds-rename"],
  ["worlds", "duplicate", "worlds-duplicate"],
  ["worlds", "delete", "worlds-delete"],
  ["worlds", "preview", "worlds-preview"],
  ["worlds", "thumbnail", "worlds-thumbnail"],
  ["worlds", "updates", "worlds-updates"],
  ["objects", "update", "objects-update"],
  ["objects", "move", "objects-move"],
  ["objects", "delete", "objects-delete"],
  ["objects", "clone-exhibit", "objects-clone-exhibit"],
  ["terrain", "sculpt", "terrain-sculpt"],
  ["terrain", "dent", "terrain-dent"],
  ["terrain", "paint", "terrain-paint"],
  ["physics", "force", "physics-force"],
  ["physics", "explode", "physics-explode"],
  ["physics", "restore", "physics-restore"],
  ["snapshots", "restore", "snapshots-restore"],
  ["world", "revision", "revision"],
  ["world", "sync", "revision"],
] as const;

function nestedRoutesInRuntime(): string[] {
  const source = readFileSync("src/server/runtime.ts", "utf8");
  const found = new Set<string>();
  for (const match of source.matchAll(/\/api\/([a-z0-9-]+)\/([a-z0-9-]+)/g)) {
    found.add(`${match[1]}/${match[2]}`);
  }
  return [...found].sort();
}

describe("hosted nested API routes", () => {
  it("gives every nested runtime route an explicit gateway file and rewrite", () => {
    const runtimeRoutes = nestedRoutesInRuntime();
    const declared = NESTED.map(([group, action]) => `${group}/${action}`).sort();
    expect(runtimeRoutes).toEqual(declared);

    const rewrites = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      rewrites: Array<{ source: string; destination: string }>;
    };
    for (const [group, action, alias] of NESTED) {
      const nested = readFileSync(join("api", group, `${action}.ts`), "utf8");
      expect(nested).toContain('export { default } from "../gateway.ts"');
      const aliasFile = readFileSync(join("api", `${alias}.ts`), "utf8");
      expect(aliasFile).toContain('export { default } from "./gateway.ts"');
      const source = group === "worlds" && action === "updates" ? "/api/worlds/:id/updates" : `/api/${group}/${action}`;
      expect(rewrites.rewrites).toContainEqual({ source, destination: `/api/${alias}` });
    }
  });

  it("does not leave an unlisted nested api directory", () => {
    const groups = readdirSync("api").filter((name) => statSync(join("api", name)).isDirectory());
    const declaredGroups = new Set(NESTED.map(([group]) => group));
    expect(groups.sort()).toEqual([...declaredGroups].sort());
    for (const group of groups) {
      const files = readdirSync(join("api", group)).filter((name) => name.endsWith(".ts")).map((name) => name.replace(/\.ts$/, ""));
      const declared = NESTED.filter(([item]) => item === group).map(([, action]) => action).sort();
      expect(files.sort()).toEqual(declared);
    }
  });
});
