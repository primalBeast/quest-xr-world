import type { IncomingMessage, ServerResponse } from "node:http";
import { ensureRuntime, handleAppRequest } from "../src/server/runtime.ts";

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  process.env.QXR_SERVERLESS = "1";
  try {
    await ensureRuntime();
    await handleAppRequest(req, res);
  } catch (error) {
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : "server error" }));
  }
}
