import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

let commit = process.env.APP_COMMIT?.trim() || "";
if (!/^[0-9a-f]{7,40}$/i.test(commit)) {
  try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    commit = "unknown";
  }
}
mkdirSync("dist", { recursive: true });
writeFileSync("dist/commit.txt", `${commit}\n`);
console.log(`commit: ${commit}`);
