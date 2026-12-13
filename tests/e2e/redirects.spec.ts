import { expect, test } from "@playwright/test";

test("Apache redirects retired applications without losing shared moments", async ({
  page,
  request,
}) => {
  test.skip(!process.env.AIRT_APACHE, "Requires a site serving the built .htaccess");
  test.setTimeout(90000);
  for (const [mission, path, time, channel] of [
    ["11", "mobile", "075:31:12", 50],
    ["13", "mobile/index.html", "055:54:53", 14],
    ["17", "mobile/", "118:00:00", null],
    ["13", "spacecraft_dev/", "087:58:00", null],
    ["17", "nominee/index.html", "022:00:00", null],
  ] as const) {
    const query = "?t=" + encodeURIComponent(time) + (channel ? `&ch=${String(channel)}` : "");
    const oldPath = `/${mission}/${path}${query}`;
    const response = await request.get(oldPath, { maxRedirects: 0 });
    expect(response.status(), oldPath).toBe(301);
    const target = new URL(response.headers().location ?? "", response.url());
    expect(target.href).toBe(new URL(`/${mission}/${query}`, response.url()).href);
    await page.goto(oldPath);
    await expect(page).toHaveURL(target.href);
    await expect(page.locator("header h1")).toHaveText(`Apollo ${mission}`);
    await expect(page.locator("#missionElapsedTime")).toHaveValue(time);
    if (channel)
      await expect(page.locator(`#btn-ch${String(channel)}`)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
  }
});
