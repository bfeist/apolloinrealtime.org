import { expect, test } from "@playwright/test";

for (const [mission, initialTape, skippedTape, finalTape] of [
  ["11", "T869", "T872", "T874"],
  ["13", "T916", "T914", "T912"],
] as const) {
  test(`A${mission} suspends hidden Mission Control and returns at the current GET`, async ({
    page,
  }) => {
    const waveforms: string[] = [];
    await page.route(/\/audiowaveform_512\/.*\.dat$/, async (route) => {
      waveforms.push(route.request().url());
      await route.fulfill({ status: 404 });
    });
    await page.goto(`/${mission}/?t=000:00:00&ch=14`);
    const audio = page.getByTestId("mocr-audio");
    await expect(audio).toHaveAttribute("src", new RegExp(`${initialTape}_HR1U_CH14.mp3$`));
    await expect.poll(() => waveforms.some((url) => url.includes(initialTape))).toBe(true);
    await page
      .locator("#mocrviz-host")
      .getByRole("button", { name: "SEARCH", exact: true })
      .click();
    const search = page.getByRole("searchbox", { name: "Search this channel transcript" });
    await search.fill("roger");
    await page.locator("#photoTab").click();
    await expect(audio).toHaveCount(1);
    await expect(audio).toHaveJSProperty("paused", true);
    await expect(audio).toHaveJSProperty("src", "");

    // The strip still needs activity data. The hidden panel must not load the
    // intermediate tape or its waveform, even if old metadata arrives late.
    for (const time of ["016:00:00", "035:00:00"]) {
      await page.locator("#missionElapsedTime").fill(time);
      await page.locator("#GETBtn").click();
      await audio.dispatchEvent("loadedmetadata");
      await expect(audio).toHaveJSProperty("src", "");
    }

    await page.locator("#mocrTab").click();
    await expect(search).toHaveValue("roger");
    await expect(audio).toHaveAttribute("src", new RegExp(`${finalTape}_HR1U_CH14.mp3$`));
    await expect.poll(() => waveforms.some((url) => url.includes(finalTape))).toBe(true);
    expect(waveforms.some((url) => url.includes(skippedTape))).toBe(false);
    await expect(page.getByTestId("mocr-timeline")).toHaveAttribute(
      "data-current-seconds",
      "126000.000",
    );
  });
}
