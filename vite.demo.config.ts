import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { alias } from "./vite.config.js";

/** The game's pictures aren't ours to keep here. A folder of them can be named when the demo is built: egg-epic.png and so on. */
const folder = process.env.PICTURES_DIR;
const pictures = folder && existsSync(folder) ? Object.fromEntries(readdirSync(folder).filter((f) => f.endsWith(".png")).map((f) => [f.slice(0, -4), `data:image/png;base64,${readFileSync(`${folder}/${f}`).toString("base64")}`])) : {};

/** The demo as plain files that work from any folder. */
export default defineConfig({
  root: "client",
  base: "./",
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: { alias },
  define: { __PICTURES__: JSON.stringify(pictures) },
  build: { outDir: "../dist/demo", emptyOutDir: true, target: "es2022", rolldownOptions: { input: "client/demo.html" } },
});
