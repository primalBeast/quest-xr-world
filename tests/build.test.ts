import { describe, expect, it } from "vitest";
import { build } from "vite";

describe("frontend build", () => {
  it("produces a Vite production bundle", async () => {
    await build({ logLevel: "error" });
    expect(true).toBe(true);
  }, 60000);
});
