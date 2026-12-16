import { expect, test } from "@playwright/test";

test("Apollo 15 links the documented bag and keeps residue metadata without a blank page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/sampledetails/15415", (route) =>
    route.fulfill({
      json: [{ BAGNUMBER: "SCB 3 196", GENERICDESCRIPTION: "Live Genesis Rock detail" }],
    }),
  );
  await page.goto("/15/?t=145:43:37");
  await page.locator("#uttid1454337").getByRole("button", { name: "196", exact: true }).click();
  const overlay = page.getByTestId("geosample-overlay");
  await expect(
    overlay.getByRole("heading", { name: "Geology Sample Information - Bag: 196" }),
  ).toBeVisible();
  const rock = overlay.getByTestId("geosample-15415");
  await expect(rock.getByTestId("geosample-details")).toContainText("Live Genesis Rock detail");
  await expect(rock.locator("img").first()).toHaveAttribute(
    "src",
    /samplecatalog\/photos\/thumbs\/S71-42953.jpg$/,
  );
  await expect(rock.getByRole("link", { name: "Lunar Sample Compendium (PDF)" })).toHaveAttribute(
    "href",
    /lsc\/15415.pdf$/,
  );
  await expect(rock.getByRole("link", { name: /Information Catalog/ })).toHaveAttribute(
    "href",
    /apollo15\/part2\/15415.pdf$/,
  );
  await expect(rock.getByText(/Published scientific papers/)).toHaveCount(1);
  const residue = overlay.getByTestId("geosample-15924");
  await expect(residue.getByTestId("geosample-details")).toContainText("Residue");
  await expect(residue.locator('a[href*="sampleinfo"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
});

test("Apollo 15 links the correct number when the crew names two bags", async ({ page }) => {
  await page.route("**/sampledetails/*", (route) => route.fulfill({ json: [] }));
  await page.goto("/15/?t=146:36:26");
  const row = page.locator("#uttid1463626");
  await row.getByRole("button", { name: "203", exact: true }).click();
  await expect(row.getByRole("button", { name: "204", exact: true })).toHaveCount(0);
  const alias = page.getByTestId("geosample-15477");
  await expect(alias).toContainText("15475,1");
  await expect(alias.getByRole("link", { name: /Information Catalog/ })).toHaveAttribute(
    "href",
    /apollo15\/part3\/15475.pdf$/,
  );
});

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [390, 844],
] as const) {
  test("Apollo 15 samples at " + String(width), async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route("**/sampledetails/*", (route) => route.fulfill({ json: [] }));
    await page.goto("/15/?t=145:42:21");
    await page.getByRole("button", { name: "Astromaterial Samples" }).click();
    const panel = page.getByRole("region", { name: "Apollo 15 samples" });
    const count = panel.getByRole("status");
    await expect(count).toHaveText("480 unique sample numbers");
    const right = page.getByTestId("right-panel");
    expect(await right.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    const search = panel.getByRole("searchbox");
    await panel.getByRole("button", { name: "Bag 196", exact: true }).click();
    const bag = panel.getByRole("table", { name: "Bag 196 contents" });
    await expect(bag.getByRole("columnheader").last()).toHaveText("Publications");
    await expect(bag.locator("tbody td:last-child")).toHaveText(["13", ""]);
    expect(await right.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await search.fill("Genesis Rock");
    await expect(count).toHaveText("1 unique sample number");
    await panel.getByRole("button", { name: "Jump to 145:43:37 for Bag 196" }).click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("145:43:37");
    await panel.getByRole("button", { name: "15415 Genesis Rock" }).click();
    await expect(panel.getByTestId("geosample-details")).toContainText("Anorthosite");
    const year = panel.getByRole("columnheader", { name: "Year" });
    await expect(year).toBeVisible();
    expect(await year.evaluate((cell) => cell.clientWidth)).toBeLessThan(60);
    expect(await right.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await panel.getByRole("button", { name: "Back to samples" }).click();
    await search.fill("15420");
    await expect(count).toHaveText("4 unique sample numbers");
    await search.fill("");
    await panel.getByRole("combobox", { name: "Spacewalk" }).selectOption("0");
    await expect(count).toHaveText("38 unique sample numbers");
    await expect(panel.getByRole("button", { name: /^Jump to/ })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "15284" })).toHaveAccessibleDescription(
      "Photos available",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}
