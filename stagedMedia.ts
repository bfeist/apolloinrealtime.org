import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, relative, resolve } from "node:path";
import { pipeline } from "node:stream";
import { lookup } from "mrmime";
import type { Plugin } from "vite";

export async function serveMedia(root: string, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  let path: string;
  try {
    path = decodeURIComponent((req.url ?? "").split("?")[0] ?? "");
  } catch {
    res.writeHead(400).end();
    return;
  }
  const parts = path.split("/").slice(1);
  if (
    !parts.length ||
    parts.some((part) => !part || part.startsWith(".") || /[\\:\0]/.test(part))
  ) {
    res.writeHead(404).end();
    return;
  }
  // Resolve junctions and symlinks before checking the share boundary.
  const file = await realpath(resolve(root, ...parts)).catch(() => null);
  const name = file && relative(root, file);
  if (!file || !name || isAbsolute(name) || name.startsWith("..")) {
    res.writeHead(404).end();
    return;
  }
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) {
    res.writeHead(404).end();
    return;
  }
  const { size } = info;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", lookup(file) ?? "application/octet-stream");
  let start = 0;
  let end = size - 1;
  const range = /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      return;
    }
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  res.setHeader("Content-Length", end - start + 1);
  if (req.method === "HEAD" || !size) res.end();
  // Seeking cancels open-ended requests. Release the SMB file on disconnect.
  else if (!res.destroyed) pipeline(createReadStream(file, { start, end }), res, () => {});
}

export const stagedMedia = (): Plugin => ({
  name: "staged-apollo-media",
  apply: (_, env) => env.command === "serve" && env.mode === "staged",
  async configureServer(server) {
    const root = await realpath(
      process.env["AIRT_MEDIA_ROOT"] ?? "N:/Projects/Apollo/media.apolloinrealtime.org",
    );
    server.middlewares.use("/staged", (req, res) => serveMedia(root, req, res));
  },
});
