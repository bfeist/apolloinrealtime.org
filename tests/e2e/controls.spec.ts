import { expect, test } from "@playwright/test";

const commanderNames = { "11": "Armstrong", "13": "Lovell", "17": "Cernan" } as const;

for (const mission of ["11", "13", "17"] as const) {
  test(`A${mission} transcript identifies speakers and milestones can be selected`, async ({
    page,
  }) => {
    await page.goto(`/${mission}/?t=000:00:00`);
    await expect(page.locator("#transcriptWrapper tr").first()).toBeAttached();
    const transcriptTable = page.locator("#utteranceTable");
    const visibleSpeakers = await transcriptTable
      .locator("[data-testid=transcript-speaker]")
      .allTextContents();
    expect(visibleSpeakers).toContain(commanderNames[mission]);
    expect(visibleSpeakers).toContain("Public Affairs");
    if (mission !== "13") expect(visibleSpeakers).toContain("Mission Control");
    expect(visibleSpeakers).not.toContain("CDR");
    expect(visibleSpeakers).not.toContain("CMP");
    expect(visibleSpeakers).not.toContain("LMP");
    expect(visibleSpeakers).not.toContain("PAO");
    expect(visibleSpeakers).not.toContain("CC");
    await page.locator("#tocTab").click();
    await page.mouse.move(0, 0);
    await expect(page.locator("#tocTab")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("[data-testid=right-tabs]")).toBeVisible();
  });
}
for (const [mission, width] of [
  ["11", 1440],
  ["13", 390],
] as const) {
  test(`A${mission} channel strip allows selecting the last channel`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/${mission}/?t=000:00:00`);
    const channels = page.locator("#thirtytrack-container");
    await expect(channels.locator("[data-speaking=true]").first()).toBeAttached();
    await expect(page.locator("[data-testid=mission-channels]")).toBeVisible();
    const last = channels.locator("button").last();
    await last.click();
    await expect(last).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mocrviz-host")).toBeVisible();
  });
}
