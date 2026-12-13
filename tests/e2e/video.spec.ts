import { expect, test } from "@playwright/test";

// Run the real loader and MissionVideo against a controllable IFrame API.
const iframeApi = `
window.YT = {
  PlayerState: {UNSTARTED:-1, ENDED:0, PLAYING:1, PAUSED:2, BUFFERING:3, CUED:5},
  Player: class {
    state = -1;
    time = 0;
    constructor(id, {events}) {
      const host = document.getElementById(id);
      host.addEventListener("fail", () => events.onError());
      host.addEventListener("buffer", () => { this.state = 3; events.onStateChange(); });
      host.addEventListener("resume", () => { this.state = 1; events.onStateChange(); });
      this.host = host;
      queueMicrotask(() => events.onReady({target:this}));
    }
    getCurrentTime(){ return this.time; }
    getPlayerState(){ return this.state; }
    cueVideoById(id,time){ this.host.dataset.cued=id; this.time=time; this.state=5; }
    loadVideoById(id,time){ this.host.dataset.loaded=id; this.time=time; this.state=1; }
    seekTo(time){ this.time=time; this.host.dataset.seek=time; }
    playVideo(){ this.state=1; this.host.dataset.plays=Number(this.host.dataset.plays||0)+1; }
    pauseVideo(){ this.state=2; }
    mute(){}
    unMute(){}
  }
};
window.onYouTubeIframeAPIReady();
`;

test("a failed YouTube script leaves the timeline usable and retries on mission entry", async ({
  page,
}) => {
  let requests = 0;
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    ++requests === 1
      ? route.abort()
      : route.fulfill({ contentType: "application/javascript", body: iframeApi }),
  );
  await page.goto("/13/?t=055:54:53");
  const status = page.locator("#player-iframe-wrapper [role=status]");
  await expect(status).toContainText("Video is unavailable");
  await expect(status).toBeInViewport();
  await page.locator("#playPauseBtn").click();
  await expect(page.locator("#missionElapsedTime")).not.toHaveValue("055:54:53");
  await page.getByTestId("home-link").click();
  await page.locator('a[data-mission-link][href="/13/"]').click();
  await expect(page.locator("#player")).toHaveAttribute("data-cued", /./);
  await expect(status).toHaveCount(0);
  expect(requests).toBe(2);
});

test("YouTube buffering, recovery and playback across a video change", async ({ page }) => {
  await page.clock.install();

  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({ contentType: "application/javascript", body: iframeApi }),
  );
  await page.goto("/13/?t=055:59:54");
  const player = page.locator("#player");
  await expect(player).toHaveAttribute("data-cued", "W421vNri5hw");
  await page.clock.pauseAt(new Date(Date.now() + 3000));
  await page.locator("#playPauseBtn").click();
  await expect(player).toHaveAttribute("data-plays", "1");
  await player.dispatchEvent("buffer");
  await page.clock.runFor(4000);
  await expect(player).toHaveAttribute("data-plays", "1");
  await expect(player).not.toHaveAttribute("data-seek", /./);
  await player.dispatchEvent("fail");
  const status = page.locator("#player-iframe-wrapper [role=status]");
  await expect(status).toHaveCount(1);
  await player.dispatchEvent("resume");
  await expect(status).toHaveCount(0);
  await expect(player).toHaveAttribute("data-seek", /28798/);
  await page.clock.runFor(3000);
  await expect(player).toHaveAttribute("data-loaded", "OwE1jEfzI-A");
  await expect(page.locator("#missionElapsedTime")).toHaveValue("056:00:01");
});
