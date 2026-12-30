import { expect, test } from "@playwright/test";

test("surface share links reopen the selected mode at the same GET and channel", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires Apollo 15 terrain");
  test.setTimeout(90000);
  const path = "/15/?t=145:40:24&ch=22&view=surface";
  await page.goto(path);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(button("Photos")).toHaveAttribute("aria-pressed", "true", { timeout: 20000 });
  for (const name of ["TV", "Photos", "Overview"]) {
    await button(name).click();
    await page.locator("#shareBtn").click();
    const link = await page.locator("#shareUrl").inputValue();
    expect(link).toBe(new URL(`${path}-${name.toLowerCase()}`, page.url()).href);
    await page.goto(link);
    await expect(button(name)).toHaveAttribute("aria-pressed", "true", { timeout: 20000 });
  }
});

test("inactive surface modes flash at live exposures and TV range starts only", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires Apollo 15 terrain and clip times");
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/15/?t=145:40:24&view=surface");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const clock = page.locator("#missionElapsedTime");
  const seek = async (get: string) => {
    await clock.fill(get);
    await clock.press("Enter");
    await expect(clock).toHaveValue(get);
  };
  const modes = page.getByRole("group", { name: "Follow mission time" });
  // Observe on the render thread. A slow WebGL draw can easily outlast
  // a pulse between Playwright round trips.
  const observe = () =>
    modes.evaluate((group) => {
      const seen = new Set<Animation>();
      const events: (string | number | undefined)[][] = [];
      const sample = () => {
        for (const el of group.querySelectorAll("button")) {
          for (const anim of el.getAnimations()) {
            if (seen.has(anim) || anim instanceof CSSTransition) continue;
            seen.add(anim);
            const timing = anim.effect?.getTiming();
            events.push([
              el.textContent,
              timing?.duration as number,
              timing?.iterations,
              timing?.easing,
            ]);
          }
        }
        if (group.isConnected) requestAnimationFrame(sample);
      };
      sample();
      Object.assign(group, { events });
    });
  const cues = () => modes.evaluate((el) => (el as HTMLElement & { events: unknown[] }).events);
  const flashing = (name: string) =>
    button(name).evaluate((el) => el.getAnimations().some((a) => !(a instanceof CSSTransition)));
  const photo = ["Photos", 200, 5, "steps(2, start)"];
  const tv = ["TV", 200, 5, "steps(2, start)"];
  await expect(button("Next surface photo")).toBeVisible({ timeout: 45000 });
  await button("Overview").click();
  await expect(button("Overview")).toHaveCSS("background-color", "rgb(123, 191, 216)");
  await expect(button("Photos")).toHaveCSS("background-color", "rgb(142, 142, 142)");
  await expect.poll(() => flashing("TV")).toBe(false);
  const tvButton = button("TV");
  const available = "2px solid rgb(123, 191, 216)";
  await expect(tvButton).toHaveCSS("outline", available);
  await expect(tvButton).toHaveCSS("background-color", "rgb(142, 142, 142)");
  await observe();
  const play = page.locator("#playPauseBtn");
  await play.click();
  await expect.poll(cues, { timeout: 10000 }).toEqual([photo]);
  await play.click();
  await expect.poll(() => flashing("Photos")).toBe(false);
  await seek("145:40:34");
  expect(await cues()).toEqual([photo]);
  await seek("145:41:01");
  await expect.poll(cues).toEqual([photo, photo]);
  await button("Photos").click();
  expect(await flashing("Photos")).toBe(false);
  await seek("145:41:20");
  await expect(button("TV")).toHaveAttribute("aria-pressed", "false");
  const nav = page.locator("#navCanvas");
  const box = await nav.boundingBox();
  if (!box) throw Error("Missing timeline");
  await nav.hover({ position: { x: box.width / 2 + 10, y: box.height - 12 } });
  await expect(clock).toHaveValue("145:41:20");
  await expect(tvButton).toHaveCSS("outline-style", "none");
  expect(await flashing("TV")).toBe(false);
  await button("Overview").hover();
  await seek("145:41:23");
  await expect.poll(cues).toEqual([photo, photo, tv]);
  await expect.poll(() => flashing("TV")).toBe(false);
  await expect(tvButton).toHaveCSS("outline", available);
  await expect(tvButton).toHaveCSS("background-color", "rgb(142, 142, 142)");
  await tvButton.click();
  await expect(tvButton).toHaveCSS("outline-style", "none");
  expect(await flashing("TV")).toBe(false);
  await button("Overview").click();
  expect(await flashing("TV")).toBe(false);
  await expect(tvButton).toHaveCSS("outline", available);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seek("145:40:34");
  await expect
    .poll(cues)
    .toEqual([photo, photo, tv, ["Photos", 1000, 1, "linear"], ["TV", 1000, 1, "linear"]]);
});

test("Apollo 15 surface TV follows hover, preserves GET, and resets between sites", async ({
  page,
}) => {
  test.skip(!process.env.AIRT_LIVE_MEDIA, "Requires the Apollo 15 movie and terrain");
  test.setTimeout(165000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/15/?t=145:40:34&view=surface");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const clock = page.locator("#missionElapsedTime");
  await button("TV").click({ timeout: 45000 });
  await expect(page.getByText("Skyline match", { exact: true })).toBeVisible({ timeout: 30000 });
  const play = page.locator("#playPauseBtn");
  await play.click();
  await expect(clock).toHaveValue(/145:40:4\d/, { timeout: 15000 });
  await expect(page.getByText(/^(Skyline match|Estimated view)$/)).toBeVisible();
  await play.click();
  await clock.fill("145:40:34");
  await clock.press("Enter");
  await expect(page.getByText("Skyline match", { exact: true })).toBeVisible();
  const remaining = page.getByText(/left here/);
  const initial = await remaining.innerText();
  const nav = page.locator("#navCanvas");
  const box = await nav.boundingBox();
  if (!box) throw Error("No navigator");
  await nav.hover({ position: { x: box.width / 2 - 12, y: box.height - 12 } });
  await expect(remaining).not.toHaveText(initial);
  await expect(page.getByText(/^Preview · (Skyline match|Estimated view)$/)).toBeVisible({
    timeout: 30000,
  });
  await expect(clock).toHaveValue("145:40:34");
  await button("Trail").hover();
  await expect(remaining).toHaveText(initial);
  await expect(page.getByText("Skyline match", { exact: true })).toBeVisible();
  await button("Trail").click();
  await expect(button("Trail")).toHaveAttribute("aria-pressed", "false");
  const overview = button("Overview");
  for (const from of ["TV", "Photos"]) {
    await expect(button(from)).toHaveAttribute("aria-pressed", "true");
    await overview.click();
    await expect(overview).toHaveAttribute("aria-pressed", "true");
    await expect(button("TV")).toHaveAttribute("aria-pressed", "false");
    await expect(button("Photos")).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByLabel(/^3D lunar terrain\. Following/)).toBeVisible();
    await expect(button("Follow TV")).toHaveCount(0);
    await expect(button("Next surface photo")).toHaveCount(0);
    await expect(clock).toHaveValue("145:40:34");
    await button("Photos").click();
    await expect(page.getByText("AS15-86-11668", { exact: true })).toBeVisible();
  }
  await expect(clock).toHaveValue("145:40:34");
  await button("TV").click();
  await button("Next TV position").click();
  await expect(
    page.getByRole("region", { name: "Hadley–Apennine" }).getByText("Station 8", { exact: true }),
  ).toBeVisible();
  await expect(clock).toHaveValue("147:25:44");
  const terrain = page.getByRole("region", { name: "Hadley–Apennine" });
  for (const [get, label] of [
    ["121:05:40", /^(Skyline match|Estimated view)$/],
    ["121:06:48", /^No terrain fix$/],
    ["121:06:51", /^(Skyline match|Estimated view)$/],
    ["121:08:35", /^No recording$/],
    ["121:09:00", /^Estimated view$/],
    ["121:10:17", /^(Skyline match|Estimated view)$/],
  ] as const) {
    await clock.fill(get);
    await clock.press("Enter");
    await expect(terrain.getByText(label)).toBeVisible({ timeout: 30000 });
    await expect(terrain.locator("video")).toHaveCount(0);
  }
});
