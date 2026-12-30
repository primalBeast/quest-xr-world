import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

let cached: string | null = null;

export function appCommit(): string {
  if (cached) return cached;
  const fromEnv = process.env.APP_COMMIT?.trim() || process.env.CURSOR_GIT_COMMIT?.trim() || "";
  if (/^[0-9a-f]{7,40}$/i.test(fromEnv)) {
    cached = fromEnv;
    return cached;
  }
  for (const path of ["dist/commit.txt", "commit.txt"]) {
    try {
      const value = readFileSync(path, "utf8").trim();
      if (/^[0-9a-f]{7,40}$/i.test(value)) {
        cached = value;
        return cached;
      }
    } catch {
      // try the next source
    }
  }
  try {
    const value = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    if (/^[0-9a-f]{7,40}$/i.test(value)) {
      cached = value;
      return cached;
    }
  } catch {
    // published hosts may not include git
  }
  cached = "unknown";
  return cached;
}
