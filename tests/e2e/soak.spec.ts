import { expect, test } from "@playwright/test";
import { timeStrToSeconds } from "../../src/shell/clock.js";
import { missionGetToElapsed } from "../../src/app/missionTime.js";
import { a17Config } from "../../src/missions/17.config.js";
import { findVideoUrlIndex, parseVideoUrlData } from "../../src/data/videoUrlData.js";

const duration = Number(process.env.AIRT_SOAK_SECONDS ?? 0);
test("A17 continuous playback across the eight-hour video boundary", async ({
  page,
  browserName,
}) => {
  test.skip(!process.env.AIRT_SOAK_SECONDS, "Set AIRT_SOAK_SECONDS to enable the wall-clock test");
  expect(Number.isSafeInteger(duration) && duration >= 60).toBe(true);
  test.setTimeout((duration + 60) * 1000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const streamErrors = new Set<number>();
  page.on("response", (response) => {
    if (response.status() >= 400 && new URL(response.url()).hostname.endsWith(".googlevideo.com"))
      streamErrors.add(response.status());
  });
  const initial = "007:59:30";
  const response = await page.request.get("/17/indexes/videoURLData.csv");
  expect(response.ok()).toBe(true);
  const videos = parseVideoUrlData(
    (await response.text())
      .trim()
      .split(/\r?\n/)
      .map((row) => row.split("|")),
  );
  await page.goto(`/17/?t=${initial}`);
  const get = page.locator("#missionElapsedTime");
  await expect(get).toHaveValue(initial);
  await expect(page.locator("#utteranceTable tr").first()).toBeAttached();
  const session = browserName === "chromium" ? await page.context().newCDPSession(page) : null;
  await session?.send("Performance.enable");
  await page.locator("#playPauseBtn").click();
  const start = performance.now();
  const samples = [];
  for (let next = 0; ; next = Math.min(next + 15, duration)) {
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, next * 1000 - (performance.now() - start))),
    );
    const value = await get.inputValue();
    const elapsed = (performance.now() - start) / 1000;
    const getSeconds = timeStrToSeconds(value);
    const current = missionGetToElapsed(a17Config, getSeconds);
    const recording = videos.entries[findVideoUrlIndex(videos, getSeconds)];
    if (!recording) throw new Error(`No recording at ${value}`);
    const offset = current - missionGetToElapsed(a17Config, recording.startSeconds);
    const metrics = await session?.send("Performance.getMetrics");
    // YouTube may retain a paused video when switching streams.
    const media = (await page.locator("#player-iframe-wrapper iframe").count())
      ? await page
          .frameLocator("#player-iframe-wrapper iframe")
          .locator("video")
          .evaluateAll((videos: HTMLVideoElement[]) =>
            videos.map((v) => ({
              position: v.currentTime,
              paused: v.paused,
              readyState: v.readyState,
              error: v.error?.code,
              width: v.videoWidth,
            })),
          )
      : [];
    samples.push({
      elapsed,
      value,
      offset,
      media,
      streamErrors: [...streamErrors],
      unavailable: (await page.locator("#player-iframe-wrapper [role=status]").count()) > 0,
      ...Object.fromEntries(
        (metrics?.metrics ?? [])
          .filter((m) => ["Nodes", "JSHeapUsedSize", "TaskDuration"].includes(m.name))
          .map((m) => [m.name, m.value]),
      ),
    });
    streamErrors.clear();
    expect(Math.abs(current - (timeStrToSeconds(initial) + elapsed))).toBeLessThan(2);
    await expect(page.locator("#playPauseBtn")).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
    if (next === duration) break;
  }
  await page.locator("#playPauseBtn").click();
  await expect(page.locator("#playPauseBtn")).toHaveAttribute("aria-pressed", "false");
  await test.info().attach("playback-samples", {
    contentType: "application/json",
    body: JSON.stringify(samples, null, 2),
  });
  for (const sample of samples) {
    // Allow startup and recording changes to settle before checking playback.
    if (sample.elapsed < 10 || sample.offset < 10) continue;
    expect
      .soft(
        sample.media.some(
          (v) => !v.paused && v.readyState >= 2 && Math.abs(v.position - sample.offset) < 4,
        ),
        sample.value,
      )
      .toBe(true);
  }
});
