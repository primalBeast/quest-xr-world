import { readdir, stat } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { build } from "vite";

describe("frontend build", () => {
  it("produces a Vite production bundle", async () => {
    await build({ logLevel: "error" });
    const files=await readdir("dist",{recursive:true,withFileTypes:true});
    const sizes=await Promise.all(files.filter(f=>f.isFile()).map(async f=>
      (await stat(f.parentPath+"/"+f.name)).size));
    const bytes=sizes.reduce((total,size)=>total+size,0);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(48_000_000);
  }, 60000);
});
