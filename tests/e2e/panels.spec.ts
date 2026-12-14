import { expect, test } from "@playwright/test";
import { secondsToTimeId } from "../../src/shell/clock.js";

const slowPhotos = [
  {
    mission: "11",
    page: "/11/?img=AS11-40-5874",
    image: "https://media.apolloinrealtime.org/A11/images/NASA_photos/AS11-40-5874HR.jpg",
  },
  {
    mission: "13",
    page: "/13/?img=AS13-62-8880",
    image: "https://media.apolloinrealtime.org/A13/images/lpi_mirror/medium/AS13/62/8880.jpg",
  },
  {
    mission: "17",
    page: "/17/?t=118:23:37",
    image: "https://media.apolloinrealtime.org/A17/images/flight/1024/AS17-134-20377.jpg",
  },
];

for (const photo of slowPhotos) {
  for (const width of [1440, 390]) {
    test(`A${photo.mission} photo link stays usable while loading at ${String(width)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      let releaseImage: () => void = () => undefined;
      const ready = new Promise<void>((resolve) => {
        releaseImage = resolve;
      });
      await page.route(photo.image, async (route) => {
        await ready;
        await route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200"/>',
        });
      });
      try {
        await page.goto(photo.page, { waitUntil: "domcontentloaded" });
        const link = page.getByTestId("selected-photo-link");
        const image = page.getByTestId("selected-photo");
        await expect(image).toHaveAttribute("src", photo.image);
        expect(await image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(0);
        await expect(link).toBeVisible();
        await link.click({ trial: true });
        releaseImage();
        await expect
          .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
          .toBe(800);
        await expect(image).toBeVisible();
      } finally {
        releaseImage();
      }
    });
  }
}

test("Apollo 17 switches photo sizes with the panel and keeps the original link", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/17/?t=118:23:37", { waitUntil: "domcontentloaded" });
  const image = page.getByTestId("selected-photo");
  const link = page.getByTestId("selected-photo-link");
  const original = /\/4175\/AS17-134-20377.jpg$/;
  const preview = /\/1024\/AS17-134-20377.jpg$/;
  await expect(image).toHaveAttribute("src", preview);
  await expect(link).toHaveAttribute("href", original);
  await page.setViewportSize({ width: 2400, height: 1800 });
  await expect(image).toHaveAttribute("src", original);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(image).toHaveAttribute("src", preview);
});

test("Apollo 17 falls back to the original if the preview is missing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let requested = false;
  await page.route("**/flight/1024/AS17-134-20377.jpg", async (route) => {
    requested = true;
    await route.fulfill({ status: 404 });
  });
  await page.goto("/17/?t=118:23:37", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("selected-photo")).toHaveAttribute(
    "src",
    /\/4175\/AS17-134-20377\.jpg$/,
  );
  expect(requested).toBe(true);
});

for (const mission of ["11", "13"]) {
  test(`A${mission} Mission Control follows GET when seeking and reopening`, async ({ page }) => {
    const transcript = Array.from(
      { length: 200 },
      (_, index) => `${secondsToTimeId(index * 60)}|Recorded transcript line ${String(index)}`,
    ).join("\n");
    await page.route(/\/MOCR_audio\/transcripts\/CH14_transcript\.txt$/, (route) =>
      route.fulfill({ body: transcript, contentType: "text/plain" }),
    );
    await page.goto(`/${mission}/?t=001:00:00&ch=14`);

    const get = page.locator("#missionElapsedTime");
    const assertActiveRow = async (index: number) => {
      const row = page.locator('[data-testid="mocr-utterance"][aria-current="true"]');
      await expect(row).toHaveAttribute("data-index", String(index));
      await expect(row).toBeInViewport();
    };
    await get.fill("001:01:00");
    await page.getByRole("button", { name: "GO", exact: true }).click();
    await assertActiveRow(61);

    await page.getByRole("button", { name: "Photography", exact: true }).click();
    await get.fill("002:00:00");
    await page.getByRole("button", { name: "GO", exact: true }).click();
    await page.locator("#btn-ch14").click();
    await assertActiveRow(120);
  });
}
