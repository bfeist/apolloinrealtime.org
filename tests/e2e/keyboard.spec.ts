import { expect, test } from "@playwright/test";

for (const mission of ["11", "13", "17"]) {
  test(`A${mission} keeps keyboard focus on entry and restores it after instructions`, async ({
    page,
  }) => {
    await page.goto(`/${mission}/`);
    const launch = page.locator('[data-enter="launch"]');
    const home = page.getByRole("dialog").getByRole("link", { name: "Apollo in Real Time home" });
    const instructions = page.locator('[data-action="about"]');
    const play = page.locator("#playPauseBtn");
    await expect(launch).toBeFocused();
    await expect(page.locator('[role="application"]')).toHaveAttribute("inert", "");
    await page.keyboard.press("Shift+Tab");
    await expect(home).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("link", { name: "forum.apolloinrealtime.org" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(home).toBeFocused();
    await instructions.press("Enter");
    await expect(
      page.getByRole("button", { name: "Close instructions and credits" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("#aboutDialog")).toBeHidden();
    if (mission !== "17") {
      await expect(instructions).toBeFocused();
      await launch.press("Enter");
    }
    await expect(play).toBeFocused();
    await expect(page.locator('[role="application"]')).not.toHaveAttribute("inert");
  });
}

test("A13 timestamps and search results accept native keyboard activation", async ({ page }) => {
  await page.goto("/13/?t=055:54:53");
  const get = page.locator("#missionElapsedTime");
  const transcript = page
    .locator("#transcriptWrapper tr")
    .filter({ hasText: "As long as he's in P00" });
  await transcript.getByRole("button", { name: "Seek to 055:54:44" }).press("Enter");
  await expect(get).toHaveValue("055:54:44");
  await page.locator("#tocTab").press("Enter");
  await page
    .locator("#tocWrapper")
    .getByRole("button", { name: "Seek to -23:04:05" })
    .press("Space");
  await expect(get).toHaveValue("-23:04:05");
  await page.locator("#commentaryTab").press("Enter");
  await page
    .locator("#commentaryWrapper")
    .getByRole("button", { name: "Seek to -01:30:08" })
    .press("Enter");
  await expect(get).toHaveValue("-01:30:08");

  const search = page.locator("#searchBtn");
  const field = page.locator("#searchInputField");
  await search.press("Enter");
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
  await page.keyboard.press("Space");
  await expect(field).toBeFocused();
  await field.fill("under exposed photo of the LM docking window");
  const result = page.locator("#searchResultsTable tr").filter({ hasText: "AS13-61-8862" });
  await result.getByRole("button", { name: "Seek to 082:53:53" }).press("Space");
  await expect(get).toHaveValue("082:53:53");
  await expect(page.getByTestId("selected-photo")).toHaveAttribute("alt", "AS13-61-8862");
  await expect(search).toBeFocused();
});
