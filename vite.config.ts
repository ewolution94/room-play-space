import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
// @ts-expect-error: a plain .mjs module shared with the production server
import { createCensus } from "./server/census.mjs";

/** The dev server answers Census's /_e as production does; without a target it counts nothing. */
function censusRoute(): Plugin {
  const census = createCensus({ site: "planum" });
  return {
    name: "planum-census",
    configureServer: (server) =>
      void server.middlewares.use((req, res, next) => {
        census(req, res).then((done: boolean) => done || next(), next);
      }),
  };
}

/** Writes src/boot.js into the page: as a file of its own it would hold up the first paint. */
function inlineBoot(): Plugin {
  return {
    name: "planum-inline-boot",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const code = readFileSync(path.resolve("src/boot.js"), "utf8");
        const slot = "<script data-boot></script>";
        if (!html.includes(slot)) throw new Error("index.html has no place for src/boot.js");
        return html.replace(slot, () => `<script>\n${code}</script>`);
      },
    },
  };
}

/**
 * Every file the build puts under assets/, plus the 3D models, in dist/precache.json for the offline
 * worker (public/sw.js), which can't know this build's fingerprinted names. The models come from
 * public/, which isn't part of the bundle, so they're listed from disk.
 */
function precacheList(): Plugin {
  return {
    name: "planum-precache-list",
    apply: "build",
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter(
        (file) => file.startsWith("assets/") && !file.endsWith(".map"),
      );
      const models = readdirSync("public/models", { recursive: true, encoding: "utf8" })
        .filter((file) => file.endsWith(".glb"))
        .map((file) => `models/${file.split(path.sep).join("/")}`);
      const files = [...assets, ...models].map((file) => `/${file}`).sort();
      this.emitFile({ type: "asset", fileName: "precache.json", source: JSON.stringify(files) });
    },
  };
}

export default defineConfig({
  plugins: [
    // Before React: it writes src/routeTree.gen.ts from src/routes and splits each route off.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    censusRoute(),
    inlineBoot(),
    precacheList(),
  ],
  resolve: { alias: { "@": path.resolve("src") } },
  server: { host: "::", port: 8080 },
});
