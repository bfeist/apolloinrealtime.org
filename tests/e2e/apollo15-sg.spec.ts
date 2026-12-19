import { expect, test, type Page } from "@playwright/test";
import { timeStrToSeconds } from "../../src/shell/clock.js";

test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 media");

async function seek(page: Page, time: string) {
  const input = page.locator("#missionElapsedTime");
  await input.fill(time);
  await input.press("Enter");
}

async function position(page: Page, file: string, offset: number) {
  const audio = page.getByTestId("sg-audio");
  await expect(audio).toHaveAttribute("src", new RegExp(file + "[.]mp3$"));
  await expect
    .poll(
      () =>
        audio.evaluate((a: HTMLAudioElement) =>
          a.readyState >= 3 && !a.seeking && a.paused ? a.currentTime : -1,
        ),
      { timeout: 10000 },
    )
    .toBeCloseTo(offset, 1);
}

test("deep links and channel switches seek into MP3s with byte ranges", async ({ page }) => {
  // Ignore the initial bytes=0- metadata probe. Verify the browser's actual seek.
  async function expectSeek(file: string, action: () => Promise<unknown>) {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/" + file) &&
          /^bytes=[1-9]\d*-/.test(r.request().headers().range ?? ""),
      ),
      action(),
    ]);
    const start = response.request().headers().range?.slice(6).split("-")[0] ?? "";
    expect(response.status()).toBe(206);
    expect(response.headers()["content-range"]).toMatch(new RegExp("^bytes " + start + "-"));
  }

  await expectSeek("A15_SG_608-AAA.mp3", () => page.goto("/15/?t=001:00:00"));
  await position(page, "608-AAA", 12140.086);
  await expectSeek("A15_T510073_CH15.mp3", () =>
    page.getByRole("button", { name: "Listen to CH15" }).click(),
  );
  await expect(page.getByTestId("mocr-audio")).toHaveJSProperty("seeking", false);
});

test("programme starts from the splash, switches channels and stays live through photography", async ({
  page,
}) => {
  const schedules: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().endsWith("/sgAudio.json") ||
      request.url().endsWith("/SG_audio/manifest.json")
    )
      schedules.push(request.url());
  });
  await page.goto("/15/");
  await page.locator('[data-enter="launch"]').click();
  const sg = page.getByTestId("sg-audio");
  const control = page.locator("#playPauseBtn");
  await expect(sg).toHaveAttribute("src", /540-AAA.mp3$/);
  await expect
    .poll(() => sg.evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(1804.2);
  await page.locator("#soundBtn").click();
  await expect(sg).toHaveJSProperty("muted", true);
  await page.locator("#btn-ch15").click();
  const mocr = page.getByTestId("mocr-audio");
  await expect(mocr).toHaveAttribute("src", /T510073_CH15.mp3$/);
  await expect(mocr).toHaveJSProperty("muted", true);
  await page.locator("#photoTab").click();
  await expect(mocr).toHaveJSProperty("paused", false);
  await page.getByRole("button", { name: "Return to space-to-ground" }).click();
  await expect(sg).toHaveJSProperty("paused", false);
  await page.locator("#soundBtn").click();
  await expect(sg).toHaveJSProperty("muted", false);
  await control.click();
  await expect(sg).toHaveJSProperty("paused", true);
  await seek(page, "-00:01:00");
  await position(page, "540-AAA", 1803.974);
  await expect(page.locator("#uttid-000100")).toContainText("T minus 60 seconds");
  await page.locator("#uttid0000001 button").click();
  await position(page, "540-AAA", 1864.974);
  await seek(page, "000:00:00");
  await position(page, "540-AAA", 1863.974);
  await control.click();
  await expect
    .poll(() => sg.evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(1864.5);
  await page.locator("#realtimeBtn").click();
  await expect(page.locator("#realtimeBtn")).toHaveAttribute("aria-pressed", "true");
  await expect(sg).toHaveJSProperty("paused", false);
  expect(
    await page
      .locator("audio")
      .evaluateAll((nodes) => nodes.filter((a) => !(a as HTMLAudioElement).paused).length),
  ).toBe(1);
  expect(schedules).toEqual([new URL("/15/indexes/sgAudio.json", page.url()).href]);
});

test("replay cuts, rapid seeks, fallback, automatic return and gaps", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/15/?t=104:42:20&ch=15");
  await expect(page.getByTestId("mocr-audio")).toHaveAttribute("src", /T510088_CH15.mp3$/);
  await page.getByRole("button", { name: "Return to space-to-ground" }).click();
  const sg = page.getByTestId("sg-audio");
  const label = page.getByTestId("audio-source");
  const control = page.locator("#playPauseBtn");
  await seek(page, "107:31:07");
  await position(page, "626-TR3", 6402.615);
  await seek(page, "109:58:12");
  await position(page, "626-TR3", 15227.615);
  await seek(page, "110:01:02");
  await position(page, "626-AAA", 15397.615);
  await seek(page, "133:48:48");
  await position(page, "630-TR4", 15777.674);
  await seek(page, "149:40:46");
  await position(page, "574-AAA", 913.154);
  await control.click();
  await expect
    .poll(() => sg.evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThanOrEqual(1291.375);
  await control.click();
  await seek(page, "192:53:27");
  await position(page, "582-AAA", 5879.05);
  await seek(page, "192:54:00");
  await expect(sg).toHaveAttribute("src", /640-AAA.mp3$/);
  await seek(page, "192:56:34");
  await position(page, "582-AAA", 5888.9);
  await seek(page, "193:26:40");
  await position(page, "T510099_CH15", 40815.793);
  await expect(label).toContainText("CAPCOM fallback · CH15");
  await page.locator("#btn-ch15").click();
  await expect(page.getByTestId("mocr-audio")).toHaveAttribute("src", /T510099_CH15.mp3$/);
  await page.getByRole("button", { name: "Return to space-to-ground" }).click();
  await expect(label).toContainText("CAPCOM fallback · CH15");
  await control.click();
  await expect(label).toHaveText("Space-to-ground");
  await expect(sg).toHaveAttribute("src", /582-AAA.mp3$/);
  await control.click();
  await seek(page, "110:00:01");
  await expect(label).toContainText("CAPCOM fallback · CH14");
  await expect(page.locator("#btn-ch15")).toHaveAttribute("aria-pressed", "true");
  await seek(page, "247:04:56");
  await position(page, "649-AAA", 12718.389);
  await seek(page, "295:11:53");
  await position(page, "600-AAA", 5622.273);
  await seek(page, "296:59:00");
  await expect(label).toHaveText("No recording at this time");
  await expect(page.locator("audio[src]")).toHaveCount(0);
});

test("a failed reel leaves the clock running and retry rejoins current GET", async ({ page }) => {
  await page.route("**/SG_audio/*540*.mp3", (route) => route.abort());
  await page.goto("/15/?t=000:00:00");
  await page.locator("#playPauseBtn").click();
  await expect(page.getByTestId("audio-source")).toContainText("Audio unavailable");
  const get = page.locator("#missionElapsedTime");
  await expect(get).not.toHaveValue("000:00:00");
  await page.unroute("**/SG_audio/*540*.mp3");
  await page.getByRole("button", { name: "Retry audio" }).click();
  await expect
    .poll(async () => {
      const time = await page
        .getByTestId("sg-audio")
        .evaluate((a: HTMLAudioElement) => (a.paused ? -1 : a.currentTime));
      return Math.abs(time - 1863.974 - timeStrToSeconds(await get.inputValue()));
    })
    .toBeLessThan(1.25);
});

test("blocked playback offers a user gesture and preserves the mission clock", async ({ page }) => {
  await page.addInitScript(() => {
    // The muted camera can start before the soundtrack. Block only the audio gesture.
    HTMLAudioElement.prototype.play = function () {
      Reflect.deleteProperty(HTMLAudioElement.prototype, "play");
      return Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
    };
  });
  await page.goto("/15/?t=000:00:00");
  await page.locator("#playPauseBtn").click();
  await expect(page.getByTestId("audio-source")).toContainText("Playback blocked");
  await expect(page.locator("#missionElapsedTime")).not.toHaveValue("000:00:00");
  await page.getByRole("button", { name: "Enable audio" }).click();
  await expect(page.getByTestId("sg-audio")).toHaveJSProperty("paused", false);
  await expect(page.getByTestId("audio-source")).toHaveText("Space-to-ground");
});
