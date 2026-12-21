import type { IncomingMessage, ServerResponse } from "node:http";
import { ensureRuntime, handleAppRequest } from "../src/server/runtime.ts";

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  process.env.QXR_SERVERLESS = "1";
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (url.pathname === "/api/health" || url.pathname === "/health") {
      await handleAppRequest(req, res);
      return;
    }
    await ensureRuntime();
    await handleAppRequest(req, res);
  } catch (err) {
    console.error("[gateway]", err);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "server error" }));
  }
}
