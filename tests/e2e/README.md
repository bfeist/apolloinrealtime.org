# Browser verification

Run `npm run test:e2e` to exercise the landing page and Apollo 11, 13, 15 and 17.
Playwright starts Vite or reuses the server on port 5173. Run a single file
with `npx playwright test routing.spec.ts`. Use `npx playwright show-report`
to inspect failures and their traces.

Test observable behavior such as playback, seeking, panel selection, keyboard
access, and deep links. Use representative screen sizes for responsive flows.
Review appearance manually using the [visual reference](../../docs-plan/visual-reference.md).
Some tests use the historical media service, including channel transcripts.

## Verify the generated HTML

Run `npm run build`, then `npm run preview`. In a separate PowerShell terminal,
point Playwright at the preview server to check static and client-side metadata.

```powershell
$env:AIRT_LOCAL_BASE = "http://localhost:4173"
$env:AIRT_NO_WEB_SERVER = "1"
npx playwright test metadata.spec.ts
```

Close that terminal before returning to dev-server tests.

## Release qualification

Run against the generated site with the two preview variables above. Use
`npx playwright test --browser=all` for Chromium, Firefox and WebKit. Keep
the default single worker for clipboard checks. Chromium reads back the
clipboard. Firefox and WebKit observe the text after a native write succeeds.

The regular suite simulates YouTube script failure, buffering, recovery and
a recording change. Confirm real playback separately in Chrome at
`/13/?t=055:59:51`. Play through 056:00:00, confirm the recording switches
from hours 48–56 to 56–64, and check sound, picture and pause. Repeat on
an actual iPhone in Safari and an Android phone in Chrome, including rotation,
backgrounding, foregrounding and a network interruption. Verify desktop Safari
separately from Playwright WebKit.

### Live recordings and sustained playback

For Apollo 15 video, run `npm run dev:staged` with the
[video and audio shares](../../README.md#apollo-15-media) mounted. In another
terminal, set `$env:AIRT_LIVE_MEDIA = "1"` and run
`npx playwright test apollo15-video --trace=off`. This uses installed Chrome
for H.264 playback, checks every file with a range request, and measures
camera sync against the soundtrack. Set `AIRT_VIDEO_SOAK_SECONDS` to extend
the first sample of the 1,761-second EVA 2 clip (for example, 900).

These opt-in runs use wall time. Disable tracing for long runs to avoid
collecting hours of snapshots and media traffic.

```powershell
$env:AIRT_LIVE_MEDIA = "1"
npx playwright test live-audio.spec.ts --browser=all
$env:AIRT_SOAK_SECONDS = "7200"
npx playwright test soak.spec.ts --trace=off
npx playwright show-report
```

The audio checks follow CAPCOM through overlapping tapes on Apollo 11 and
13, switch to FLIGHT and return. They verify the MP3 source, decoding,
progress, GET alignment and pause. Listen separately for audible gaps.

The Apollo 17 run starts at 007:59:30. It checks clock drift, transport and
page errors every 15 seconds. After startup and each recording change, it
requires an active video within four seconds of the indexed offset. Review the `playback-samples` attachment for
the iframe video position, paused state and readiness, plus Chromium heap,
node count and cumulative task duration. Check that the video position
resets at the recording boundary and advances again. Compare memory across multiple
garbage collections and check control responsiveness after the run.

### Hosting and rollback

Serve the build root including `.htaccess` on an isolated Apache staging
host with rewriting enabled. In a fresh terminal set `AIRT_LOCAL_BASE` to
its origin and `AIRT_NO_WEB_SERVER=1`. Set `AIRT_APACHE=1` and run
`npx playwright test redirects.spec.ts metadata.spec.ts routing.spec.ts`.
Vite preview cannot validate Apache redirects.

Before cutover, retain the prior complete release including hidden files,
indexes and hashed assets. Rehearse publishing the candidate and restoring
the prior release on the intended hosting setup. Verify each version using
its own expected HTML and asset hashes, historical links and playback in a
fresh browser. Check cache behavior with a previously opened tab as well.
The development workflow uses rsync with deletion and provides no rollback
snapshot. Keep the media host outside the application deployment.
