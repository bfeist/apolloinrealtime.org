import { expect, test } from "@playwright/test";

const sampleDetails: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  "72260": {
    SAMPLETYPE: "Soil",
    SAMPLESUBTYPE: "Unsieved",
    BAGNUMBER: null,
    STATION: "2",
    ORIGINALWEIGHT: 100.6,
    LANDMARK: null,
    PRISTINITY: 99.6,
    PRISTINITYDATE: "August, 15 2007 00:00:00",
    GENERICDESCRIPTION: "Fines, Unsieved",
  },
  "72261": { SAMPLETYPE: "Soil", SAMPLESUBTYPE: "<1 mm", STATION: "2" },
  "72262": { SAMPLETYPE: "Soil", SAMPLESUBTYPE: "1-2 mm", STATION: "2" },
  "72263": { SAMPLETYPE: "Soil", SAMPLESUBTYPE: "2-4 mm", STATION: "2" },
  "72264": { SAMPLETYPE: "Soil", SAMPLESUBTYPE: "4-10 mm", STATION: "2" },
};

test("Apollo 17 transcript bag links open the legacy geology overlay", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(
    /curator\.jsc\.nasa\.gov\/rest\/lunarapi\/samples\/sampledetails\/(\d+)$/,
    (route) => {
      const sample = /sampledetails\/(\d+)$/.exec(route.request().url())?.[1] ?? "";
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify([sampleDetails[sample] ?? {}]),
      });
    },
  );
  await page.goto("/17/?t=143:06:02");

  const bagLink = page.locator("#uttid1430602").getByRole("button", { name: "498", exact: true });
  await expect(bagLink).toBeVisible();
  await bagLink.click();

  const overlay = page.getByTestId("geosample-overlay");
  await expect(overlay).toBeVisible();
  await expect(
    overlay.getByRole("heading", { name: "Geology Sample Information - Bag: 498" }),
  ).toBeVisible();
  await expect(overlay.locator('[data-testid^="geosample-7"]')).toHaveCount(5);
  await expect(overlay.getByText("Sample Information", { exact: true })).toHaveCount(5);
  await expect(overlay.locator('a[href*="moondb.org"]')).toHaveCount(0);
  await expect(overlay.getByText("MoonDB", { exact: true })).toHaveCount(0);
  await expect(
    overlay.getByTestId("geosample-72260").getByTestId("geosample-details"),
  ).toContainText("Fines, Unsieved");
  await expect(
    overlay.getByRole("link", { name: "Lunar Sample Curation Info" }).first(),
  ).toHaveAttribute("href", /sample=72260$/);

  await expect
    .poll(() =>
      overlay
        .locator("div")
        .first()
        .evaluate((element) => element.scrollHeight > element.clientHeight),
    )
    .toBe(true);

  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
  await expect(page.locator("#photodiv")).toBeVisible();
});

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [390, 844],
] as const) {
  test("Apollo 17 sample explorer at " + String(width), async ({ page }) => {
    await page.setViewportSize({ width, height });
    const description = "Fine-grained soil with fragments of basalt. ".repeat(4).trim();
    await page.route("**/sampledetails/*", (route) => route.fulfill({ json: [] }));
    await page.route("**/sampledetails/72260", (route) =>
      route.fulfill({ json: [{ GENERICDESCRIPTION: description }] }),
    );
    await page.route("**/sampledetails/74220", (route) =>
      route.fulfill({ json: [{ SAMPLETYPE: "Soil", STATION: "4" }] }),
    );
    await page.goto("/17/?t=143:06:02");
    await page.getByRole("button", { name: "Astromaterial Samples" }).click();
    const panel = page.getByRole("region", { name: "Apollo 17 samples" });
    await expect(panel.getByRole("status")).toHaveText("761 unique sample numbers");
    const jumps = panel.getByRole("button", { name: /^Jump to / });
    await expect(jumps.first()).toBeVisible();
    expect(
      await jumps.evaluateAll((buttons) =>
        buttons.every((button) => {
          const box = button.getBoundingClientRect();
          const icon = button.querySelector("svg")?.getBoundingClientRect();
          return (
            icon &&
            icon.left - box.left === box.right - icon.right &&
            icon.top - box.top === box.bottom - icon.bottom
          );
        }),
      ),
    ).toBe(true);
    const arrows = panel.locator("button[aria-expanded] > svg");
    await expect(arrows.first()).toBeVisible();
    expect(
      await arrows.evaluateAll((icons) =>
        icons.every((icon) => {
          const { width, height } = icon.getBoundingClientRect();
          const lineHeight = parseFloat(getComputedStyle(icon).lineHeight);
          return width <= lineHeight && height <= lineHeight;
        }),
      ),
    ).toBe(true);
    await panel.getByRole("combobox", { name: "Station or traverse" }).selectOption("shorty");
    await expect(panel.getByText("Bag 509", { exact: true })).toBeVisible();
    await panel.getByRole("combobox", { name: "Spacewalk" }).selectOption("2");
    await panel.getByRole("combobox", { name: "Material" }).selectOption("Soil");
    const search = panel.getByRole("searchbox");
    await search.fill("bag 498");
    await expect(panel.getByRole("status")).toHaveText("5 unique sample numbers");
    const photographed = panel.getByRole("button", { name: "72264" });
    await expect(photographed).toHaveAccessibleDescription("Photos available");
    await expect(photographed.locator("svg")).toBeVisible();
    await expect(panel.getByRole("button", { name: "72260" }).locator("svg")).toHaveCount(0);
    const bag = panel.getByRole("button", { name: "Bag 498", exact: true });
    await page.getByRole("textbox", { name: "Ground Elapsed Time" }).fill("143:05:00");
    await page.getByRole("button", { name: "GO", exact: true }).click();
    await bag.click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("143:05:00");
    await panel.getByRole("button", { name: "Jump to 143:06:02 for Bag 498" }).click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("143:06:02");
    const contents = panel.getByRole("table", { name: "Bag 498 contents" });
    await expect(contents.getByRole("row")).toHaveCount(6);
    await expect(photographed.locator("svg")).toBeVisible();
    await expect(contents.locator("svg")).toHaveCount(1);
    const cell = contents.getByRole("cell", { name: "Unsieved - " + description });
    await expect(cell).toHaveAttribute("title", "Unsieved - " + description);
    await expect(cell).toHaveCSS("white-space", "nowrap");
    await expect(cell).toHaveCSS("text-overflow", "ellipsis");
    expect(await cell.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(contents.getByRole("row", { name: /^72260 / })).toContainText("100.60");
    await bag.click();
    await expect(contents).toHaveCount(0);
    await search.fill("74220");
    await panel.getByRole("button", { name: /74220 Orange soil/ }).click();
    await expect(panel.getByRole("link", { name: /Lunar Sample Compendium/ })).toHaveAttribute(
      "href",
      /74220\.pdf$/,
    );
    await expect(panel.getByTestId("geosample-details")).toContainText("Soil");
    await expect(
      panel.getByRole("link", { name: /Sample 74220, photograph s73-15060/i }),
    ).toHaveAttribute("href", /photoinfo\.cfm\?photo=s73-15060/i);
    const paper = panel.getByRole("link", {
      name: /^Direct evidence of volcanic outgassing of Na and K/,
    });
    await expect(paper).toBeVisible();
    await expect(paper).toHaveAttribute("href", "https://dx.doi.org/10.1016/j.icarus.2022.115044");
    await panel.getByRole("button", { name: "Seek to 145:33:49" }).click();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("145:33:49");
    await expect.poll(() => panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
    await panel.getByRole("button", { name: "Back to samples" }).click();
    await expect(search).toHaveValue("74220");
    await panel.getByRole("button", { name: "Clear filters" }).click();
    await search.fill("70009");
    await expect(panel.getByText("No GET")).toBeVisible();
    await panel.getByRole("button", { name: "NASA catalog · no bag link" }).click();
    await expect(panel.getByRole("table", { name: /no bag link contents/ })).toBeVisible();
    await expect(page.locator("#missionElapsedTime")).toHaveValue("145:33:49");
    await expect(panel.getByRole("button", { name: /Seek to/ })).toHaveCount(0);
    if (width === 1440) {
      await search.fill("74261");
      await panel.getByRole("button", { name: "74261", exact: true }).click();
      await expect(
        panel.getByRole("link", { name: /Multistage exposure history of the 74261/ }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await search.fill("77135");
      await panel.getByRole("button", { name: "77135", exact: true }).click();
      await expect(
        panel.getByRole("link", { name: /Sample 77135, photograph s73-19320b/i }),
      ).toHaveAttribute("href", /photo=s73-19320b/i);
    }
    await expect(
      page.locator("html").evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).resolves.toBe(true);
  });
}

test("the explorer derives stops, EVAs, materials and search terms from its indexes", async ({
  page,
}) => {
  await page.route("**/17/indexes/geoSampleGuide.json", (route) =>
    route.fulfill({
      json: {
        introduction: "Test collection",
        catalogNote: "",
        highlights: { "10010": { name: "Featured specimen", keywords: "test keyword" } },
        stops: [
          { key: "field", eva: 4, title: "Field station", description: "", sites: ["A"] },
          { key: "other", eva: 0, title: "Other returns", description: "" },
        ],
      },
    }),
  );
  await page.route("**/17/indexes/geoSampleInventory.csv", (route) =>
    route.fulfill({ body: "sample|site|material|grams|firstPhoto\n10010|A|Glass|1|" }),
  );
  await page.route("**/17/indexes/geoData.csv", (route) =>
    route.fulfill({ body: "||Collection|||10010" }),
  );
  await page.goto("/17/?t=143:06:02");
  await page.getByRole("button", { name: "Astromaterial Samples" }).click();
  const panel = page.getByRole("region", { name: "Apollo 17 samples" });
  await expect(panel.getByLabel("Spacewalk").locator("option")).toHaveText(["All EVAs", "EVA 4"]);
  await expect(panel.getByLabel("Material", { exact: true }).locator("option")).toHaveText([
    "All materials",
    "Glass",
  ]);
  await panel.getByRole("searchbox").fill("keyword");
  await expect(panel.getByRole("heading", { name: "EVA 4 · Field station" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "10010 Featured specimen" })).toBeVisible();
});
