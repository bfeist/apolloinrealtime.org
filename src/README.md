# Source walkthrough

The application uses React, TypeScript, React Router, Zustand, and TanStack
Query. It builds to static files with Vite; mission assets and media retain
their existing URLs.

## Start with these files

1. [`app/missionApp.ts`](app/missionApp.ts) mounts React.
2. [`App.tsx`](App.tsx) supplies the query client and router. Mission route
   loaders initialize the shared clock and deep-link state before mounting.
3. [`pages/MissionPage.tsx`](pages/MissionPage.tsx) composes the mission shell,
   controls, and panels. [`pages/LandingPage.tsx`](pages/LandingPage.tsx) owns
   the original mission-selection page.
4. [`components/`](components/) contains feature JSX, local interaction state,
   and the effects that connect media or canvas engines to React.

The registry in [missions/index.ts](missions/index.ts) supplies both the
Vite HTML entries and client routes. Apollo 15 starts on Mission Control and
Transcript. The Commentary tab follows the Flight and Lunar Surface Journals.
Journal links open separately. Search uses the visible wording and selects the
matching passage even when several notes share a timestamp. The dashboard uses the PAO distance and velocity
index, switching to a Moon reference at 063:55:20 and back to Earth at
238:14:54. Between lunar orbit insertion and trans-Earth injection it shows
Endeavour’s revolution number from `orbitData.csv`, including during the surface stay. During gaps
in footage the monitor shows a faded, centered mission insignia behind the
status readouts. The dashboard spans the video monitor. The separate Photography tab
follows GET using the shared photo index. Apollo 15 flight IDs already include
the AS15 prefix.
Apollo 15 supporting rows leave column three empty and point column four
at a single full-resolution file in `A15/images/supporting/` for all viewer sizes.
Apollo 17 keeps its separate supporting image sizes.
The mission patch is the
[NASA insignia](https://commons.wikimedia.org/wiki/File:Apollo_15-insignia.png).

Apollo 15 uses the shared Transcript, Mission Milestones, Commentary and search components.
The main transcript comes from the reconciled AFJ, ALSJ, technical air-to-ground
and Public Affairs sources. The processing exporter applies editorial decisions
and uses matched audio onsets where available. Other rows retain source times,
including approximate PAO announcement times. The separate Mission Control
channel transcripts use speech recognition.

Apollo 15's [MissionAudio](components/audio/MissionAudio.tsx) follows fractional
GET independently of the visible panel. Its default programme uses the half-open
edits in `public/15/indexes/sgAudio.json`, including scheduled CAPCOM intervals. Selecting
a channel or following a valid channel link switches listening mode. Returning
to the programme preserves the console selection. Only the active audio element
plays while the other cues the next cut. Explicit seeks and recording changes
cue immediately. To avoid repeated interruptions on devices with delayed
audio output, both Apollo 15 listening modes correct drift only when it
exceeds 750 ms for one second of uninterrupted playback. Automatic corrections
are at least five seconds apart within the same playback interval. The MOCR
panel still drives its own audio for Apollo 11 and 13.

Setting `hostedVideo` to true selects [HostedVideo](components/video/HostedVideo.tsx)
in place of the YouTube player. The [manifest adapter](data/videoClips.ts)
validates `videoClips.json`. TanStack Query caches the full collection and
derives the current selection using the simulation preference in Zustand.
The dashboard follows the union of the selected intervals. The navigator
draws the original overlapping placements on each tier.

Each [camera](components/video/clipPlayback.ts) subscribes to fractional GET.
It is active for `start <= GET < end` and seeks to
`offset + (GET - start) * rate`. At the current 1× mission speed, the native
playback rate is the clip rate. Explicit seeks and pauses cue the exact
position. During playback, correct drift above 180 ms at most once a second
when the camera is ready. Muted players release their sources when hidden
or replaced. A failed camera can retry independently of the soundtrack.
The first real camera by start time wins ties against simulations. Manual
choices persist while covered. Split view mounts at most two streams.

For Apollo 15 the recording index gives each mapped channel its own coverage
ranges and file offsets. Audio and waveform use the same origin, computed as
segment start GET minus offset in the retimed file. This keeps both aligned
when a recording spans a break. Speech activity uses one-second bins measured
from the first covered GET. See [local media preview](../README.md#apollo-15-media).

## Apollo 11 and 15 lunar surface

Only Apollo 11 and 15 enable `features.surface`. Apollo 11 uses the single
crew status interval starting at GET 109:19:18, the On the Surface stage,
and `A11/surface/{map,crew}.json`. Its detail layer includes the overview.
Armstrong and Aldrin appear at the ladder and porch calls at 109:22:50
and 109:40:27. The camera follows Armstrong by default. Eagle shares the
generic lunar module model with Falcon. Apollo 17 awaits retiming.

[Regional terrain](components/surface/horizon.ts) reads each site's
`surface/horizon/results.json` and `small.i16.gz` (11) or `fine.i16.gz` (15).
These come from `MISSION_DATA/<id>/catalog/horizon` and `.local/horizon/<id>`
in AIRT-data-processing. The LOLA and SELENE regional heights extend the
curved LROC foreground in a separate render pass. Missing regional data
leaves the local terrain available with a warning.

### Apollo 15

[SurfacePanel](components/surface/SurfacePanel.tsx) uses the crew status
index for the three surface EVAs and the stage index for landing and ascent.
`&view=surface` restores the panel alongside GET and any selected listening
channel. Apollo 15 links also restore the selected surface view with
`&view=surface-tv`, `&view=surface-photos` or `&view=surface-overview`.
Outside a moonwalk, the panel offers a button for each surface EVA
that seeks the shared mission timeline to its crew status start time.
Hovering any navigator tier previews its cursor time on the surface alone.
Leaving the navigator restores the current GET, including elapsed playback
time. A click seeks the mission as usual.

[Photo indicators](components/surface/photos.ts) use `public/15/indexes/surfacePhotos.json`
on Apollo 15. Generate it with `research/spatial_media/surface_photos.py` in
AIRT-data-processing. Each blue dot marks the estimated photographer position
at exposure GET. Show the records through the displayed GET for the current
walk or Falcon session, including navigator previews. A gold sector shows
the selected camera’s horizontal field of view. Its radius changes with zoom
and does not measure range. Click a dot to seek to its GET and open that
scan at full opacity. When shots share a point, the current frame takes
priority, then the latest exposure there. Use the arrows to step through
the stack, including all 22 shots of the Station 7 panorama.

[Surface photography](components/surface/photoMode.ts) follows the displayed
GET by default. **Overview** in the mode selector returns directly from
photos or TV to the traverse orbit at the same GET. It stays selected
during playback until you choose **Photos**, **TV** or a photo marker.
The selected mode is light blue. Inactive modes are grey. When playback
or a seek reaches a new exposure or a new run of projected TV, the
corresponding inactive button flashes blue for one second, like the
original Commentary tab. Reduced motion uses a steady highlight for that
second. After the flash, the grey **TV** button keeps a light blue border
while a projected view is available. Timeline previews leave both cues
unchanged. The viewer reads the TV
position index in all three modes and decodes surface TV only in TV mode.

**Exit 3D** at the upper right of the projected photo returns to an overhead
view with a resizable inset. A cyan line connects the inset to the pin.
Choose **View 3D** beside **×** or click the image to return to the camera
view. Scans without a camera direction open as flat images and omit the
3D controls. Drag the lower-left handle to resize the inset.
**×** on the small inset hides photos and
restores the traverse orbit. Escape steps back the same way. These actions
leave GET unchanged. Playback respects the chosen view. **Photos**
resumes at the displayed GET and the camera icon below **Reset view**
toggles photo markers and directions when exploring the terrain.

[Camera projection](components/surface/photoView.ts) aligns the 798 scans
with estimated fields of view using four calibrated corner rays. The lens is
typically 1.4 m above the sampled terrain. The stand-up EVA uses 7 m and
window views use 5 m at Falcon. Drag to rotate in place and zoom. Blend
the image with the landscape using the slider or switch between **Terrain**
and **Photo**. Shadow-derived views display **Shadow estimate**. Other
less certain fits display **Approximate**. The 350 position-only scans open
as large prints above the map. Five disputed locations (11867–71) have
no pin or connector. The terrain remains usable if a scan fails to load.

Use the mission Play button for automatic progression or the arrows to seek
directly to the previous or next exposure. The left arrow shows elapsed time
since the previous scan and the right counts down to the next in MM:SS.
Both follow the displayed mission time and stop when playback pauses.
Frames sharing a GET appear in index order,
up to four seconds apart, starting with the requested frame on a photo seek.
Shorter gaps divide the available time evenly across the group.
These are display intervals only. The catalog and mission clock stay unchanged.
During playback a break over 60 seconds, a move over 100 m or a session change returns the
camera to the traverse after an eight-second hold. Between walks the EVA
jump buttons remain available. Timeline jumps between distant
exposures also pass overhead. Arrow steps skip that detour. The 1024 px scan fades in at the lens and the
next scan preloads up to five seconds ahead. Reduced motion skips the flight
and fade.

[Surface TV](components/surface/tv.ts) shares GET with **Photos**. The arrows
beside the location jump to the previous or next fixed camera position.
The countdown runs to the last available picture there, including any
breaks in the recording. **Next view** seeks to the next projected stretch
lasting at least four file seconds. Drag or zoom to explore the panorama,
then use **Follow TV** to center the changing field of view. Escape returns
to the previous photo or overview mode. The main navigator scrubs the picture.

[Playback](components/surface/tvPlayback.ts) drives silent video from the
existing clip manifest. Hover opens a second spatial decoder on demand.
Its blue frame sits above the amber playback frame at the same pivot.
A preview from another pivot temporarily hides the playback layers.
Leaving the timeline releases the preview without seeking either the
playback video or the main monitor.
[Projection](components/surface/tvView.ts) uses the displayed frame time,
a 640 × 480 square-pixel calibration and the estimated lens height at
each stop (default 1.6 m).
The amber frame marks the current picture. **Trail** retains up to 64
visited playback views. A committed rewind trims future frames and a
camera change clears them. Preview frames never enter the trail. The [trail mask](components/surface/tvMask.ts) compares
overlapping ground after a pan or zoom. It hides bright and changing
patches and requires displacement on the raster. The first frame supplies
a reference. Dark suits and interference can still leave traces. The live
picture is independent of this filter. A skyline match describes
local contour agreement. Estimates also use motion and shared features.
During a signal loss or recording gap the last terrain view and trail
remain at a fixed site. A seek into a gap can use a neighbouring measured
direction for the terrain alone. “No terrain fix” leaves the unplaced
picture on the main monitor. A site with no directions uses the map. See the processing repository's
`MISSION_DATA/15/catalog/spatial_media/tv.md` for the scan and generation
of `public/15/indexes/surfaceTv.json`.

[Tracks](components/surface/tracks.ts) use the LROC reconstruction in
`MISSION_DATA/15/catalog/surface/` in AIRT-data-processing. The app index
`public/15/indexes/surfaceCrew.json` is a verbatim copy of `crew.json`
from commit `f0f6d0e`. The rover and map manifest live under `A15/surface/`
on the media host. All tracks already use GET seconds. The transcript and
milestones supply descent cutoffs because the first fixes include time in
Falcon. Each visible leg interpolates independently. Irwin’s EVA 2 times come from an estimated path. The orbit target defaults to Falcon until the rover is visible, then
tracks the rover even when parked. A click or tap selects a marker to follow.
The viewer retains the selection during timeline previews and temporarily
uses the default target while the selected track is hidden. Moving the pivot
preserves the chosen angle and zoom. Escape clears the selection, and Reset
view also restores the original orbit.

The lazy Three.js viewer uses east, up and south in metres. TanStack Query
loads the valley overview and nearby LROC terrain and orthophoto tiles.
The viewer loads 0.5 m imagery around the orbit target at every angle and
zoom. Each tile refines the valley independently. Its 2 m elevation data blends
back into the valley at exposed edges because the two LROC surveys differ by
several metres. Beyond detailed coverage the viewer uses 1.2 m valley imagery
locally and the overview out to the valley boundary. White dashed tracks and 3D markers sample the displayed
terrain and share its depth buffer. Ground rings mark Falcon and the rover.
Scott wears a red stripe and Irwin a white one. Only the compass and scale use
the 2D overlay. Credit NASA/GSFC/Arizona
State University, [LROC](https://lroc.im-ldi.com/featured_sites/apollo-15/temporal-traverse).

The two vehicle GLBs in `public/15/models/` are simplified, vertex-colored
versions of the Apollo 3D archive's SketchUp `rover.obj` and
`lunarlandernofoil_carbajal.3ds`. Run [vehicles.mjs](../scripts/surface/vehicles.mjs)
with Node to regenerate them. The procedural markers remain as loading and
error fallbacks. Vehicle and crew symbols enlarge at valley scale for visibility.

## State and data are separate

[`store/missionStore.ts`](store/missionStore.ts) holds the selected mission
time (GET seconds), playback/mute state, selected tabs/channel, and shared
actions. Subscribe only to the fields a component uses:

```tsx
const seconds = useMissionStore((state) => state.seconds);
const seek = useMissionStore((state) => state.seek);
```

A timestamp button calls `seek(seconds)`. The store updates, and subscribed
components derive their current transcript row, photo, telemetry, and media
position from that same time. The route owns the ticker; the pure
[`app/playback.ts`](app/playback.ts) clock measures elapsed time. In realtime
mode the same store follows the UTC replay schedule on each tick and seeks
media when that schedule wraps. Pausing or seeking exits realtime mode;
`syncRealtime()` joins it again. Components
must not start independent mission clocks. Keep drafts, disclosure state,
and other component-only interactions in `useState`.

Fetched data follows the pattern used by `../issirt`: typed fetchers in
[`api/dataFetchers.ts`](api/dataFetchers.ts), query hooks in
[`api/useMissionData.ts`](api/useMissionData.ts), and a shared
[`api/queryClient.ts`](api/queryClient.ts). Fetchers reuse the parsers in
[`data/`](data/); mission keys prevent one mission's records from appearing
in another. Components render query loading/error states and derive current
entries from query data plus GET. Do not copy query results into Zustand.
Specialized sample, biometric, and MOCR queries live alongside those components.
Apollo 15 and 17 transcript geology links join `geoData.csv` to utterances by time ID
and literal transcript token. The geology overlay reuses the local sample photo,
compendium, and paper indexes while fetching current specimen metadata from
NASA's lunar sample API through TanStack Query.

Mission config selects the Astromaterial Samples tab. Apollo 11 uses
`samples: "collections"`. Omit the field for missions without lunar samples.
`samples: "traverse"` enables transcript bag links and lazy-loads
`geosamples/TraversePanel`. Its guide lives in `public/<id>/indexes/geoSampleGuide.json`.
Use `public/17/indexes/geoSampleGuide.json` as the template for the introduction, catalog note, sample names,
search keywords and ordered stops. Bag assignments take precedence over the
first sample number, then its NASA site. The required `other` stop catches
unmatched entries. EVA zero denotes unassigned returns. Filters use only
populated stops and inventory materials.

Apollo 15 uses the processing repository's `scripts/samples/refresh.py 15`.
With `sampleMetadata: true`, `geoSampleMetadata.json` supplies the NASA
mission snapshot when live details are missing. Independent photo and page
flags keep photographs accessible for residues with no individual record.
The guide can supply `notes` keyed by sample number for lab renumberings
and differences between NASA and the mission record. A time without a
transcript phrase enables a jump from the sample browser only. The
**Other returns** group collects records without a defensible time.

The CSV files remain under `public/<id>/indexes/`. For Apollo 17,
`traverse.ts` groups all rows of `geoData.csv` by EVA, stop and container,
including untimed returns. It joins by five-digit sample number to
`public/17/indexes/geoSampleInventory.csv`, a snapshot of the [NASA Lunar Sample and Photo Catalog](https://curator.jsc.nasa.gov/lunar/samplecatalog/)
mission search for Apollo 17 (December 2026). Run the adjacent processing
repository's `scripts/samples/refresh_apollo17.py` to stage the inventory,
photo indexes and bibliography together. See its `scripts/samples/README.md`
for refresh and review commands. NASA lists 756 records, 26 without a mission bag link.
Bag 570 adds 79530–79534. Bags 457 and 458 share a list, so count distinct
numbers. Times identify mission references and can follow collection.
Stop names follow mission milestones. The descriptions draw on the station
accounts and sample tables in [USGS Professional Paper 1080](https://pubs.usgs.gov/publication/pp1080)
and the mission transcript. For the drive to Camelot, see LRV-7 and LRV-8
(pp. 106–109) and GET 146:13:35–146:13:50. The [LPI geology overview](https://www.lpi.usra.edu/lunar/missions/apollo/apollo_17/samples/)
provides the context for the featured specimens.

Source CSV row order is not guaranteed. Text adapters build chronological
indexes and rebuild their matching time-ID maps; records with unusable
timestamps are omitted from timed views. Telemetry is sorted before deriving
its intervals, and footage lookup handles overlapping intervals. These
normalizations leave the preserved source assets unchanged.

[`app/anniversary.ts`](app/anniversary.ts) derives calendar anniversary copy
from the mission's UTC launch date and shared clock bounds (`-countdownSeconds`
through `missionDurationSeconds`), including prelaunch and post-splashdown
coverage. The year increments at the first recording's anniversary. During that window,
`missionRealtimeGet` aligns Now and realtime links with the historical date.
Outside it, `missionRealtimeGet` projects onto whole-day replay cycles anchored
to the next anniversary start. It rounds coverage up to whole days and repeats
part of the final day to fill the gap, preserving UTC time of day. Unlike the
original `getNearestHistoricalMissionTimeId` day-of-month tables in the adjacent
mission `index.js` files, it has no month-end overflow or calendar-month resets.
The first replay after an anniversary may be partial when the yearly anchor
changes; regular cycles include all recordings. The anniversary start always
resets scheduled playback to the first prelaunch recording.

[`app/missionTime.ts`](app/missionTime.ts) converts historical GET to true elapsed
time. Apollo 17's original `setAutoScrollPoller` and transcript at GET 064:33:06
establish the clock advance at 65 elapsed hours to GET 067:40:00. The shared
clock, dates, schedule, and media offsets use this conversion; datasets and
links retain historical GET. Seeks into the skipped interval canonicalize to
067:40:00. The original date helper's 64-hour threshold is not used.

[`app/pageMetadata.ts`](app/pageMetadata.ts) supplies both the static HTML heads
and route metadata during React Router navigation. Vite builds the landing page
and three mission entries from one template with shared bundles. Apache serves
each directory's own index so share previews work before JavaScript executes.

Photo links, gallery selections and photo search hits pass the photo ID alongside
GET to disambiguate shots taken at the same time. The selection lasts until the
next photograph interval or another seek. Time-only seeks select the last shot
at a given GET. Mission Control uses React Activity to suspend subscriptions and
release audio when hidden, preserving the transcript view for the next visit.

## Where to make changes

| Change                                               | Start here                                               |
| ---------------------------------------------------- | -------------------------------------------------------- |
| Mission layout or visible controls                   | `pages/MissionPage.tsx`, co-located `*.module.css` files |
| Transcript, photography, dashboard, or another panel | Corresponding folder in `components/`                    |
| A shared user action                                 | `store/missionStore.ts`                                  |
| CSV format or time-indexed lookup                    | `data/` and its unit tests                               |
| Fetching or caching mission data                     | `api/`, or the feature's query hook                      |
| Mission-specific labels, bounds, or URLs             | `missions/` and `types/`                                 |
| Navigator/YouTube behavior                           | `engines/` and the component that owns the integration   |

React renders UI. Canvas renderers and browser media APIs remain imperative
leaf integrations: create them in effects using refs, synchronize them with
store state, and clean up timers/listeners/media on unmount. Pure helpers
remain separate from JSX where that makes parsing and timeline logic easier
to understand and test.

Run `npm run check` and `npm run build` after changes. For UI behavior, run
the applicable Playwright checks in `tests/`; compare the same mission, GET,
viewport, and tab against the existing app. Runtime assets in
`public/{11,13,17}/` are read-only during application work. The full experience
and preservation contracts are in [`docs-plan/`](../docs-plan/README.md).
