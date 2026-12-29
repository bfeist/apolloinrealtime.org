import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { stagedMedia } from "./stagedMedia.js";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { pageHeadTags } from "./src/app/pageMetadata.js";
import { missionConfigs } from "./src/missions/index.js";

const projectRoot = import.meta.dirname;

const template = resolve(projectRoot, "index.html");
const station7 = resolve(projectRoot, "15/station7/index.html");
const missionEntries = missionConfigs.map(({ id }) =>
  normalizePath(resolve(projectRoot, id, "index.html")),
);

function configForPath(path: string | undefined) {
  const missionId = /^\/(\d+)(?:\/|$)/.exec(path ?? "")?.[1];
  return missionConfigs.find((config) => config.id === missionId);
}

/** Give Vite extra HTML inputs backed by the same template and JS entry.
 * Crawlers see the correct head before React runs, even on a static host. */
const pageMetadata = (): Plugin => ({
  name: "page-metadata",
  enforce: "pre",
  resolveId(id) {
    if (missionEntries.includes(normalizePath(id))) return normalizePath(id);
  },
  load(id) {
    if (missionEntries.includes(normalizePath(id))) return readFile(template, "utf8");
  },
  transformIndexHtml(html, context) {
    // The standalone TV experiment supplies its own title and metadata.
    if (normalizePath(context.filename) === normalizePath(station7)) return html;
    const mission = configForPath(context.originalUrl ?? context.path);
    return {
      html: mission ? html.replace('data-mission="landing"', `data-mission="${mission.id}"`) : html,
      tags: pageHeadTags(mission),
    };
  },
});

/**
 * URL strategy
 * ------------
 *  /                 -> landing page
 *  /11/ /13/ /15/ /17/    -> shared typed mission application
 *
 * Shared CSVs, photos, MOCRviz data/images, and vendored paper.js live under
 * public/{N}/. Original website source remains in the adjacent repositories.
 */

/** Append a slash to supported directory routes so Vite resolves index.html. */
const trailingSlashRedirect = (): Plugin => ({
  name: "trailing-slash-redirect",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const url = req.url ?? "";
      // Rewriting development endpoints such as /@vite/client would bypass
      // Vite's client transform and break dynamic CSS imports.
      const match = /^(\/\d+)(\?.*)?$/.exec(url);
      if (match && configForPath(match[1])) req.url = `${match[1]}/${match[2] ?? ""}`;
      next();
    });
  },
});

export default defineConfig({
  root: ".",
  publicDir: "public",
  resolve: {
    alias: {
      "@": resolve(projectRoot, "src"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  plugins: [react(), stagedMedia(), trailingSlashRedirect(), pageMetadata()],
  build: {
    rolldownOptions: { input: [template, ...missionEntries, station7] },
    outDir: ".local/dist",
    emptyOutDir: true,
  },
});
