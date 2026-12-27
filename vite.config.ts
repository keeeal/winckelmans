import { defineConfig } from "vite";

// Keep optimized modules intact when npm ci replaces node_modules.
export default defineConfig({ cacheDir: ".vite-cache" });
