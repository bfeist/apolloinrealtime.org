# Product intent and documentation map

Apollo in Real Time lets visitors experience historical missions as they
unfolded. Mission time connects recordings, transcript, commentary,
photographs, and operational context on one screen. Visitors can listen
continuously, jump to a milestone or photograph, explore a Mission Control
channel, and share that exact moment.

AiRT2 consolidates Apollo 11, 13, 15, and 17 in one implementation while preserving
their real differences. Apollo 13 is the first reference for shared changes, not
a substitute for checking Apollo 11 and 17.

## Product standard

The experience must remain recognizable, complete, and usable. Modest visual
differences are acceptable; broken layout, missing visualizations, generic
replacement content, or decorative no-op controls are not. Architectural
tidiness and passing tests support acceptance but do not establish it alone.

Use live [Apollo 11](https://apolloinrealtime.org/11/),
[Apollo 13](https://apolloinrealtime.org/13/), and
[Apollo 17](https://apolloinrealtime.org/17/) as references. Enter past the
splash, then compare the same GET, viewport, and selected panel. The homepage
reference is [apolloinrealtime.org](https://apolloinrealtime.org/) itself.

## Experience contract

| Surface                            | Observable acceptance                                                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Entry and identity                 | The original homepage content and mission identity are preserved. Start controls enter the correct mission, and deep links reach the requested moment without being overwritten.                                                     |
| Header and navigator               | Mission patch/title, historical date, editable GET, and useful three-tier timeline stay visible and readable. Every seek source updates the shared mission time.                                                                     |
| Desktop composition                | Video/dashboard and text occupy the left area; Apollo 11/13/15 have a narrow channel strip; photography or MOCR occupies the large right area. Apollo 17 uses the width without an empty channel column.                                |
| Video and dashboard                | Video occupies the upper-left monitor beneath the dashboard layer. Automatic and manual dashboard visibility follow actual footage intervals. Mission day, stage, crew status, telemetry, and biometrics represent the selected GET. |
| Transcript, milestones, commentary | Tabs show real content, current rows follow GET, timestamps seek, long data remains performant and scrollable, and manual browsing is not constantly pulled away.                                                                    |
| Photography                        | Correct photos, captions, attribution, and source links load. The active photo follows GET, thumbnails seek, and images remain contained without distortion.                                                                         |
| Search and controls                | Search results navigate to real moments. Play/pause, sound, dashboard, share, fullscreen, and help controls perform their advertised actions.                                                                                        |
| Shared time and links              | Typed GET, navigator, transcript/TOC/commentary/photo/search seeks, and `?t=` links agree. Apollo 11/13/15 `?ch=` links select a valid channel after asynchronous MOCR loading.                                                         |
| MOCRviz                            | Apollo 11/13/15 show their real Mission Control room positions, channel information, recording waveform/playhead, activity, and transcript where available. Selection, audio, visualization, and mission time stay synchronized.        |
| Responsive behavior                | Desktop, tablet, and phone users can reach every applicable panel and control without page overflow, overlap, clipped labels, or empty fixed-size panes.                                                                             |
| Failure states                     | Missing recordings/transcripts and third-party failures are reported truthfully without fabricating data or destroying the rest of the experience.                                                                                   |

## Mission differences

| Mission   | Required distinct behavior and data                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apollo 11 | Its own MOCR positions, channel catalog, tapes, activity, and transcripts; lunar photography and astromaterial/sample content.                                 |
| Apollo 13 | Its own MOCR positions, channel catalog, tapes, activity, and transcripts; mission-specific trajectory/dashboard and spacecraft information; no lunar geology. |
| Apollo 15 | Space-to-ground plays by default with scheduled CAPCOM fallback. Mission Control initially highlights CAPCOM right (15). Choosing a channel switches audio until the listener returns to space-to-ground. Transcript opens beside Mission Milestones. The human-source transcript, dashboard, milestones and Photography tab follow GET. Photo links open Photography. Bag announcements open the geology overlay. Astromaterial Samples groups the collections by EVA and station. Channel transcripts and speech activity are automated. |
| Apollo 17 | No current MOCR dataset or channel strip; lunar-surface content plus Cernan/Schmitt heart-rate and metabolic-rate data. Transcript bag-number links open the original geology sample overlay with returned samples, NASA metadata, photography, catalogs, and papers. |

The discarded A13 `spacecraft_dev/` prototype is not the production spacecraft
information panel. Shared code must never substitute one mission's data for
another. Future missions opt in only when real datasets are available.

## Architecture and scope

- React with strict TypeScript, ESM, and Vite. React Router composes the landing
  and mission pages; JSX components own the rendered shell and feature panels.
- `src/store/missionStore.ts` owns shared GET, transport, tab selection, and
  seek actions. It uses the pure clock in `src/app/playback.ts`; components
  subscribe through Zustand selectors and do not create local clocks. Route
  initialization happens before mounting, so data requests cannot overwrite
  a newer user seek.
- Mission entry anniversaries begin at the first prelaunch recording and end at
  the mission's final covered GET, including post-splashdown recordings. The
  elapsed-year label increments at that start and reads “Exactly N years ago”
  until the coverage endpoint. During it, Now follows the historical calendar
  date. Outside it, scheduled repeats preserve today's UTC time of day and
  cover the full recording window. The replay period rounds coverage up to
  whole days (A11: 10, A13: 8, A17: 13); unused hours repeat part of the final
  day. Repeats are anchored to the next anniversary's coverage start, when
  playback resets to the first recording. After anniversary coverage ends,
  the next year's schedule may be joined partway through a replay.
  Now, Sync, and playing a realtime link follow this schedule continuously,
  including while crossing its boundaries. Pause or any manual seek leaves
  the schedule; Sync rejoins it. Month ends, New Year, DST, and viewer time
  zones do not change the UTC schedule.
  UTC boundaries derive from the shared clock's full recording bounds.
  Apollo 17's GET advances from 065:00:00 to 067:40:00; convert GET to true
  elapsed time before calculating UTC dates, recording duration, or media
  offsets. Its final GET 305:49:40 corresponds to December 19 at 20:42:40 UTC.
  This retains the original sync's coverage-window and UTC-clock intent
  without its inconsistent countdown literals and day-of-month folding.
- TanStack Query owns remote data. `src/api/dataFetchers.ts` calls the existing
  typed adapters, and `src/api/useMissionData.ts` exposes mission-keyed query
  hooks, following the fetcher/hook pattern in `../issirt`. Static mission
  indexes are cached; optional panel queries load on demand. Local component
  state owns transient details such as disclosures and text input.
- Imperative media and canvas engines stay behind React refs and effects with
  cleanup. Do not rebuild panels with DOM factories, legacy app scripts,
  jQuery, peaks.js, or legacy-global shims. Paper.js remains vendored for the
  navigator. Keep dependencies pinned and deploy only static HTML/CSS/JS.
- Apollo 11, 13 and 17 use `videoURLData.csv` for YouTube recordings and
  `videoSegmentData.csv` for footage intervals. Apollo 15 uses
  `A15/video/videoClips.json` for synchronized, silent MP4s with camera selection
  and split view. The union of visible clips controls automatic dashboard
  visibility. The navigator draws overlapping cameras separately.
- The shell owns available space. Media aspect ratios cannot enlarge grid tracks;
  scrollable descendants use zero minimum sizes and the grid prevents content
  width from causing overflow.
- MOCR audio, waveform, activity, room coordinates, and transcripts use the
  correct mission roots and original data. The faded 746×419 room image must be
  paired with its matching positions.
- Apollo 11's Lunar Surface tab follows Armstrong and Aldrin at Tranquility
  Base. Regional terrain extends to the horizon on Apollo 11 and 15.
  Apollo 17's surface viewer remains disabled pending retiming.
- Apollo 15's Lunar Surface tab tracks reconstructed moonwalks and rover
  travel on LROC terrain at the current GET. The camera follows Falcon until
  rover deployment, then the rover. Selecting a marker follows that object.
  Irwin's second traverse lacks timing and is omitted.
- MOCRviz, spacecraft, and samples are lazy right-column panels. Apollo 17
  biometrics use the shared GET inside the dashboard.
- Preserve `/{11,13,17}/` routes, GET/channel links, media paths, metadata, and
  share previews. Keep one shared style system with explicit mission differences.
  The separate mobile apps, A13 `spacecraft_dev`, and A17 `nominee` remain retired.
- Apollo 8, 9, 10, 12, 14, and 16 are separate future work. Additional missions
  require real datasets and recordings; pipeline modernization is also separate.
- Vite route normalization applies only to application routes. Development
  endpoints such as `/@vite/client` must survive.
- Browser interaction and visual inspection remain required; DOM presence and
  unit tests do not prove product completeness.

## Where to work

| Location                               | Responsibility                                                      |
| -------------------------------------- | ------------------------------------------------------------------- |
| `src/app/missionApp.ts`, `src/App.tsx` | React bootstrap, router, query provider, and route initialization   |
| `src/pages/`                           | Landing page and shared mission page composition                    |
| `src/components/`                      | Shell, controls, and feature panels; local state and engine effects |
| `src/store/missionStore.ts`            | Shared mission clock, transport, navigation, and user actions       |
| `src/api/`                             | Typed fetchers, mission query hooks, and query cache                |
| `src/app/deepLink.ts`                  | GET and channel URL handling                                        |
| `src/missions/`, `src/types/`          | Mission configuration and typed data contracts                      |
| `src/data/`                            | Mission CSV adapters and time-indexed lookup                        |
| `src/engines/`                         | Navigator and YouTube integration                                   |
| `src/styles/`, component `*.module.css` | Global tokens, shared shell modules, and co-located feature styles |
| `public/15/` | Generated mission indexes, recording ranges and Apollo 15 artwork |
| `public/{11,13,17}/`                   | Read-only assets and data used by the typed app                     |
| [AIRT-data-processing](https://github.com/bfeist/AIRT-data-processing) | Raw mission data, processing tools, and archival scripts |
| Adjacent Apollo repositories           | Original website and processing source; browser references          |
| `tests/`                               | Unit and browser interaction tests                                  |

## Documentation authority

1. This document — current product and experience contract.
2. [visual-reference.md](visual-reference.md) — layout, control, and
   production-comparison reference.
3. [04-data-and-content-strategy.md](04-data-and-content-strategy.md) — current
   data/media rules and preserved processing material.
4. [07-repo-and-git-strategy.md](07-repo-and-git-strategy.md) — provenance and
   reference-tree preservation.

See [src/README.md](../src/README.md) for the source walkthrough and examples
of the state/data flow.

The [self-hosted video proposal](08-self-hosted-video.md) explores simultaneous
camera views recovered from Premiere, starting with Apollo 13 launch. It does
not change the current playback contract.

The [Dockview proposal](10-dockview.md) uses Apollo 15 to explore how a
visitor could keep two views open together while the mission plays.
It includes a [tab study](dockview-tabs.svg) and leaves the current
layout contract in place.

When browser or source behavior contradicts prose, investigate the live evidence
and correct the documentation. Git retains removed historical analyses and
completed recovery narratives.
