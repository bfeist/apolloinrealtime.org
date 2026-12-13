import { expect, test } from "@playwright/test";

test("Apollo 11 recovery photos use the mission media host", async ({ page }) => {
  await page.goto("/11/?img=exiting-heli");
  const selected = page.getByTestId("selected-photo");
  const image = "https://media.apolloinrealtime.org/A11/images/6900595.jpg";
  await expect(selected).toHaveAttribute("src", image);
  await expect(selected).toHaveJSProperty("naturalWidth", 3000, { timeout: 20000 });
  await expect(page.getByTestId("selected-photo-link")).toHaveAttribute("href", image);
  await expect(page.locator('#photoGallery img[alt="KSC-69PC-466"]')).toHaveAttribute(
    "src",
    "https://media.apolloinrealtime.org/A11/images/KSC-69PC-466.jpg",
  );
});

for (const [mission, get, first, second] of [
  ["11", "001:22:00", "AS11-36-5295", "AS11-36-5296"],
  ["13", "082:53:53", "AS13-61-8862", "AS13-61-8870"],
  ["17", "146:49:36", "133-20339", "145-22173"],
] as const) {
  test(`A${mission} photo links and thumbnails distinguish images at the same GET`, async ({
    page,
  }) => {
    await page.goto(`/${mission}/?img=${first}`);
    const selected = page.getByTestId("selected-photo");
    const gallery = page.locator("#photoGallery");
    const thumb = (id: string) =>
      gallery.getByRole("button", { name: `View photo ${id} at ${get}`, exact: true });
    await expect(selected).toHaveAttribute("alt", first);
    await expect(thumb(first)).toHaveAttribute("aria-current", "true");
    await expect(page.locator("#missionElapsedTime")).toHaveValue(get);
    expect(await thumb(first).getAttribute("id")).not.toBe(await thumb(second).getAttribute("id"));
    await thumb(second).click();
    await expect(selected).toHaveAttribute("alt", second);
    await expect(thumb(second)).toHaveAttribute("aria-current", "true");
    await thumb(first).click();
    await expect(selected).toHaveAttribute("alt", first);
    await expect(gallery.locator('[aria-current="true"]')).toHaveCount(1);
    await page.locator("#GETBtn").click();
    await expect(selected).toHaveAttribute("alt", second);
    await expect(thumb(second)).toHaveAttribute("aria-current", "true");
  });
}
