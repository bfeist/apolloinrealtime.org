import sirv from "sirv";
import react from "@vitejs/plugin-react";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { pipeline } from "node:stream";
import { resolve } from "node:path";
import { defineConfig, normalizePath, type Plugin } from "vite";
import { pageHeadTags } from "./src/app/pageMetadata.js";
import { missionConfigs } from "./src/missions/index.js";

const projectRoot = import.meta.dirname;

const template = resolve(projectRoot, "index.html");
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

// Native players cancel open-ended byte ranges on each seek. Close the SMB
// file with the response so replacing a reel cannot leave a stale stream open.
async function streamStagedFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  contentType: string,
) {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    res.writeHead(404).end();
    return;
  }
  const { size } = info;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  const start = !range ? 0 : range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range?.[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  if (start > end) {
    res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
    return;
  }
  res.setHeader("Content-Type", contentType);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Length", end - start + 1);
  if (range) {
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  if (req.method === "HEAD") res.end();
  else if (!res.destroyed) pipeline(createReadStream(file, { start, end }), res, () => {});
}

// Opt-in local playback, including byte-range seeking. Never bundle the media share.
const stagedMedia = (): Plugin => ({
  name: "staged-apollo-media",
  apply: (_, env) => env.command === "serve" && env.mode === "staged",
  configureServer(server) {
    const videoRoot =
      process.env["AIRT_A15_VIDEO"] ?? "N:/Projects/Apollo/video.apolloinrealtime.org/A15";
    server.middlewares.use("/staged/video/A15", async (req, res) => {
      const name = req.url?.split("?")[0]?.slice(1) ?? "";
      if (!/^(?:videoClips(?:-no-simulations)?\.json|[\w-]+\.mp4)$/.test(name)) {
        res.writeHead(404).end();
        return;
      }
      await streamStagedFile(
        req,
        res,
        resolve(videoRoot, name),
        name.endsWith(".mp4") ? "video/mp4" : "application/json",
      );
    });
    for (const mission of ["A11", "A15"]) {
      const surface = sirv(
        process.env[`AIRT_${mission}_SURFACE`] ??
          `N:/Projects/Apollo/media.apolloinrealtime.org/${mission}/surface`,
        { dev: true, extensions: [] },
      );
      server.middlewares.use(`/staged/${mission}/surface`, (req, res) => {
        if (
          !/^\/(?:(?:map|crew|rover)\.json|horizon\/(?:results\.json|(?:small|fine)\.i16\.gz)|(?:valley|detail)\/(?:overview|\d+_\d+)\.(?:jpg|u16))$/.test(
            req.url ?? "",
          )
        ) {
          res.writeHead(404).end();
          return;
        }
        surface(req, res);
      });
    }
    const images = sirv(
      process.env["AIRT_A15_IMAGES"] ?? "N:/Projects/Apollo/media.apolloinrealtime.org/A15/images",
      { dev: true, extensions: [] },
    );
    server.middlewares.use("/staged/A15/images", (req, res) => {
      if (
        !/^\/(flight\/(100|1024|4175)|supporting\/(100|1024|2100))\/[a-zA-Z0-9_-]+\.jpg$/.test(
          req.url ?? "",
        )
      ) {
        res.writeHead(404).end();
        return;
      }
      images(req, res);
    });
    const root =
      process.env["AIRT_A15_AUDIO"] ??
      "N:/Projects/Apollo/media.apolloinrealtime.org/A15/MOCR_audio";
    const sgRoot = process.env["AIRT_A15_SG_AUDIO"] ?? resolve(root, "../SG_audio");
    server.middlewares.use("/staged/A15/SG_audio", async (req, res) => {
      const name = req.url?.split("?")[0]?.slice(1) ?? "";
      if (!/^[a-zA-Z0-9_-]+\.mp3$/.test(name)) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      await streamStagedFile(req, res, resolve(sgRoot, name), "audio/mpeg");
    });
    const serve = sirv(root, { dev: true, extensions: [] });
    server.middlewares.use("/staged/A15/MOCR_audio", (req, res) => {
      if (
        req.url !== "/transcripts/A15_allChannelsTranscript.zip" &&
        !/^\/[a-zA-Z0-9_/-]+\.(mp3|dat|txt|json)$/.test(req.url ?? "")
      ) {
        res.writeHead(404).end();
        return;
      }
      serve(req, res);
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
    rolldownOptions: { input: [template, ...missionEntries] },
    outDir: ".local/dist",
    emptyOutDir: true,
  },
});
