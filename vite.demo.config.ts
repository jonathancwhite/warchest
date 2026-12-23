import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { alias } from "./vite.config.js";

/** The demo as plain files that work from any folder. */
export default defineConfig({
  root: "client",
  base: "./",
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: { alias },
  build: { outDir: "../dist/demo", emptyOutDir: true, target: "es2022", rolldownOptions: { input: "client/demo.html" } },
});
