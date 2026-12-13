import { expect, test } from "@playwright/test";
import { timeStrToSeconds } from "../../src/shell/clock.js";

for (const [mission, start, oldTape, oldStart, newTape, newStart, flightTape, flightStart] of [
  [
    "11",
    "012:50:50",
    "T869_HR1U",
    "-04:00:03",
    "T872_HR1L",
    "012:46:44",
    "T871b_HR2U",
    "012:23:19",
  ],
  ["13", "014:33:50", "T916_HR1U", "-02:04:40", "T914_HR1L", "014:27:12", "T915_HR2U", "-01:39:08"],
] as const) {
  test(`A${mission} plays through CAPCOM tape overlap and switches to FLIGHT and back`, async ({
    page,
  }) => {
    test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires the public MP3 service");
    test.setTimeout(90000);
    await page.goto(`/${mission}/?t=${start}&ch=14`);
    const audio = page.getByTestId("mocr-audio");
    const get = page.locator("#missionElapsedTime");
    const transport = page.locator("#playPauseBtn");
    const checkPlayback = async (tape: string, channel: number, origin: string) => {
      await expect(audio).toHaveAttribute(
        "src",
        new RegExp(`${tape}_CH${String(channel)}[.]mp3$`),
        { timeout: 25000 },
      );
      await expect
        .poll(
          async () => {
            const time = await audio.evaluate((a: HTMLAudioElement) =>
              a.paused || a.seeking || a.readyState < 3 ? -1 : a.currentTime,
            );
            return Math.abs(
              time - (timeStrToSeconds(await get.inputValue()) - timeStrToSeconds(origin)),
            );
          },
          { timeout: 15000 },
        )
        .toBeLessThan(3);
      const position = await audio.evaluate((a: HTMLAudioElement) => a.currentTime);
      await expect
        .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
        .toBeGreaterThan(position + 0.5);
    };
    await expect(audio).toHaveAttribute("src", new RegExp(oldTape));
    await expect
      .poll(() => audio.evaluate((a: HTMLAudioElement) => a.readyState), { timeout: 25000 })
      .toBeGreaterThan(0);
    await transport.click();
    await checkPlayback(oldTape, 14, oldStart);
    await checkPlayback(newTape, 14, newStart);
    await page.locator("#btn-ch50").click();
    await checkPlayback(flightTape, 20, flightStart);
    await page.locator("#btn-ch14").click();
    await checkPlayback(newTape, 14, newStart);
    await transport.click();
    await expect(audio).toHaveJSProperty("paused", true);
  });
}
