import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = import.meta.dirname;
export const alias = { "@shared": path.resolve(here, "shared"), "@": path.resolve(here, "client/src") };

export default defineConfig({
  root: "client",
  plugins: [react(), tailwindcss()],
  resolve: { alias },
  build: { outDir: "../dist/client", emptyOutDir: true },
  server: { port: 5180, proxy: { "/api": "http://localhost:8991" } },
});
