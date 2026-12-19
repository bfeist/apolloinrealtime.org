import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { finished } from "node:stream/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { serveMedia } from "../../stagedMedia.js";

let root: string;
const files = [
  ["/A15/video/launch.mp4", "video/mp4"],
  ["/A15/SG_audio/voice.mp3", "audio/mpeg"],
  ["/A13/MOCR_audio/tape/channel.mp3", "audio/mpeg"],
  ["/A11/surface/map.json", "application/json"],
  ["/A17/images/photo 1.jpg", "image/jpeg"],
] as const;

beforeAll(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "airt-media-")));
  for (const [path] of files) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), "0123456789");
  }
});
afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function request(url: string, range?: string, method = "GET") {
  const headers: Record<string, string | number> = {};
  let body = "";
  const res = Object.assign(
    new Writable({
      write(chunk: Buffer, _, done) {
        body += chunk.toString();
        done();
      },
    }),
    {
      statusCode: 200,
      setHeader(key: string, value: string | number) {
        headers[key] = value;
      },
      writeHead(status: number, values: object) {
        this.statusCode = status;
        Object.assign(headers, values);
        return this;
      },
    },
  );
  await serveMedia(
    root,
    { url, method, headers: { range } } as unknown as IncomingMessage,
    res as unknown as ServerResponse,
  );
  await finished(res);
  return { status: res.statusCode, headers, body };
}

test.each(files)("serves byte ranges from %s", async (path, type) => {
  expect(await request(encodeURI(path) + "?v=1", "bytes=2-4")).toMatchObject({
    status: 206,
    body: "234",
    headers: {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Content-Range": "bytes 2-4/10",
      "Content-Length": 3,
    },
  });
});

test("supports open-ended ranges, suffixes, whole files and HEAD", async () => {
  const path = files[1][0];
  expect((await request(path, "bytes=7-")).body).toBe("789");
  expect((await request(path, "bytes=-2")).body).toBe("89");
  expect((await request(path, "bytes=8-99")).body).toBe("89");
  expect(await request(path)).toMatchObject({ status: 200, body: "0123456789" });
  expect(await request(path, undefined, "HEAD")).toMatchObject({
    status: 200,
    body: "",
    headers: { "Content-Length": 10 },
  });
  expect(await request(path, "bytes=10-")).toMatchObject({
    status: 416,
    headers: { "Content-Range": "bytes */10" },
  });
});

test.each(["/missing.mp3", "/%2e%2e/secret", "/A15/..%5csecret", "/.env", "/A15/video"])(
  "rejects %s",
  async (path) => {
    expect((await request(path)).status).toBe(404);
  },
);
