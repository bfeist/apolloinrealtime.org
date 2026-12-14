import { expect, test } from "@playwright/test";
import { timeStrToSeconds } from "../../src/shell/clock.js";

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [390, 844],
] as const) {
  test(`Apollo 15 audio and milestones at ${String(width)}px`, async ({ page }) => {
    const missing: string[] = [];
    page.on("request", (request) => {
      if (
        /youtube|\/15\/indexes\/(?!TOCData|crewStatusData|missionStagesData)/i.test(request.url())
      )
        missing.push(request.url());
    });
    await page.setViewportSize({ width, height });
    await page.goto("/15/?t=000:00:00&ch=8");
    await expect(page.locator("#btn-ch8")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#tocTab")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#photoTab, #transcriptTab, #commentaryTab")).toHaveCount(0);
    await expect(page.getByTestId("mocr-timeline")).toBeVisible();
    await expect(page.locator("#historicalTime")).toHaveText("13:34:00 UTC");
    await page.locator("#btn-ch50").click();
    await expect(page.getByTestId("mocr-status")).toContainText("No audio recording");
    await page.locator("#btn-ch15").click();
    await page.getByText("Landing at Hadley", { exact: true }).click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("104:42:29");
    await expect(page.locator("#dashMissionStage")).toHaveText("Lunar Surface");
    await expect(page.getByTestId("mocr-audio")).toHaveAttribute("src", /T510088_CH15\.mp3$/);
    await page.locator("#shareBtn").click();
    await expect(page.locator("#shareUrl")).toHaveValue(/15\/\?t=104:42:29&ch=15$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    expect(missing).toEqual([]);
  });
}

test("Apollo 15 About shows the tape archive and the complete transcript download", async ({
  page,
}) => {
  await page.goto("/15/?t=104:42:29&ch=15");
  await page.getByRole("button", { name: "ABOUT", exact: true }).click();
  const about = page.getByTestId("mocr-about");
  await expect(about).toContainText("7,346,212 utterances");
  await expect(about).toContainText("29 of 58");
  await expect(about).toContainText("510-074 · GET -12:07:47 to 004:28:40");
  await expect(about).toContainText("510-096 · GET 162:17:34 to 178:45:08");
  for (const recorder of ["HR1", "HR2"]) {
    await expect(
      about.getByRole("img", { name: new RegExp("Box label for Apollo 15 " + recorder) }),
    ).toHaveCount(1);
    await expect(
      about.getByRole("img", { name: new RegExp("Track assignments for Apollo 15 " + recorder) }),
    ).toHaveCount(1);
  }
  const photos = about.getByRole("img");
  await expect(photos).toHaveCount(6);
  for (const photo of await photos.all()) {
    await photo.scrollIntoViewIfNeeded();
    await expect
      .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
  }
  const download = about.getByRole("link", { name: /Download all 58/ });
  await expect(download).toHaveAttribute(
    "href",
    /A15\/MOCR_audio\/transcripts\/A15_allChannelsTranscript.zip$/,
  );
  if (process.env.AIRT_LIVE_MEDIA) {
    const url = await download.evaluate((link: HTMLAnchorElement) => link.href);
    const response = await page.request.get(url, { headers: { Range: "bytes=0-3" } });
    expect(response.status()).toBe(206);
    expect(await response.body()).toEqual(Buffer.from([80, 75, 3, 4]));
  }
});

test("Apollo 15 streams the selected tape at GET and seeks from the channel transcript", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 media");
  test.setTimeout(90000);
  await page.goto("/15/");
  await page.locator('[data-enter="launch"]').click();
  const audio = page.getByTestId("mocr-audio");
  const get = page.locator("#missionElapsedTime");
  const playing = async (file: string, origin: number) => {
    await expect(audio).toHaveAttribute("src", new RegExp(file + "[.]mp3$"));
    await expect
      .poll(
        async () => {
          const position = await audio.evaluate((el: HTMLAudioElement) =>
            el.paused || el.seeking || el.readyState < 3 ? -1 : el.currentTime,
          );
          return Math.abs(position + origin - timeStrToSeconds(await get.inputValue()));
        },
        { timeout: 15000 },
      )
      .toBeLessThan(3);
    const position = await audio.evaluate((el: HTMLAudioElement) => el.currentTime);
    await expect
      .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
      .toBeGreaterThan(position + 0.5);
  };
  await playing("T510073_CH15", -43665.029716);
  await page.locator("#btn-ch8").click();
  await playing("T510073_CH8", -43667.33428);
  await page.locator("#btn-ch15").click();
  await page.getByText("Landing at Hadley", { exact: true }).click();
  await playing("T510088_CH15", 367237.093541);
  await expect(page.getByTestId("mocr-utterance").filter({ hasText: "104:42:28" })).toContainText(
    "Contact.",
  );
  await page.locator("#playPauseBtn").click();
  await expect(audio).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "SEARCH", exact: true }).click();
  await page.getByRole("searchbox").fill("the clock is moving");
  await page.getByTestId("mocr-utterance").filter({ hasText: "000:00:01" }).click();
  await expect(get).toHaveValue("000:00:01");
  await expect(page.locator("#btn-ch15")).toHaveAttribute("data-speaking", "true");
});
