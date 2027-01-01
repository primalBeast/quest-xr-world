import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const clips = ["pulse", "crackle", "gravity", "ignite", "boom", "break", "launch"];

test("interaction sounds are MPEG audio the browser can decode", () => {
  for (const name of clips) {
    const bytes = readFileSync(`public/sounds/${name}.mp3`);
    expect(bytes.byteLength).toBeGreaterThan(1000);
    const id3 = bytes.subarray(0, 3).toString("ascii") === "ID3";
    const frame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    expect(id3 || frame).toBe(true);
  }
});
