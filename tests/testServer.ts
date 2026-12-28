import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";

export async function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  await exited;
}

// Own the listening process directly. Killing npx can leave its tsx child
// serving a previous test's database, including across a supposed restart.
export async function startServer(sqlite: string, token: string, extra: NodeJS.ProcessEnv = {}, cwd = process.cwd()) {
  const env: NodeJS.ProcessEnv = {
    ...process.env, NODE_ENV: "production", HOST: "127.0.0.1", PORT: "0",
    WORLD_SQLITE_PATH: sqlite, MCP_BEARER_TOKEN: token, ...extra,
  };
  delete env.DATABASE_URL;
  delete env.DATABASE_URL_UNPOOLED;
  const child = spawn(process.execPath, [
    "--import", import.meta.resolve("tsx"), resolve("src/server/index.ts"),
  ], { cwd, env, stdio: ["ignore", "pipe", "inherit"] });
  try {
    const port = await new Promise<number>((done, reject) => {
      let output = "";
      const timer = setTimeout(() => reject(Error("No listening address from server: " + output)), 6000);
      child.once("error", reject);
      child.once("exit", (code, signal) => {
        clearTimeout(timer);
        reject(Error(`Server exited during startup (${code ?? signal}): ${output}`));
      });
      child.stdout.on("data", chunk => {
        output += chunk;
        const match = output.match(/listening on http:\/\/127\.0\.0\.1:(\d+)\r?\n/);
        if (match) {
          clearTimeout(timer);
          done(Number(match[1]));
        }
      });
    });
    const response = await fetch(`http://127.0.0.1:${port}/api/version`);
    if (!response.ok) throw Error(`Server startup failed: ${response.status} ${await response.text()}`);
    return { child, port };
  } catch (error) {
    await stopServer(child);
    throw error;
  }
}
