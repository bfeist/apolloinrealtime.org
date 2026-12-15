# Self-hosted video from overlapping Premiere sources

Apollo 15 already uses [direct MP4 playback](../src/README.md) with a separate
soundtrack. The following proposal concerns Apollo 11, 13 and 17.

**Proposal.** Let viewers follow a camera through cuts in the original edit,
watch two simultaneous views, or follow the edited sequence. Every view shares
one mission clock and one soundtrack. Use the Premiere timelines to recover
camera coverage. Keep the renders for timing comparisons and audio extraction,
and retain YouTube for rollback until each mission passes verification.

## What the Premiere projects contain

These candidate revisions under
[`MISSION_DATA/<mission>/Premiere Pro/`](https://github.com/bfeist/AIRT-data-processing/tree/main/MISSION_DATA)
are readable as gzip-compressed XML. Verify which revisions produced the
published edits before processing whole missions.

| Mission | Project inspected                                    | Example sequences                                |
| ------- | ---------------------------------------------------- | ------------------------------------------------ |
| 11      | `A11 Timeline Reconstruction_retimed_3_1_1_1.prproj` | Launch multicam source, retimed mission sections |
| 13      | `A13 Timeline Reconstruction_5_1.prproj`             | Launch, multiangle sources and cuts              |
| 17      | `A17 Timeline Reconstruction_1.prproj`               | 16mm, landing and undocking                      |

Apollo 13 has two sequences named `Multiangle Launch`. One contains cuts.
The other (UID `80c9699f-8337-41a3-b5dc-20a036fc1869`) aligns seven MP4s
on parallel tracks for 173.2 seconds. Each uses source time 00:44:16.260
through 00:47:09.460. The parent launch edit also includes a Mission Control
view, a black layer, titles and muted clips.

Matching files for the old E: drive references exist on Britannia under
`N:\Backup\! Media Files\A13\spacecraft_films_rip\Apollo 13 Disc 1`,
from `Apollo 13 Disc 1.Title4(1).mp4` through `Title4(7).mp4`. All seven
decoded to distinct frame hashes at source time 00:45:40. Confirm camera
identities, historical synchronization, provenance and permission to publish
the individual views before release.

## Recovering camera coverage

1. Parse project copies offline in AIRT-data-processing. Follow object IDs
   through sequences, tracks, items, subclips and media. Preserve raw ticks,
   frame rates and source timecode. Record missing paths and ambiguous
   matches. Verify relinks by metadata and sample frames.
2. Anchor each parent sequence to known GET events. Walk nested sequences
   recursively, applying trims, offsets and speed changes at each level.
   Recover the switched edit and full aligned camera ranges separately.
   A cut away from a camera need not end its coverage. Never extrapolate
   synchronization beyond verified footage.
3. Review hidden and muted clips individually. Exclude slates, graphics,
   timers, duplicates and adjustment layers. Flag replays, slow motion,
   uncertain film timing and unsupported effects for review. Editorial
   placement alone cannot establish when an image was captured.
4. Produce a versioned manifest with three related records.

   | Record           | Fields                                                                                                                        |
   | ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
   | Source           | Stable ID, camera or location label, provenance, media URL and aspect ratio                                                   |
   | Placement        | Source ID, inclusive elapsed start, exclusive end, source in/out, mapping to packaged time, sync confidence and review status |
   | Edited selection | Elapsed interval and preferred placement or composite                                                                         |

   Keep local paths and Premiere IDs in the processing inventory. Use a new
   placement for each reuse or timing change. At normal speed, source time
   equals source in plus elapsed time since placement start. Encode each
   required range once per resolution and reuse it across cuts. Bake complex retiming
   into a derivative or withhold it until verified.

5. Query **all** approved placements covering the current elapsed time.
   Derive automatic dashboard intervals from their union. Compare that union
   with the legacy footage index to find gaps and newly recovered coverage.
   Preserve the published CSVs and YouTube lookup for fallback.

## Recovering 16mm Mission Control inserts

Inventory every use of a Mission Control Center (MCC) film scan over a pool
or lunar surface feed across all three missions. Walk the video tracks of
each published Premiere sequence, including nested edits outside multicam
sequences. The footage index can show one continuous interval even when
the edit cuts to MCC many times.

- **Trace each cut.** Record the sequence, track, scan reel or file, source
  in/out frames, speed changes, elapsed edit interval and underlying feed.
  Give each appearance its own placement, even when the same frames recur.
  Keep missing scans and unresolved cuts in the inventory for review.
- **Make each insert playable.** Reference the exact range in a packaged
  scan when several cuts share a reel. For isolated excerpts or complex
  retiming, export a standalone video-only clip from the scan. Map its
  first visible frame back to the original source and the edit, accounting
  for any handles. Keep the underlying feed separate wherever it survives.
- **Preserve both views.** In edited playback, cut to MCC and return to
  the feed at its current mission time. A viewer following the feed can
  watch it uninterrupted. If only the editorial timing is known, mark the
  insert as edit-only until its capture time can be verified independently.
  Offer it as a synchronized camera only over verified intervals.

Reconcile the inventory against the Premiere cuts for each mission. Every
occurrence should resolve to a playable range or clip, with any outstanding
exceptions listed explicitly before release.

## Viewing simultaneous footage

Default to the edited view in the existing monitor. Offer labeled camera
choices and a side-by-side option when sources overlap. A selected camera
stays visible through cuts until its coverage ends. Then return to the
edited selection or another verified view. Resume the automatic dashboard
when the last camera ends, respecting manual overrides.

Pilot two stable desktop panes with an option to enlarge either view.
On phones, default to one view with a camera selector. Use still previews
for other choices. Decode only visible streams and bound preloading.
Changing cameras must preserve GET, transport, soundtrack, MOCR selection
and the other mission panels. A stalled camera rejoins at the current GET
while the others keep playing.

## Video quality by player size

Package a 480p HLS rendition for small players and test a 360p rendition
for the smallest panes. Keep a higher-resolution rendition where the source
supports it. Preserve the display aspect ratio and never upscale. Smaller
renditions reduce bandwidth and the number of pixels each device decodes,
especially when two cameras play at once.

Default each pane to **Auto**. Choose the smallest rendition that covers
the displayed video dimensions, stepping down if bandwidth is limited.
Reassess each pane independently on resize, enlargement and fullscreen
changes. Offer an **Auto / High** toggle so viewers can request the highest
available resolution even in a small pane. Keep that choice until they
return to Auto. Switching quality must preserve GET, camera and playback
state and leave the shared soundtrack uninterrupted.

## Why separate audio and video?

AiRT2 currently plays long YouTube recordings under the dashboard. The
recordings carry the mission soundtrack even when no footage is visible.
Across the three missions, the footage indexes cover about 70 of 718 hours.
Separating the soundtrack from the pictures could avoid sending video during
roughly 90% of the timeline. Actual savings depend on which moments people
watch, especially during synchronized anniversary events.

Self-hosting would give us control over encoding, seeking and buffering,
and remove the iframe dependency. We would take responsibility for media
availability, browser compatibility and peak delivery capacity.

## Source inventory

| Mission   | Indexed recording time | Indexed footage | YouTube intervals | Available renders                     |
| --------- | ---------------------: | --------------: | ----------------: | ------------------------------------- |
| Apollo 11 |                  224 h |          16.3 h |                29 | Originals not located                 |
| Apollo 13 |                187.3 h |          25.4 h |                25 | 27 files, 329.6 GB                    |
| Apollo 17 |                306.6 h |          28.0 h |                39 | 39 mission files in a 156.9 GB folder |

Recording time uses the bounds in each mission's `videoURLData.csv`.
Footage time counts overlapping `videoSegmentData.csv` intervals once.
Both use elapsed time, including the Apollo 17 clock advance. These are
index measurements. Confirm the pictures and sound against the renders
before treating the index as an edit list.

- **Apollo 13** — `N:\Projects\Apollo\Apollo 13 Project\realtime_renders`.
  FFprobe found 1440×1080 H.264 with stereo PCM in 10 MKVs and stereo AAC
  in 17 MP4s. Compare both versions of GET 001–008 and 120–128 hours for
  content, timing, quality and watermark differences before choosing masters.
- **Apollo 17** — `N:\Projects\Apollo\Apollo 17 Project\Apollo17RenderedVideo`.
  The mission MP4s contain 640×480 or 720×480 H.264 with stereo AAC.
  Exclude the separate VR clip. Inspect display aspect ratios and investigate
  the 210:40:00–218:40:00 render, which runs about 32 seconds longer than
  its indexed interval. Locate the discrepancy before trimming or shifting it.
- **Apollo 11** — The [index](../public/11/indexes/videoURLData.csv) preserves
  SD and HD YouTube IDs for each interval. Continue searching for masters.
  If the uploading account is available, request a [Google Takeout export](https://support.google.com/youtube/answer/56100?hl=en)
  and check recovered files against both sets of IDs, durations and known
  events. Keep the existing player until coverage and quality are confirmed.

## Apollo 13 pilot

**First, reconstruct launch.** Trace the seven placements through the nested
sequences into `A13_ - 001 - 001`. Compare first vehicle motion and other
shared events across the angles and the rendered launch. Record offsets and
uncertainty. Play two verified views across an editorial cut, switch one
independently and seek back into the overlap without restarting audio.
Test the exact start and exclusive end of each placement.

**Test an MCC insert over a continuous feed.** Choose a confirmed 16mm
cutaway from Premiere. Compare the first and last visible film frames and
the return to the feed against the render. Seek into the middle of the
insert and play through its end with the feed selected in a second pane.
Verify that the feed advances throughout and the soundtrack never restarts.
Repeat with a lunar surface feed when testing Apollo 11 or 17.

**Then test GET 055:40:00–056:05:00.** This 25-minute sample exercises the
end of indexed footage at 055:46:28, its return at 055:52:00, the oxygen
tank incident and a source-file boundary at 056:00:00 during footage.
Compare with the original renders and the current player at the same GET.

1. **Prepare media offline.** Keep masters on Britannia and processing tools
   in [AIRT-data-processing](https://github.com/bfeist/AIRT-data-processing).
   Record source paths, checksums, stream metadata and the mapping from
   source timestamps to elapsed mission time. Inspect audio continuity at
   the join, including encoder delay, and preserve stereo channel order.
2. **Package static media.** Test a continuous AAC soundtrack and video-only
   H.264 clips using segmented HLS. Align keyframes across quality levels.
   Include short handles around each cut for seeking and preloading. Record
   the actual media start separately from the visible interval in a versioned
   manifest. Preserve source aspect ratios and avoid upscaling Apollo 17.
3. **Integrate behind a per-mission setting.** Let
   [MissionVideo](../src/components/video/MissionVideo.tsx) select one player
   at a time. Use typed fetchers and TanStack Query for the manifest. Test
   native HLS and a pinned HLS client where needed. Release old media,
   subscriptions and pending loads on seeks, player changes and unmount.
4. **Keep one clock.** Zustand owns GET, transport and realtime mode. Derive
   each media offset by subtracting the elapsed time of its media start
   from the elapsed time of the current GET. Use
   [missionGetToElapsed](../src/app/missionTime.ts) for both values. Apollo 17
   jumps from 065:00:00 to 067:40:00 without a gap in playback.
5. **Protect the listening experience.** Keep audio running through video
   changes and stalls. Respect mute and MOCR selection. Preload upcoming
   footage and resynchronize late video to the current GET. Preserve automatic
   and manual dashboard behavior. Inspect what viewers see when they dismiss
   the dashboard outside indexed footage. Retain any meaningful material
   uncovered by that check before expanding the pilot.

If self-hosted playback fails, report the problem and allow a switch back
to YouTube at the same GET. Stop the outgoing player first. Preserve pause,
mute, channel selection and realtime state. Keep transcripts and navigation
usable when both media sources fail.

## Storage and delivery

See [Serving Apollo video with nginx](09-nginx-video-hosting.md)
for the proposed configuration, bandwidth scenarios, load tests and
[InterServer upgrade paths](09-nginx-video-hosting.md#interserver-upgrade-paths).
Start with InterServer alone. Before buying more bandwidth, test
[sharing video delivery with Britannia](09-nginx-video-hosting.md#sharing-video-delivery-with-britannia).
Keep continuous audio on InterServer and send a measured share of viewers
watching the same event directly to the home Unraid server. Its 2.5 Gbps
fibre connection makes synchronized playback worth testing. One spinning
disk has to handle cache misses when viewers seek to different times.

The current InterServer VPS has 2 vCPUs, 5.8 GiB RAM visible to Ubuntu,
and 1.8 TiB available on its 3 TiB ext4 volume (checked December 13, 2026).
The single-view baseline below fits with room for the pilot and rollback.
Keep encoding offline and size the viewer rollout against measured delivery
capacity and transfer, not just free disk. The following estimates use
decimal GB and average bitrate × elapsed seconds ÷ 8. They
exclude packaging, clip handles, temporary files and retained releases.

| Delivery asset                 | Assumed average bitrate | Estimated size |
| ------------------------------ | ----------------------: | -------------: |
| Continuous stereo audio, 718 h |                128 kbps |          41 GB |
| Higher-quality video, 69.7 h   |                  4 Mbps |         126 GB |
| 480p video, 69.7 h             |                1.5 Mbps |          47 GB |
| **Single-view baseline**       |                         |     **214 GB** |

The baseline counts each moment once and excludes the optional 360p
rendition. At an assumed 0.8 Mbps, adding 360p across 69.7 hours would
cost about 25 GB extra. For multiple cameras, sum the
duration of unique encoded ranges per source after merging reused ranges.
At the two baseline quality levels together, each extra source-hour adds
about 2.48 GB. Seven simultaneous 173.2-second clips total 20.2
source-minutes, or 0.83 GB at those rates. Recalculate the inventory
before deciding whether additional storage is needed.

| Concurrent viewers | Audio only | All watching 4 Mbps video plus audio |
| -----------------: | ---------: | -----------------------------------: |
|                 10 |  1.28 Mbps |                           41.28 Mbps |
|                 50 |   6.4 Mbps |                           206.4 Mbps |
|                100 |  12.8 Mbps |                           412.8 Mbps |
|                250 |    32 Mbps |                           1.032 Gbps |
|                500 |    64 Mbps |                           2.064 Gbps |

The table assumes one visible video per viewer. Two 4 Mbps views share
one audio stream and require 8.128 Mbps per viewer, or 812.8 Mbps for
100 viewers. Two 480p views at the assumed rates would use 3.128 Mbps
per viewer, or 312.8 Mbps for 100 viewers.

These are sustained payload rates. Segment downloads can arrive in bursts.
At the higher rate, 1,000 viewer-hours consume about 1.86 TB. InterServer
[advertises 6 TB of monthly transfer and a shared 10 Gbps port for three
storage slices](https://www.interserver.net/vps/storage.html). Verify the
account allowance and subtract existing traffic; the shared port rating is
not a capacity target. Use actual audience peaks to size a synchronized
playback test.

The existing `media.apolloinrealtime.org` host is Cloudflare-proxied. A
public image request returned HTTP 206 with CORS headers. Verify media
requests separately. [Cloudflare's CDN terms](https://www.cloudflare.com/service-specific-terms-application-services/)
require qualifying services for video delivery outside Enterprise arrangements.
Confirm the account terms before using that route. If needed, evaluate a
DNS-only `video.apolloinrealtime.org` pointing to InterServer, or a CDN
that permits video. A new hostname requires an explicit change to the
current media URL convention, DNS, TLS and nginx configuration.

Keep the existing staging tree under
`N:\Projects\Apollo\media.apolloinrealtime.org`. Use a versioned path such
as `A13/video/v1/` and preserve case. For an authorized pilot upload, follow
the [scoped media sync procedure](../AGENTS.md), verify the remote tree
and compare representative public downloads with staged checksums. Check
playlist and segment MIME types, CORS, caching and range responses. Publish
the manifest only after its assets are available.

## Criteria for expanding the pilot

- Compare the same GET and panel on production and the pilot in desktop,
  tablet and phone layouts. Include real mobile playback, audio startup
  after a user gesture and return from the background.
- Verify continuous sound through the sample's cuts and file join. Check
  drift against recognizable events after repeated seeks and a long play.
  Record startup delay, seek recovery, audio/video offset and stalls.
- Compare 360p, 480p and higher resolution at the same GET in one and two
  panes. Measure bytes transferred, decode load and dropped frames, and
  check visible detail. Verify which segments Auto fetches as each pane
  grows or shrinks, then toggle High and back to Auto during playback.
- Exercise paused deep links, rapid scrubbing, Sync, mute, MOCR switching,
  dashboard overrides and missing segments. Verify no duplicate audio,
  stale footage or sustained video downloads in audio-only stretches.
- Compare synchronized load against measured server capacity and the
  transfer budget. If sharing delivery, disconnect the home origin during
  playback and verify uninterrupted audio and recovery at the current GET
  within the VPS budget. Test rollback before enabling a mission.
- Expand to long Apollo 13 audio-only spans and full-mission
  playback. Then verify Apollo 17's clock jump and Apollo 11's recovered
  sources independently. Retain YouTube for any mission with unresolved
  coverage, playback or capacity issues.
