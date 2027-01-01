# Apollo in Real Time

**A real-time journey through the Apollo missions, told entirely through original
historical mission material.**

<p align="center">
  <a href="https://apolloinrealtime.org/11/"><img src="public/landing/Apollo11.png" alt="Apollo 11 — the first landing on the Moon" width="30%"></a>
  <a href="https://apolloinrealtime.org/13/"><img src="public/landing/Apollo13.png" alt="Apollo 13 — the third lunar landing attempt" width="30%"></a>
  <a href="https://apolloinrealtime.org/17/"><img src="public/landing/Apollo17.png" alt="Apollo 17 — the last landing on the Moon" width="30%"></a>
</p>

Apollo history is often presented as a handful of famous moments. Apollo in
Real Time restores the hours, days, people, and decisions around those moments.
It replays entire missions from before launch to recovery, placing the surviving
recordings and records back onto a single timeline so they can be experienced as
they happened.

Mission Control footage, film shot by the astronauts, television transmissions,
space-to-ground communications, onboard recordings, photography, transcripts,
and post-mission commentary are synchronized to Ground Elapsed Time—the master
mission clock. There is no narrator between you and the events. The archive tells
the story in the voices of the people who lived it.

**[apolloinrealtime.org](https://apolloinrealtime.org/)**

## Journeys to the Moon

| Mission       | Journey                                                                                                                                                                                     | Explore                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Apollo 11** | The first landing on the Moon. Follow the mission that carried Neil Armstrong, Buzz Aldrin, and Michael Collins from launch through humanity's first steps on another world and home again. | **[Relive 1969](https://apolloinrealtime.org/11/)** |
| **Apollo 13** | The third lunar landing attempt became a fight to bring Jim Lovell, Jack Swigert, and Fred Haise safely home after an oxygen-tank explosion crippled their spacecraft.                      | **[Relive 1970](https://apolloinrealtime.org/13/)** |
| **Apollo 15** | The first lunar rover. Watch the launch from nine angles and follow Scott and Irwin at Hadley–Apennine with the original mission audio. | [Local preview](#apollo-15-media) |
| **Apollo 17** | The last Apollo landing on the Moon and the program's longest lunar-surface expedition, flown by Gene Cernan, Harrison Schmitt, and Ron Evans.                                              | **[Relive 1972](https://apolloinrealtime.org/17/)** |

Start one minute before launch, join a mission in progress at its corresponding
historical time, or jump directly to any moment. The mission clock keeps audio,
video, transcripts, photography, commentary, spacecraft data, and the timeline
together as you explore.

Apollo 11, Apollo 13 and Apollo 15 also include Mission Control recordings in unprecedented detail. Select a console
position to hear its restored communications loop alongside a visualization of
the room, channel activity, waveform, and available transcripts. Apollo 11
includes more than 11,000 hours of Mission Control audio; Apollo 13 includes more
than 7,200 hours. Much of this material was digitized and made publicly available
through this project for the first time.

## Restoring the historical record

This effort began as a reconstruction of Apollo 17: scanned technical transcripts
were converted, corrected, checked against the mission audio, and rebuilt into a
continuous timeline. That experience launched in 2015. Apollo 11 followed for
the 50th anniversary of the first Moon landing in 2019, and Apollo 13 followed
for its 50th anniversary in 2020. Each mission expanded the same idea: preserve
the source material, restore its timing, and let the historical record speak for
itself.

The project was conceived and created by
[Ben Feist](https://benfeist.com/) with the work of archive researchers,
historians, designers, programmers, transcript contributors, and staff at the
institutions that preserved and digitized the original material. Full
mission-specific acknowledgements are available from **Instructions / Credits**
inside each experience.

Discover and share notable moments with other explorers in the
[Apollo in Real Time Forum](https://forum.apolloinrealtime.org/).

## Developing the site

This repository contains the current static application for Apollo 11, Apollo
13, Apollo 15, Apollo 17, and the mission landing page. It uses React and strict TypeScript
with Vite, React Router for pages, Zustand for shared interaction state, and
TanStack Query for mission data. The historical media and mission datasets are
served separately.

Use the Node.js version in [`.nvmrc`](.nvmrc), then run:

```bash
npm ci
npm run dev
```

| Local URL                   | Purpose              |
| --------------------------- | -------------------- |
| `http://localhost:5173/`    | Mission landing page |
| `http://localhost:5173/11/` | Apollo 11            |
| `http://localhost:5173/13/` | Apollo 13            |
| `http://localhost:5173/15/` | Apollo 15            |
| `http://localhost:5173/17/` | Apollo 17            |

Run `npm run check` for type checking, linting, formatting, and unit tests. Run
`npm run build` and `npm run preview` to verify the production build.

The [source walkthrough](src/README.md) explains where components, pages,
state, and data hooks live. Contributors should also read [AGENTS.md](AGENTS.md),
the [product and architecture contract](docs-plan/README.md), and the
[visual reference](docs-plan/visual-reference.md). Run `npm run test:e2e` for the
[Playwright interaction tests](tests/e2e/README.md) across all four missions.

The website ships its published indexes and mission assets from `public/`.
[AIRT-data-processing](https://github.com/bfeist/AIRT-data-processing) owns raw mission data and processing tools. The namespaced `legacy/*` Git refs preserve the original web histories.

### Apollo 15 media

Run `npm run dev:staged` to serve the entire media tree at `/staged/`.
Every mission uses the same paths as on `https://media.apolloinrealtime.org/`.
Set `AIRT_MEDIA_ROOT` to override `N:/Projects/Apollo/media.apolloinrealtime.org`.
All files support single byte ranges, including MP3s and MP4s. Ordinary
development and static builds use the public host.

Open [Tranquility Base](http://localhost:5173/11/?t=110:00:00&view=surface)
or [Elbow Crater](http://localhost:5173/15/?t=122:17:00&view=surface)
in a WebGL 2 browser. Use the mission timeline or GET field to move between
moonwalks. Drag to orbit and use the wheel or pinch to zoom. On Apollo 11 the camera follows Armstrong after his descent. On Apollo 15 it follows
Falcon until the rover appears, then follows the rover. Click or tap a vehicle
or crew member to follow it. With the terrain focused, press Enter to cycle
through visible objects or Escape to resume automatic tracking. Reset view
also restores the original angle and zoom.
Scott's marker has a red stripe and Irwin's has a white stripe.

Open [liftoff](http://localhost:5173/15/?t=000:00:00) and choose a camera
or TV. Press **Split**, select a picture, then choose a camera for that side.
Blue bars along the bottom of each navigator tier show footage. Overlapping
views make the bars brighter. When footage runs out, the audio continues
over Mission Status. Broadcast simulations are labeled and can be hidden
under **How to explore**.

Both JSON indexes and all 294 MP4s sit directly inside `A15/video/`.
Vite serves them under `/staged/A15/video/` in staged mode.
The video collection stays outside Git and the build. Publishing it is separate.

Open [a docking photograph](http://localhost:5173/15/?img=AS15-91-12329)
or select Photography. The processing repository's `scripts/airt15/photos.py`
exports `public/15/indexes/photoData.csv` from the photo master, excluding
charts and untimed frames. Its `--include-estimates` option labels provisional
times in the captions. Keep the full case-sensitive ID, including any suffix.

The app and tests use `public/15/indexes/sgAudio.json` for the soundtrack.
To regenerate it from the catalog, run `uv run python scripts/airt15/sg_media.py --index-only`
in AIRT-data-processing. Include the generated JSON with the website.
The staged server reads MP3s from `A15/SG_audio/` and `A15/MOCR_audio/`.

Open [launch with space-to-ground](http://localhost:5173/15/?t=-00:01:00) or
[landing](http://localhost:5173/15/?t=104:42:20&ch=15) and press Play.
With the staged server running, set `AIRT_LIVE_MEDIA=1` and run
`npx playwright test apollo15` to check real media.

The adjacent processing repository owns `scripts/airt15/indexes.py` and
`scripts/airt15/media.py`. Run them from that repository with `uv run python`.
The first exports milestones, crew status, stages and recording ranges into
`public/15/` plus transcripts and speech activity onto the media share.
The second generates the MP3s and waveform files. Use `media.py --check`
to verify the staged pairs. Publishing media is a separate step.

To rebuild the main Apollo 15 transcript, run the following command from
AIRT-data-processing with the reconciled mission data and retimed channels available.

```powershell
uv run python scripts/sg-audio/02_sg-transcript/export_sg.py D:/Apollo_15_30-Track/final ../AiRT2/public/15/indexes/utteranceData.csv
```

### Station 7 TV experiment

`/15/station7/` is an independent Vite entry with its own playback clock and
Three.js view. It is intentionally unlinked from the mission player. The files
under `15/station7/` are generated by
`../AIRT-data-processing/research/spatial_media/prototype/web.py`. Edit the
source there. It stages a versioned directory under `A15/spatial/station7/`
on the media share and regenerates the HTML and JS here. Publish and check
the media before deploying a new reference. The MP4 includes the scheduled
space-to-ground sound.

## DreamHost deployment

GitHub Actions runs checks on every branch push. Only pushes to
`codex/apollo-15` automatically build and deploy to development.

For a manual deployment, open **Actions → Deploy AiRT2 to DreamHost → Run workflow**.
Select `main` for [production](https://apolloinrealtime.org/) or any other
branch for development. The workflow runs checks before building and publishing.

Set the repository Actions variables `DREAMHOST_HOST`, `DREAMHOST_USER`,
`DREAMHOST_PATH_DEV` and `DREAMHOST_PATH_PROD`, plus the `DREAMHOST_PRIVATE_KEY`
secret. Use separate, non-overlapping web roots on the same SSH account.
`DREAMHOST_PATH_PROD` must name `apolloinrealtime.org` under the SSH user's
home directory. CI creates it if missing and refuses a symlink or a populated
legacy root. It marks the new root with `.airt2-managed` on first deployment.

Both targets mirror the build and remove obsolete files after transfer.
The [deployment script](.github/scripts/deploy.sh) excludes hosting directories
such as `.well-known` and `.dh-diag`. Keep a complete
[rollback copy](tests/e2e/README.md#hosting-and-rollback) before the first
cutover. Media publishing is separate.
