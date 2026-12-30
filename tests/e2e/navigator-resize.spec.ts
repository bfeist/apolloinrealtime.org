import { expect, test } from "@playwright/test";
import { missionConfigs } from "../../src/missions/index.js";
import { timeStrToSeconds } from "../../src/shell/clock.js";

test("Apollo 15 keeps the paused timeline visible when video coverage arrives late", async ({
  page,
}) => {
  const canvas = page.locator("#navCanvas");
  const hasDrawing = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext("2d");
      return context?.getImageData(0, 0, element.width, element.height).data.some(Boolean);
    });
  const start = timeStrToSeconds("122:38:51");
  await page.route("**/A15/video/test.mp4", (route) => route.abort());
  await page.route("**/A15/video/videoClips.json", async (route) => {
    await expect.poll(hasDrawing).toBe(true);
    await route.fulfill({
      json: {
        version: 1,
        baseUrl: "./",
        clips: [
          {
            id: "test",
            title: "Surface film",
            file: "test.mp4",
            start,
            end: start + 10,
            duration: 10,
            rate: 1,
            offset: 0,
          },
        ],
      },
    });
  });
  await page.goto("/15/?t=122:38:51&view=surface");
  await expect(page.getByLabel("Surface film", { exact: true })).toBeAttached();
  // Let queued Paper.js updates run without a mouse move or playback tick.
  await page.evaluate(async () => {
    const nextFrame = () => new Promise<number>(requestAnimationFrame);
    await nextFrame();
    await nextFrame();
  });
  await expect(page.locator("#missionElapsedTime")).toHaveValue("122:38:51");
  expect(await hasDrawing()).toBe(true);
});

for (const config of missionConfigs) {
  test(`${config.name} navigator resizes its drawing and preserves accurate GET clicks`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${config.id}/?t=000:00:00`);
    const canvas = page.locator("#navCanvas");
    await expect(page.locator("#missionElapsedTime")).toHaveValue("000:00:00");

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await expect
        .poll(() =>
          canvas.evaluate((element: HTMLCanvasElement) => {
            const bounds = element.getBoundingClientRect();
            const paper = (window as unknown as { paper?: PaperScopeLike }).paper;
            if (!paper?.view) return Number.POSITIVE_INFINITY;
            return Math.max(
              Math.abs(paper.view.size.width - bounds.width),
              Math.abs(paper.view.size.height - bounds.height),
              Math.abs(element.width / devicePixelRatio - bounds.width),
              Math.abs(element.height / devicePixelRatio - bounds.height),
            );
          }),
        )
        .toBeLessThanOrEqual(1);

      const bounds = await canvas.boundingBox();
      if (!bounds) throw new Error("Navigator canvas is not visible");
      // Use the actual integer browser coordinate to avoid a rounding error
      // of hundreds of GET seconds per pixel on narrow whole-mission tiers.
      const clickX = Math.round(bounds.x + bounds.width * 0.6);
      const localX = clickX - bounds.x;
      const expectedGet =
        -config.countdownSeconds +
        ((localX - bounds.width * 0.03) / (bounds.width * 0.94)) *
          (config.countdownSeconds + config.missionDurationSeconds);
      await page.mouse.click(clickX, Math.round(bounds.y + 5));
      await expect
        .poll(async () =>
          Math.abs(
            timeStrToSeconds(await page.locator("#missionElapsedTime").inputValue()) - expectedGet,
          ),
        )
        .toBeLessThan(2);
    }
  });
}

test("navigator clears its hover preview when the pointer leaves the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/13/?t=055:54:53");
  const canvas = page.locator("#navCanvas");
  await expect(canvas).toBeVisible();
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const bounds = element.getBoundingClientRect();
        const paper = (window as unknown as { paper?: PaperScopeLike }).paper;
        if (!paper?.view) return Number.POSITIVE_INFINITY;
        return Math.max(
          Math.abs(paper.view.size.width - bounds.width),
          Math.abs(paper.view.size.height - bounds.height),
          Math.abs(element.width / devicePixelRatio - bounds.width),
          Math.abs(element.height / devicePixelRatio - bounds.height),
        );
      }),
    )
    .toBeLessThanOrEqual(1);
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error("Navigator canvas is not visible");

  const navCursorChildren = () =>
    page.evaluate(() => {
      const paper = (
        window as unknown as {
          paper?: {
            project?: { activeLayer?: { children?: { children?: unknown[] }[] } };
          };
        }
      ).paper;
      return paper?.project?.activeLayer?.children?.[6]?.children?.length ?? -1;
    });

  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + 5);
  await expect.poll(navCursorChildren).toBeGreaterThan(0);

  // The navigator sits against the top of the page, so a user can leave it
  // directly into the browser chrome without entering another page element.
  await page.mouse.move(bounds.x + bounds.width * 0.7, -1);
  await expect.poll(navCursorChildren).toBe(0);
});
