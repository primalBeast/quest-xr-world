import { createServer } from "node:http";
import { createServer as createViteServer } from "vite";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { WebSocketServer } from "ws";
import { APP_VERSION } from "../shared/version.ts";
import { ensureRuntime, handleAppRequest, attachSockets } from "./runtime.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const isProd = process.env.NODE_ENV !== "development";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

async function serveStatic(url: URL, res: import("node:http").ServerResponse): Promise<void> {
  const file = url.pathname === "/" ? "/index.html" : url.pathname;
  const path = join("dist", file);
  if (!existsSync(path)) {
    const html = await readFile(join("dist", "index.html"));
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  const data = await readFile(path);
  res.writeHead(200, { "content-type": MIME[extname(path)] ?? "application/octet-stream" });
  res.end(data);
}

async function main(): Promise<void> {
  await ensureRuntime();
  const vite = isProd ? null : await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      if (url.pathname === "/mcp" || url.pathname.startsWith("/api/")) {
        await handleAppRequest(req, res);
        return;
      }
      if (vite) {
        vite.middlewares(req, res, () => {
          res.writeHead(404);
          res.end("not found");
        });
        return;
      }
      await serveStatic(url, res);
    } catch (error) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : "server error" }));
    }
  });
  attachSockets(server);
  server.listen(PORT, HOST, () => {
    console.log(`Quest 3 XR World ${APP_VERSION} listening on http://${HOST}:${PORT}`);
  });
}

void main();
void WebSocketServer;
