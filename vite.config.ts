import { defineConfig } from "vite";

export default defineConfig({
  server: {
    middlewareMode: true,
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    target: "es2022",
  },
});
