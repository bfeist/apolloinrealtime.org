import { expect, test } from "@playwright/test";
import { timeStrToSeconds } from "../../src/shell/clock.js";

test("Apollo 15 desktop channel rows fit and stay still on hover", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/15/?t=251:18:54&ch=22");
  const additional = page.getByRole("region", { name: "Additional Mission Control channels" });
  const lastChannel = additional.getByRole("button", { name: "HR2 VOX", exact: true });
  await expect(lastChannel).toBeInViewport({ ratio: 1 });
  const host = page.locator("#mocrviz-host");
  expect(await host.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(0);

  const initialTop = (await additional.boundingBox())?.y;
  await additional.getByRole("button", { name: "MOCR DYN", exact: true }).hover();
  const name = page.getByTestId("mocr-channel-name");
  await expect(name).toHaveText("MOCR DYN");
  expect((await additional.boundingBox())?.y).toBe(initialTop);
  const description = page.getByTitle("Flight dynamics conference loop for FIDO, RETRO and GUIDO", {
    exact: true,
  });
  await expect(description).toHaveCSS("text-overflow", "ellipsis");
  expect(await description.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
    true,
  );
  await expect(lastChannel).toBeInViewport({ ratio: 1 });
});

test("Apollo 15 room controls cover every channel without a console marker", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/15/?t=000:00:36");
  await expect(page.locator("#photoTab")).toHaveAttribute("aria-selected", "true");
  await page.locator("#mocrTab").click();
  const additional = page.getByRole("region", { name: "Additional Mission Control channels" });
  await expect(additional).toBeVisible();

  const allIds = await page
    .getByRole("region", { name: "Mission Control channels", exact: true })
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.id.replace("btn-ch", "")));
  const roomIds = await page
    .getByTestId("mocr-console")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-channel-id")));
  const additionalIds = await additional
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-channel-id")));
  expect(additionalIds).toEqual(allIds.filter((id) => !roomIds.includes(id)));

  const channel = additional.getByRole("button", { name: "HR2 VOX", exact: true });
  await channel.click();
  await expect(channel).toBeInViewport();
  await expect(channel).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#btn-ch60")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Mission Control Audio Channel: HR2 VOX")).toBeVisible();

  await additional.getByRole("button", { name: "GUIDO-R", exact: true }).click();
  await expect(channel).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("mocr-audio")).toHaveAttribute("src", /_CH22\.mp3$/);
  await expect(page.locator("#missionElapsedTime")).toHaveValue("000:00:36");
});

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [390, 844],
] as const) {
  test("Apollo 15 journal commentary at " + String(width) + "px", async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/15/?t=000:00:00");
    await page.locator("#commentaryTab").click();
    const panel = page.locator("#commentaryWrapper");
    const current = panel.locator('[aria-current="time"]');
    await expect(current).toBeInViewport();
    await expect(current.getByRole("link", { name: "Flight Plan page 3-1" })).toHaveAttribute(
      "href",
      /fplan\/3-001.gif$/,
    );
    await expect(current.getByRole("link", { name: "(AFJ)" })).toHaveAttribute(
      "href",
      /01launch_to_earth_orbit.html#0000000$/,
    );
    const second = panel.locator('tr[data-timeid="0000000"]').nth(1);
    await page
      .context()
      .route("https://apollojournals.org/**", (route) => route.fulfill({ body: "Journal" }));
    const popup = page.waitForEvent("popup");
    await second.getByRole("link", { name: "(AFJ)" }).click();
    await (await popup).close();
    await expect(current).toContainText("Flight Plan page 3-1.");
    await page.locator("#transcriptTab").click();
    await page.locator("#searchBtn").click();
    await page.locator("#searchInputField").fill("nature of the simulation");
    await page.locator("#searchResultsTable tr").filter({ hasText: "104:39:24" }).click();
    await expect(page.locator("#commentaryTab")).toHaveAttribute("aria-selected", "true");
    await expect(current).toContainText("nature of the simulation");
    await expect(current.getByRole("link", { name: "(ALSJ)" })).toHaveAttribute(
      "href",
      /a15.landing.html#1043924$/,
    );
    await expect(current).toBeInViewport();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("104:39:24");
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await panel.getByRole("button", { name: "Seek to 104:42:48" }).first().click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("104:42:48");
    await expect(current).toContainText("rumble when we landed");
  });

  test(`Apollo 15 audio and milestones at ${String(width)}px`, async ({ page }) => {
    const missing: string[] = [];
    page.on("request", (request) => {
      if (
        /youtube|\/15\/indexes\/(?!TOCData|crewStatusData|missionStagesData|photoData|sgAudio|utteranceData|commentaryData|telemetryData|orbitData|geoData|geoCompendiumData|paperData|geoSampleMetadata)/i.test(
          request.url(),
        )
      )
        missing.push(request.url());
    });
    page.on("response", (response) => {
      if (response.url().includes("/15/indexes/") && response.status() >= 400)
        missing.push(response.url());
    });
    await page.setViewportSize({ width, height });
    await page.goto("/15/?t=000:00:00&ch=8");
    await expect(page.locator("#btn-ch8")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#transcriptTab")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#uttid0000001")).toContainText("And the clock is running.");
    await page.locator("#tocTab").click();
    await expect(page.locator("#photoTab")).toBeVisible();
    await expect(page.locator("#commentaryTab")).toBeVisible();
    await expect(page.getByTestId("mocr-timeline")).toBeVisible();
    await expect(page.locator("#historicalTime")).toHaveText("13:34:00 UTC");
    const milestones = page.locator("#tocWrapper");
    const current = milestones.locator('[aria-current="time"]');
    await expect(current).toContainText("Lift-off");
    await milestones.getByText(/find the Genesis Rock/).click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("145:42:46");
    await expect(current).toContainText("Genesis Rock");
    await expect(current).toBeInViewport();
    expect(await milestones.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await milestones.getByRole("button", { name: "Seek to 000:00:00" }).press("Enter");
    await expect(current).toContainText("Lift-off");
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
    await page.getByRole("button", { name: "Close share dialog" }).click();
    await page.locator("#transcriptTab").click();
    const contact = page.locator("#uttid1044229");
    await expect(contact).toBeInViewport();
    await expect(contact).toContainText("Irwin");
    await expect(contact).toContainText("Contact. Bam!");
    await expect(page.locator("#uttid1044247 td").last()).toHaveText(
      "No denying that. We had contact.",
    );
    await page.locator("#uttid1044235 button").click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("104:42:35");
    await page.locator("#searchBtn").click();
    await page.locator("#searchInputField").fill("the clock is running");
    await page.locator("#searchResultsTable tr").filter({ hasText: "000:00:01" }).click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("000:00:01");
    expect(missing).toEqual([]);
  });
}

test("Apollo 15 starts shared recovery timestamps at splashdown", async ({ page }) => {
  await page.goto("/15/?t=295:11:53");
  const active = page.locator("#uttid2951153");
  await expect(active).toContainText("Splashdown. Mark splashdown.");
  await expect(active).toBeInViewport();
});

test("Apollo 15 can scroll the channel transcript independently", async ({ page }) => {
  const transcript = Array.from({ length: 120 }, (_, second) => {
    const minute = Math.floor(second / 60);
    const seconds = String(second % 60).padStart(2, "0");
    return `0000${String(minute)}${seconds}|Transcript line ${String(second)}`;
  }).join("\n");
  await page.route("**/transcripts/CH15_transcript.txt", (route) =>
    route.fulfill({ contentType: "text/plain", body: transcript }),
  );
  await page.goto("/15/?t=000:00:36&ch=15");
  const active = page.locator('[data-testid="mocr-utterance"][aria-current="true"]');
  const host = page.locator("#mocrviz-host");
  const transcriptTop = () => active.locator("..").evaluate((list) => list.scrollTop);

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await active.hover();
    const before = await transcriptTop();
    const hostBefore = await host.evaluate((element) => element.scrollTop);
    await page.mouse.wheel(0, 160);
    await expect.poll(transcriptTop).toBeGreaterThan(before);
    await expect(host).toHaveJSProperty("scrollTop", hostBefore);
  }
});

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
  await page.locator("#btn-ch15").click();
  await playing("T510073_CH15", -43665.029716);
  await page.locator("#btn-ch8").click();
  await playing("T510073_CH8", -43667.33428);
  await page.locator("#tocTab").click();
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

// Synthetic GETs and captions stay in this intercepted test index.
test("Apollo 15 photo links, simultaneous frames and playback use the shared clock", async ({
  page,
}) => {
  await page.route("**/15/indexes/photoData.csv", (route) =>
    route.fulfill({
      body: [
        "0000000|AS15-82-11217a|AS15-82-11217a.jpg||Test A|Test credit",
        "0000000|AS15-82-11217|AS15-82-11217.jpg||Test B|",
        "0000001|Test-Support||Test-Support.jpg|Test C|",
        "0000002|AS15-92-12405a|AS15-92-12405a.jpg||Test D|",
      ].join("\n"),
    }),
  );
  await page.route("**/A15/images/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="650"/>',
    }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/15/?img=AS15-82-11217a");
  const image = page.getByTestId("selected-photo");
  const link = page.getByTestId("selected-photo-link");
  await expect(image).toHaveAttribute("src", /flight\/1024\/AS15-82-11217a.jpg$/);
  await expect(link).toHaveAttribute("href", /flight\/4175\/AS15-82-11217a.jpg$/);
  await expect(page.locator("#photoGallery img").first()).toHaveAttribute(
    "src",
    /flight\/100\/AS15-82-11217a.jpg$/,
  );
  await expect(page.getByTestId("photo-caption")).toHaveText("Test A");
  await expect(image).toBeInViewport({ ratio: 0.99 });
  await page.getByRole("button", { name: /View photo AS15-82-11217 at/ }).click();
  await expect(page.getByTestId("photo-caption")).toHaveText("Test B");
  await expect(page.locator("#missionElapsedTime")).toHaveValue("000:00:00");
  await page.locator("#playPauseBtn").click();
  await expect(image).toHaveAttribute("src", /supporting\/1024\/Test-Support.jpg$/);
  await expect(link).toHaveAttribute("href", /supporting\/2100\/Test-Support.jpg$/);
  await page.locator("#playPauseBtn").click();
  await page.setViewportSize({ width: 2400, height: 1800 });
  await expect(image).toHaveAttribute("src", /supporting\/2100\/Test-Support.jpg$/);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/flight/1024/AS15-92-12405a.jpg", (route) => route.fulfill({ status: 404 }));
  await page.getByRole("button", { name: /View photo AS15-92-12405a at/ }).click();
  await expect(image).toHaveAttribute("src", /flight\/4175\/AS15-92-12405a.jpg$/);
  await page.locator("#shareBtn").click();
  await expect(page.locator("#shareUrl")).toHaveValue(/15\/\?t=000:00:02&img=AS15-92-12405a$/);
});

test("Apollo 15 shows the full non-square scan and opens the native JPEG", async ({ page }) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 media");
  await page.route("**/15/indexes/photoData.csv", (route) =>
    route.fulfill({ body: "0000000|AS15-95-12877A|AS15-95-12877A.jpg||Test scan|" }),
  );
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/15/?img=AS15-95-12877A");
  const image = page.getByTestId("selected-photo");
  await expect(image).toHaveJSProperty("naturalHeight", 1024);
  await expect(image).toBeInViewport({ ratio: 0.99 });
  const ratio = await image.evaluate((img) => img.clientWidth / img.clientHeight);
  expect(Math.abs(ratio - 4100 / 4123)).toBeLessThan(0.003);
  const opened = page.waitForEvent("popup");
  await page.getByTestId("selected-photo-link").click();
  const original = (await opened).locator("img");
  await expect(original).toHaveJSProperty("naturalWidth", 4100);
  await expect(original).toHaveJSProperty("naturalHeight", 4123);
});
