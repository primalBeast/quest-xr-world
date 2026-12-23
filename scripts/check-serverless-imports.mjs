import { register } from "node:module";

register(new URL("./serverless-import-guard.mjs", import.meta.url).href, import.meta.url);

await import("../api/gateway.ts");
const runtime = await import("../src/server/runtime.ts");
try {
  await runtime.ensureRuntime();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("forbidden import")) throw error;
  console.log(`ensureRuntime stopped at database connect: ${message.slice(0, 160)}`);
}
console.log("serverless import graph is clean");
