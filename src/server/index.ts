import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { APP_VERSION } from "../shared/version.ts";
import { ensureRuntime, handleAppRequest, attachSockets, activateIslandWorld } from "./runtime.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
};

const NO_STORE = "no-store, no-cache, must-revalidate";

function safeDistPath(pathname: string): string | null {
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const root = resolve("dist");
  const resolved = resolve(root, normalize(relative));
  if (resolved !== root && !resolved.startsWith(root + sep)) return null;
  return resolved;
}

async function serveStatic(url: URL, res: import("node:http").ServerResponse): Promise<void> {
  const path = safeDistPath(url.pathname);
  const htmlPath = resolve("dist", "index.html");
  if (!path || !existsSync(path)) {
    const html = await readFile(htmlPath);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": NO_STORE });
    res.end(html);
    return;
  }
  const data = await readFile(path);
  const headers: Record<string, string> = { "content-type": MIME[extname(path)] ?? "application/octet-stream" };
  if (path === htmlPath || extname(path) === ".html") headers["cache-control"] = NO_STORE;
  res.writeHead(200, headers);
  res.end(data);
}

async function main(): Promise<void> {
  await ensureRuntime();
  const vite = process.env.NODE_ENV === "development"
    ? await (await import("vite")).createServer({ server: { middlewareMode: true }, appType: "spa" })
    : null;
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
    } catch {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "server error" }));
    }
  });
  const { WebSocketServer } = await import("ws");
  attachSockets(server, WebSocketServer);
  server.listen(PORT, HOST, () => {
    const address = server.address();
    console.log(`Quest 3 XR World ${APP_VERSION} listening on http://${HOST}:${address && typeof address === "object" ? address.port : PORT}`);
    void activateIslandWorld().catch((error) => console.warn("Middle-earth startup failed", error));
  });
}

void main();
