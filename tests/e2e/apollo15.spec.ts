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
