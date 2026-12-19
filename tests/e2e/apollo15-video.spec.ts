import { expect, test, type Page } from "@playwright/test";
import { parseVideoClips, type VideoClip } from "../../src/data/videoClips.js";
import { secondsToTimeStr } from "../../src/shell/clock.js";

const root = "/staged/A15/video";
if (process.env.AIRT_LIVE_MEDIA) test.use({ channel: "chrome" });
const camera = (page: Page, name: string) =>
  page.getByRole("group", { name: "Cameras" }).getByRole("button", { name, exact: true });
const dashboard = (page: Page) => page.locator('[data-overlay="dashboard"]');

async function seek(page: Page, get: number) {
  const input = page.locator("#missionElapsedTime");
  await input.fill(secondsToTimeStr(get));
  await input.press("Enter");
}

test("a failed index can be retried without resetting the mission", async ({ page }) => {
  let offline = true;
  await page.route("**/A15/video/videoClips.json", (route) =>
    offline
      ? route.abort()
      : route.fulfill({
          json: {
            version: 1,
            baseUrl: "./",
            clips: [
              {
                id: "test",
                title: "Film",
                file: "test.mp4",
                start: 5,
                end: 10,
                duration: 5,
                rate: 1,
                offset: 0,
              },
            ],
          },
        }),
  );
  await page.goto("/15/?t=000:00:00&ch=8");
  await expect(page.getByText("Video index unavailable")).toBeVisible();
  await seek(page, 2);
  offline = false;
  await page.getByRole("button", { name: "Retry video index", exact: true }).click();
  await expect(page.getByText("Video index unavailable")).toBeHidden();
  await expect(page.locator("#missionElapsedTime")).toHaveValue("000:00:02");
  await expect(page.locator("#btn-ch8")).toHaveAttribute("aria-pressed", "true");
  await expect(dashboard(page)).toBeVisible();
});

test.describe("staged Apollo 15 MP4s", () => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Run npm run dev:staged with Apollo 15 video and audio");
  test.setTimeout(90000);

  test("both indexes agree and every video serves MP4 byte ranges", async ({ request }) => {
    const read = async (name: string) =>
      parseVideoClips(await (await request.get(root + "/" + name)).json());
    const clips = await read("videoClips.json");
    expect(clips).toHaveLength(294);
    const genuine = await read("videoClips-no-simulations.json");
    expect(genuine).toHaveLength(285);
    expect(clips.filter((c) => !c.simulation)).toEqual(genuine);
    expect(new Set(clips.map((c) => c.file)).size).toBe(294);
    for (const clip of clips) {
      const response = await request.get(root + "/" + clip.file, {
        headers: { Range: "bytes=4-7" },
      });
      expect(response.status(), clip.file).toBe(206);
      expect(response.headers()["content-range"]).toMatch(/^bytes 4-7\/\d+$/);
      expect(response.headers()["content-type"]).toBe("video/mp4");
      expect((await response.body()).toString()).toBe("ftyp");
    }
    const url = root + "/launch-1.mp4";
    const head = await request.head(url);
    const size = Number(head.headers()["content-length"]);
    expect(head.headers()["accept-ranges"]).toBe("bytes");
    for (const range of ["bytes=-1", "bytes=0-0", "bytes=" + String(size - 1) + "-"]) {
      const response = await request.get(url, { headers: { Range: range } });
      expect(response.status()).toBe(206);
      expect(await response.body()).toHaveLength(1);
    }
    expect(
      (await request.get(url, { headers: { Range: "bytes=" + String(size) + "-" } })).status(),
    ).toBe(416);
  });

  async function pausedFrame(page: Page, clip: VideoClip, get: number) {
    const video = page.locator("video").first();
    await expect(video).toHaveAttribute("src", root + "/" + clip.file);
    await expect
      .poll(
        () =>
          video.evaluate((v: HTMLVideoElement) =>
            v.paused &&
            v.muted &&
            v.playsInline &&
            v.readyState >= 2 &&
            !v.seeking &&
            v.videoWidth > 0
              ? v.currentTime
              : -1,
          ),
        { timeout: 10000 },
      )
      .toBeCloseTo(clip.offset + (get - clip.start) * clip.rate, 2);
    expect(await video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBeCloseTo(clip.rate, 7);
  }

  async function index(page: Page) {
    return parseVideoClips(await (await page.request.get(root + "/videoClips.json")).json());
  }

  test("all nine launch cameras show the paused frame on demand, then switch while running", async ({
    page,
  }) => {
    const launch = (await index(page)).filter((c) => c.start <= 0 && c.end > 0);
    expect(launch).toHaveLength(9);
    const fetched = new Set<string>();
    page.on("request", (request) => {
      if (request.url().endsWith(".mp4")) fetched.add(new URL(request.url()).pathname);
    });
    await page.goto("/15/?t=000:00:00");
    await expect(page.getByRole("group", { name: "Cameras" }).getByRole("button")).toHaveCount(9);
    await expect(dashboard(page)).toBeHidden();
    for (const [i, clip] of launch.entries()) {
      await camera(page, clip.title).click();
      await pausedFrame(page, clip, 0);
      expect(fetched.size).toBe(i + 1);
      await expect(page.locator("video")).toHaveCount(1);
    }
    await page.getByRole("button", { name: "Split view" }).click();
    await camera(page, "Launch · Camera 4").click();
    await page.getByRole("button", { name: "Video fullscreen" }).click();
    await expect(page.getByRole("button", { name: "Exit video fullscreen" })).toBeVisible();
    await page.getByRole("button", { name: "Play mission video" }).click();
    await checkSync(page, launch, 1863.974, 2);
    await page.getByRole("button", { name: "Select first pane" }).click();
    await camera(page, "Launch · Camera 2").click();
    await checkSync(page, launch, 1863.974, 2);
    await expect(page.locator("video").nth(1)).toHaveAttribute("src", /launch-4.mp4/);
    await page.getByRole("button", { name: "Exit video fullscreen" }).click();
    await page.getByRole("button", { name: "Split view" }).click();
    await expect(page.locator("video")).toHaveCount(1);
    await seek(page, 61);
    await expect(page.locator("video")).toHaveAttribute("src", /launch-2.mp4/);
    await expect(page.locator("video")).toHaveAttribute("src", /launch-8.mp4/);
    await checkSync(page, launch, 1863.974, 1);
  });

  // Both SG audio and video must be advancing against their own file origins.
  async function checkSync(page: Page, clips: VideoClip[], audioOrigin: number, count: number) {
    await expect
      .poll(
        () =>
          page.evaluate(
            ({ clips, audioOrigin, count }) => {
              const audio = document.querySelector<HTMLAudioElement>('[data-testid="sg-audio"]');
              const videos = [...document.querySelectorAll("video")];
              if (
                !audio ||
                audio.paused ||
                audio.seeking ||
                audio.readyState < 3 ||
                videos.length !== count
              )
                return Infinity;
              const get = audio.currentTime - audioOrigin;
              return Math.max(
                ...videos.map((video) => {
                  const clip = clips.find((c) => video.src.endsWith("/" + c.file));
                  if (!clip || video.paused || video.seeking || video.readyState < 3)
                    return Infinity;
                  return Math.abs((video.currentTime - clip.offset) / clip.rate + clip.start - get);
                }),
              );
            },
            { clips, audioOrigin, count },
          ),
        { timeout: 12000 },
      )
      .toBeLessThan(0.3);
  }

  test("countdown boundaries, gaps and simulation filtering on phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/15/?t=-00:20:29");
    await expect(dashboard(page)).toBeVisible();
    await expect(page.locator("video")).toHaveCount(0);
    await page.locator("#playPauseBtn").click();
    const clips = await index(page);
    await checkSync(page, clips, 8513.756 + 26.33, 1);
    await seek(page, -1199);
    await expect(page.locator("video")).toHaveCount(1);
    const audio = page.getByTestId("sg-audio");
    await expect(audio).toHaveJSProperty("paused", false);
    await expect(page.locator("video")).toHaveCount(0);
    await expect(dashboard(page)).toBeVisible();
    await expect(audio).toHaveJSProperty("paused", false);
    await page.locator("#playPauseBtn").click();
    await seek(page, 534850);
    await expect(page.getByText("SIMULATION", { exact: true })).toBeVisible();
    await expect(page.locator("video")).toHaveAttribute(
      "aria-label",
      /SIMULATION · CBS News EVA 2/,
    );
    await page.locator("#aboutBtn").click();
    await page.getByRole("button", { name: "Hide simulations" }).click();
    await expect(page.locator("video")).toHaveCount(0);
    await expect(dashboard(page)).toBeVisible();
    await page.getByRole("button", { name: "Show simulations" }).click();
    await page.getByRole("button", { name: "Close instructions and credits" }).click();
    await expect(page.locator("video")).toHaveAttribute("src", /bbc-da7265-20724.mp4/);
    await seek(page, 0);
    await page.getByRole("button", { name: "Split view" }).click();
    await expect(page.locator("video")).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });

  test("retry joins the running soundtrack at the current GET", async ({ page }) => {
    let offline = true;
    await page.route("**/launch-1.mp4", (route) => (offline ? route.abort() : route.continue()));
    await page.goto("/15/?t=000:00:00");
    const retry = page.getByRole("button", { name: "Retry video" });
    await expect(retry).toBeVisible();
    await page.locator("#playPauseBtn").click();
    const audio = page.getByTestId("sg-audio");
    await expect
      .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
      .toBeGreaterThan(1865);
    offline = false;
    await retry.click();
    await checkSync(page, await index(page), 1863.974, 1);
  });

  test("long EVA 2 footage stays aligned at the start, middle and final minute", async ({
    page,
  }) => {
    const clips = await index(page);
    const eva = clips.find((c) => c.id === "d4t2c17a1-6000");
    if (!eva) throw new Error("EVA 2 clip missing");
    const seconds = Number(process.env.AIRT_VIDEO_SOAK_SECONDS ?? 5);
    test.setTimeout(90000 + seconds * 1000);
    await page.goto("/15/?t=148:00:54");
    for (const get of [532854, 533740, 534560]) {
      await seek(page, get);
      await pausedFrame(page, eva, get);
      await page.locator("#playPauseBtn").click();
      await checkSync(page, [eva], 743.037 - 524229.961, 1);
      const duration = get === 532854 ? seconds : 5;
      for (let elapsed = 0; elapsed < duration;) {
        elapsed = Math.min(elapsed + 5, duration);
        await expect
          .poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => v.currentTime), {
            timeout: 15000,
          })
          .toBeGreaterThan((get - eva.start + elapsed) * eva.rate);
        await checkSync(page, [eva], 743.037 - 524229.961, 1);
      }
      await page.locator("#playPauseBtn").click();
    }
  });
});
