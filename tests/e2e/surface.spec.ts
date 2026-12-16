import { expect, test } from "@playwright/test";
import {
  computeLayout,
  tier1SecondsToX,
  tier2SecondsToX,
} from "../../src/engines/navigator/layout.js";
import { a15Config } from "../../src/missions/15.config.js";
import { timeStrToSeconds } from "../../src/shell/clock.js";

test("timeline hover previews the rover without seeking or pausing the mission", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 terrain");
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/15/?t=122:17:00&view=surface");
  const terrain = page.getByLabel(/^3D lunar terrain/);
  const get = page.locator("#missionElapsedTime");
  await expect(terrain).toHaveAccessibleDescription("Scott, Irwin, Rover, Falcon", {
    timeout: 30000,
  });
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  // Scott's red marker at Elbow Crater in the default orbit at 1440 × 900.
  const scott = { x: 276, y: 419 };
  await expect
    .poll(
      async () => {
        await terrain.hover({ position: scott });
        return terrain.evaluate((el) => getComputedStyle(el).cursor);
      },
      { timeout: 15000 },
    )
    .toBe("pointer");
  await terrain.click({ position: scott });
  await expect(terrain).toHaveAccessibleName(/Following Scott/);
  const bounds = await page.locator("#navCanvas").boundingBox();
  if (!bounds) throw new Error("Missing navigator");
  const layout = computeLayout({ ...a15Config, width: bounds.width, height: bounds.height });
  const middleStart =
    timeStrToSeconds("122:17:00") - layout.totalSpanSeconds / layout.zoomFactor / 2;
  const driveX = tier2SecondsToX(layout, timeStrToSeconds("121:56:00"), middleStart);
  await page.mouse.move(bounds.x + driveX, bounds.y + layout.tier2.top + 5);
  await expect(terrain).toHaveAccessibleDescription("Rover, Falcon");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(get).toHaveValue("122:17:00");
  await page.mouse.move(
    bounds.x + tier1SecondsToX(layout, timeStrToSeconds("130:00:00")),
    bounds.y + 5,
  );
  await expect(page.getByText("No moonwalk in progress at this time.")).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(terrain).toBeVisible();
  await expect(terrain).toHaveAccessibleDescription("Scott, Irwin, Rover, Falcon");
  await expect(terrain).toHaveAccessibleName(/Following Scott/);
  await terrain.press("Enter");
  await expect(terrain).toHaveAccessibleName(/Following Irwin/);
  await terrain.press("Escape");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(get).toHaveValue("122:17:00");

  await page.locator("#playPauseBtn").click();
  await page.mouse.move(bounds.x + driveX, bounds.y + layout.tier2.top + 5);
  await expect(terrain).toHaveAccessibleDescription("Rover, Falcon");
  await expect(get).not.toHaveValue("122:17:00");
  await expect(get).toHaveValue(/^122:17:/);
  await page.mouse.move(0, 0);
  await expect(terrain).toHaveAccessibleDescription("Scott, Irwin, Rover, Falcon");
  await expect(page.locator("#playPauseBtn")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#playPauseBtn").click();
  await expect(page.locator("#playPauseBtn")).toHaveAttribute("aria-pressed", "false");
});

test("a shared surface link keeps the audio channel and fits the phone screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/15/?t=130:00:00&ch=22&view=surface");
  await expect(page.locator("#surfaceTab")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("No moonwalk in progress at this time.")).toBeInViewport();
  const surface = page.getByRole("region", { name: "Hadley–Apennine" });
  await expect(surface.getByRole("button")).toHaveCount(0);
  await expect(surface.getByRole("navigation")).toHaveCount(0);
  await page.locator("#shareBtn").click();
  await expect(page.locator("#shareUrl")).toHaveValue(/15\/?\?t=130:00:00&ch=22&view=surface$/);
});

test("Apollo 15 surface follows the shared GET across moonwalks and gaps", async ({ page }) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 terrain");
  test.setTimeout(90000);
  await page.goto("/15/?t=000:00:00");
  const surface = page.getByRole("region", { name: "Hadley–Apennine" });
  const get = page.locator("#missionElapsedTime");
  const seek = async (time: string) => {
    await get.fill(time);
    await get.press("Enter");
  };
  await page.locator("#surfaceTab").click();
  await expect(page.getByText("The crew has not landed yet.")).toBeVisible();
  const models = ["falcon", "rover"].map((name) =>
    page.waitForResponse((r) => r.url().endsWith("/15/models/" + name + ".glb") && r.ok()),
  );
  const detail = page.waitForResponse(
    (r) => r.url().includes("/surface/detail/") && r.url().endsWith(".jpg") && r.ok(),
  );
  await seek("119:55:49");
  const terrain = surface.getByLabel(/^3D lunar terrain/);
  await expect(terrain).toBeVisible({ timeout: 30000 });
  // The initial low-angle view must request detailed imagery without any tilt or zoom.
  await Promise.all([detail, ...models]);
  await expect(terrain).toHaveAccessibleDescription("Scott, Falcon");
  await expect(terrain).toHaveAccessibleName(/Following Falcon/);
  await expect(surface.getByRole("heading")).toHaveCount(0);
  await expect(surface.getByRole("button")).toHaveCount(3);
  await expect(surface.getByRole("link")).toHaveCount(0);
  await expect(surface.getByText(/Reconstructed positions|m from Falcon/)).toHaveCount(0);
  await seek("121:56:00");
  await expect(terrain).toHaveAccessibleDescription("Rover, Falcon");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await terrain.press("Enter");
  await expect(terrain).toHaveAccessibleName(/Following Falcon/);
  await seek("122:17:00");
  await expect(terrain).toHaveAccessibleDescription("Scott, Irwin, Rover, Falcon");
  await expect(terrain).toHaveAccessibleName(/Following Falcon/);
  await terrain.press("ArrowDown");
  await terrain.press("ArrowLeft");
  await surface.getByRole("button", { name: "Zoom in" }).click();
  for (let i = 0; i < 6; i++) await terrain.press("ArrowUp");
  await surface.getByRole("button", { name: "Zoom out" }).click();
  await surface.getByRole("button", { name: "Reset view" }).click();
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(get).toHaveValue("122:17:00");
  await seek("130:00:00");
  await expect(page.getByText("No moonwalk in progress at this time.")).toBeVisible();
  await expect(terrain).toHaveCount(0);
  await seek("145:42:46");
  await expect(terrain).toHaveAccessibleDescription("Scott, Rover, Falcon");
  await seek("165:30:00");
  await expect(terrain).toHaveAccessibleDescription("Scott, Irwin, Rover, Falcon");
  await seek("200:00:00");
  await expect(page.getByText("The crew has left the lunar surface.")).toBeVisible();
});

test("Apollo 11 follows the walking EVA with no rover", async ({ page }) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 11 terrain");
  test.setTimeout(60000);
  await page.setViewportSize({ width: 1024, height: 768 });
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/11/?t=109:24:18&view=surface");
  const surface = page.getByRole("region", { name: "Tranquility Base" });
  const terrain = surface.getByLabel(/^3D lunar terrain/);
  await expect(terrain).toHaveAccessibleDescription("Armstrong, Eagle", { timeout: 30000 });
  await expect(terrain).toHaveAccessibleName(/Following Armstrong/);
  await expect(surface.getByText(/unavailable/i)).toHaveCount(0);
  expect(requests.some((url) => url.endsWith("/small.i16.gz"))).toBe(true);
  const get = page.locator("#missionElapsedTime");
  await get.fill("110:00:00");
  await get.press("Enter");
  await expect(terrain).toHaveAccessibleDescription("Armstrong, Aldrin, Eagle");
  await terrain.press("Enter");
  await expect(terrain).toHaveAccessibleName(/Following Aldrin/);
  await terrain.press("Enter");
  await expect(terrain).toHaveAccessibleName(/Following Eagle/);
  await surface.getByRole("button", { name: "Reset view" }).click();
  await expect(terrain).toHaveAccessibleName(/Following Armstrong/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(terrain).toBeInViewport();
  await expect(page.locator("#surfaceTab")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await get.fill("112:00:00");
  await get.press("Enter");
  await expect(surface.getByText("No moonwalk in progress at this time.")).toBeVisible();
  expect(requests.filter((url) => /rover\.(json|glb)/.test(url))).toEqual([]);
});

test("Apollo 17 leaves the surface viewer disabled even on direct links", async ({ page }) => {
  await page.goto("/17/?t=146:13:35&view=surface");
  await expect(page.locator("#photoTab")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#surfaceTab")).toHaveCount(0);
});
