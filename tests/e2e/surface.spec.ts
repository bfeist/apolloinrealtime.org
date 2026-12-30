import { expect, test } from "@playwright/test";
import {
  computeLayout,
  tier1SecondsToX,
  tier2SecondsToX,
} from "../../src/engines/navigator/layout.js";
import { a15Config } from "../../src/missions/15.config.js";
import { timeStrToSeconds } from "../../src/shell/clock.js";

for (const [mission, from, eva, start, width, height] of [
  ["11", "150:00:00", "", "109:19:18", 390, 844],
  ["15", "100:00:00", " 1", "119:39:17", 1024, 768],
  ["15", "130:00:00", " 2", "142:14:48", 390, 844],
  ["15", "200:00:00", " 3", "163:18:14", 1440, 900],
] as const) {
  test(`Apollo ${mission} jumps from ${from} to EVA${eva}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/${mission}/?t=${from}&view=surface`);
    const jumps = page.getByRole("button", { name: /^Jump to beginning of EVA/i });
    await expect(jumps).toHaveCount(mission === "11" ? 1 : 3);
    for (const jump of await jumps.all()) await expect(jump).toBeInViewport({ ratio: 1 });
    await page
      .getByRole("button", { name: new RegExp(`^Jump to beginning of EVA${eva}$`, "i") })
      .click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue(start);
    await expect(page.locator("#surfaceTab")).toHaveAttribute("aria-selected", "true");
    await expect(jumps).toHaveCount(0);
  });
}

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
  await expect(surface.getByRole("button")).toHaveCount(3);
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
  await expect(surface.getByRole("button", { name: "Photo mode" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(surface.getByRole("button")).toHaveCount(4);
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
  await expect(terrain).toHaveAccessibleDescription("Scott, Irwin, Rover, Falcon");
  for (let i = 0; i < 3; i++) await terrain.press("Enter");
  await expect(terrain).toHaveAccessibleName(/Following Irwin/);
  await seek("146:20:00");
  await expect(terrain).toHaveAccessibleDescription("Rover, Falcon");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await seek("146:37:51");
  await expect(terrain).toHaveAccessibleName(/Following Irwin/);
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

test("surface photo positions follow GET and support calibrated views across all walks", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 terrain");
  test.setTimeout(110000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/15/?t=145:28:11&view=surface");
  const get = page.locator("#missionElapsedTime");
  const cameras = page.getByRole("button", { name: "Photo markers" });
  const selector = page.getByRole("combobox", { name: "Estimated photo field of view" });
  const seek = async (stamp: string) => {
    await get.fill(stamp);
    await get.press("Enter");
  };
  const enter = page.getByRole("button", { name: "Camera view" });
  await expect(cameras).toHaveText("Photo markers", { timeout: 30000 });
  await expect(selector).toHaveCount(0);
  await expect(enter).toHaveCount(0);
  await seek("145:28:41");
  await page.getByLabel(/^3D lunar terrain/).scrollIntoViewIfNeeded();
  await expect(selector).toHaveCount(0);
  await expect(enter).toBeVisible();
  await cameras.click();
  await expect(enter).toHaveCount(0);
  await expect(cameras).toHaveAttribute("aria-pressed", "false");
  await cameras.click();
  const opacity = page.getByRole("slider", { name: "Photo opacity" });
  const terrain = page.getByLabel(/^3D lunar terrain/);
  await expect(enter).toBeInViewport({ ratio: 1 });
  await enter.click();
  await expect(terrain).toHaveAccessibleName(/Irwin for AS15-90-12209/);
  await expect(opacity).toBeInViewport({ ratio: 1, timeout: 15000 });
  await page.getByRole("button", { name: "Terrain", exact: true }).click();
  await expect(opacity).toHaveValue("0");
  await opacity.press("ArrowRight");
  await expect(opacity).toHaveValue("1");
  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await expect(opacity).toHaveValue("100");
  await terrain.press("ArrowLeft");
  await page.getByRole("button", { name: "Recenter photo" }).click();
  await page.getByRole("button", { name: "Previous surface photo" }).click();
  await expect(terrain).toHaveAccessibleName(/Irwin for AS15-90-12208/);
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await expect(get).toHaveValue("145:28:41");
  await opacity.press("Escape");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(selector).toHaveCount(0);
  await enter.click();
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await seek("145:28:11");
  await expect(opacity).toHaveCount(0);
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(cameras).toHaveText("Photo markers");
  await expect(selector).toHaveCount(0);
  await seek("122:13:40");
  await expect(cameras).toHaveCount(0);
  await seek("122:13:41");
  await expect(cameras).toBeVisible();
  await seek("164:26:51");
  await expect(enter).toHaveAttribute("title", /AS15-82-11062/);
  await seek("106:59:00");
  await expect(terrain).toHaveAccessibleName(/Following Falcon/);
  await expect(cameras).toBeVisible();
  await seek("107:31:57");
  await expect(cameras).toBeVisible();
  await seek("169:37:47");
  await expect(cameras).toBeVisible();
  await expect(terrain).toHaveAccessibleDescription("Falcon");
});

test("Photo mode follows playback, seeks between scans and waits overhead in gaps", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 terrain");
  test.setTimeout(150000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/15/?t=122:15:00&view=surface");
  const mode = page.getByRole("button", { name: "Photo mode" });
  const terrain = page.getByLabel(/^3D lunar terrain/);
  const get = page.locator("#missionElapsedTime");
  const previous = page.getByRole("button", { name: "Previous surface photo" });
  const next = page.getByRole("button", { name: "Next surface photo" });
  const opacity = page.getByRole("slider", { name: "Photo opacity" });
  await expect(mode).toHaveAttribute("aria-pressed", "false", { timeout: 30000 });
  await mode.click();
  await expect(terrain).toHaveAccessibleName(/camera position of Irwin for AS15-85-11415/);
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await expect(next).toContainText("00:25");
  await get.fill("145:28:37");
  await get.press("Enter");
  await expect(terrain).toHaveAccessibleName(/AS15-90-12207/);
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await expect(get).toHaveValue("145:28:37");
  await page.locator("#playPauseBtn").click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12208|AS15-90-12209/, { timeout: 10000 });
  await page.locator("#playPauseBtn").click();
  await get.fill("145:28:41");
  await get.press("Enter");
  await next.click();
  await expect(get).toHaveValue("145:28:45");
  const scan = page.getByRole("img", { name: /Surface photograph/ });
  await expect(terrain).toHaveAccessibleName(/camera position of Irwin for AS15-90-12210/);
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await expect(scan).toHaveCount(0);
  await previous.click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12209/);
  await expect(scan).toHaveCount(0);
  await get.fill("145:15:16");
  await get.press("Enter");
  await expect(scan).toHaveAttribute("src", /1024\/AS15-86-11658\.jpg$/, { timeout: 15000 });
  await expect(page.getByText("Scott · Direction unknown")).toBeVisible();
  await expect(terrain).toHaveAccessibleName(/photo location of Scott for AS15-86-11658/);
  await expect(opacity).toHaveCount(0);
  const enlarge = page.getByRole("button", { name: "Enlarge surface photo" });
  const reset = page.getByRole("button", { name: "Reset photo size" });
  const width = () => scan.evaluate((img) => img.clientWidth);
  const small = await width();
  expect(small).toBeLessThanOrEqual(360);
  await enlarge.click();
  await expect.poll(width).toBeGreaterThan(small);
  await reset.click();
  await expect.poll(width).toBe(small);
  const handle = await enlarge.boundingBox();
  if (!handle) throw new Error("Missing photo resize handle");
  await page.mouse.move(handle.x + 10, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x - 35, handle.y + 35, { steps: 4 });
  await page.mouse.up();
  await expect.poll(width).toBeGreaterThan(small + 25);
  await reset.click();
  await get.fill("145:29:37");
  await get.press("Enter");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(scan).toHaveCount(0);
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Next 145:34:35")).toBeVisible();
  await previous.click();
  await expect(get).toHaveValue("145:29:29");
  await expect(terrain).toHaveAccessibleName(/camera position of Irwin for AS15-90-12222/);
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await get.fill("145:29:11");
  await get.press("Enter");
  await next.click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12218/);
  await expect(get).toHaveValue("145:29:14");
  await expect(opacity).toBeVisible({ timeout: 15000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await terrain.scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport({ ratio: 1 });
  await next.click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12219/);
  await terrain.press("Escape");
  await expect(mode).toHaveAttribute("aria-pressed", "false");
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await expect(get).toHaveValue("145:29:18");
  await mode.click();
  await get.fill("164:03:40");
  await get.press("Enter");
  await expect(scan).toHaveAccessibleName(/AS15-88-11867/, { timeout: 15000 });
  await expect(page.getByText("Irwin · Location unknown")).toBeVisible();
  await terrain.scrollIntoViewIfNeeded();
  await expect(enlarge).toBeInViewport({ ratio: 1 });
  await expect(scan).toBeInViewport({ ratio: 1 });
  await expect(terrain).toHaveAccessibleName(/Following Rover/);
  await next.click();
  await expect(get).toHaveValue("164:03:40");
  await expect(scan).toHaveAccessibleName(/AS15-88-11868/, { timeout: 15000 });
  await expect(scan).toBeInViewport({ ratio: 1 });
  await get.fill("130:00:00");
  await get.press("Enter");
  await expect(mode).toHaveAttribute("aria-pressed", "true");
  await expect(terrain).toHaveAccessibleName(/Following Falcon/);
  await expect(opacity).toHaveCount(0);
  await get.fill("107:31:57");
  await get.press("Enter");
  await expect(terrain).toHaveAccessibleName(/AS15-85-11383/);
  await next.click();
  await expect(get).toHaveValue("107:31:57");
  await expect(terrain).toHaveAccessibleName(/AS15-85-11384/);
  await mode.click();
  await expect(terrain).toHaveAccessibleName(/Following Falcon/);
});

test("Station 6a photo steps and timers follow both directions and the clipped stereo pair", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires staged or published Apollo 15 terrain");
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/15/?t=145:09:54&view=surface");
  const mode = page.getByRole("button", { name: "Photo mode" });
  const previous = page.getByRole("button", { name: "Previous surface photo" });
  const next = page.getByRole("button", { name: "Next surface photo" });
  const terrain = page.getByLabel(/^3D lunar terrain/);
  const get = page.locator("#missionElapsedTime");
  await mode.click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12195/);
  await expect(previous).toContainText("00:36");
  await expect(next).toContainText("00:36");
  await next.click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12196/);
  await previous.click();
  await expect(terrain).toHaveAccessibleName(/AS15-90-12195/);
  await get.fill("145:12:20");
  await get.press("Enter");
  await expect(terrain).toHaveAccessibleName(/camera position of Irwin for AS15-90-12199/);
  const slider = page.getByRole("slider", { name: "Photo opacity" });
  await expect(slider).toBeVisible({ timeout: 15000 });
  await expect(next).toContainText("00:10");
  await next.click();
  await expect(terrain).toHaveAccessibleName(/camera position of Irwin for AS15-90-12200/);
  await expect(slider).toBeVisible({ timeout: 15000 });
  await expect(previous).toContainText("00:10");
  await expect(next).toHaveAttribute("title", /AS15-86-11658/);
  await expect(next).toContainText("02:46");
  await page.locator("#playPauseBtn").click();
  await expect(next).not.toContainText("02:46");
  await page.locator("#playPauseBtn").click();
  await expect(previous).not.toContainText("00:10");
  await page.setViewportSize({ width: 390, height: 844 });
  await terrain.scrollIntoViewIfNeeded();
  await expect(previous).toBeInViewport({ ratio: 1 });
  await expect(next).toBeInViewport({ ratio: 1 });
});
