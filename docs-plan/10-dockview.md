# Seeing two things at once in Apollo in Real Time

**Design proposal for Apollo 15.** Keep the screen a visitor sees today.
Give the existing right-hand buttons one extra ability.
Someone looking at a photograph can pull **Lunar Surface** alongside it and
keep watching both as the mission unfolds.

I'd try Dockview in the right-hand area only. Keep the navigator fixed,
let the video monitor handle its own camera splits and make audio a single
choice across the whole screen. Use this design for Apollo 11 and 13 as
they adopt Apollo 15's media model.

The best part of this interface is that the visitor can do absolutely
nothing after pressing Play. The picture changes, someone speaks, a line
lights up, a photograph appears. That works because the visitor already
knows where to look for the next thing. A second view is valuable when it
lets someone follow a connection they have just noticed.

**Let the mission change what is in a panel. Let the visitor decide where
the panels are.** This one rule covers a camera coming online, a gap in the
recordings, an astronaut speaking again and the end of a moonwalk.

## Start at Elbow Crater

In the [local Apollo 15 preview](../README.md#apollo-15-media), open
[GET 122:15:25, frame AS15-85-11416](http://localhost:5173/15/?t=122:15:25&img=AS15-85-11416).
Jim Irwin says “Watch your shadow.” The photograph shows Dave Scott's shadow
beside the sample. The television picture, transcript and photograph are
already together. Three photographs share this estimated time, so the frame
number matters.

1. **Where were they standing?** Drag the grip on Lunar Surface to the right
   edge of the photograph. Photography stays put and the surface reconstruction
   opens beside it at the same GET. The video, transcript and audio continue.
   No need to open the map first and lose sight of the photograph.
2. **What did they pick up?** At 122:15:56 Irwin says “Number 156.” Select
   the underlined words. As today, seek to the announcement and show the
   information for [samples 15065 and 15901](../public/15/indexes/geoData.csv)
   over the right area. Dismissing it returns to both views at the current
   time, with the same split and map viewpoint. The photographs have kept
   pace with the mission.
3. **Back to watching.** Choose **Return to tabs** on Lunar Surface.
   Photography fills the right side again. Nothing about playback changes.

This is the first interaction I would build and put in front of people.
It connects a remark, a shadow, a location and a piece of the Moon in
31 seconds. It also gives us a demanding test of links, overlays and timing.

## Keep the buttons

![Tab study showing the current Apollo 15 buttons, a subtle left grip, and Lunar Surface moved alongside Photography](dockview-tabs.svg)

*Detail of the right-hand controls. The two black areas stand in for the
photo viewer and terrain. The proposed grip adds eight pixels per button.*

Use the app's [existing button styles](../src/styles/controls.module.css)
for the actual tabs. Keep the uppercase Oswald labels, top-left alignment,
38 px height, 2 px gaps, rounded corners, inset shadows, gray faces and
blue selected state. Each visible group has one blue tab. Keep the black
monitor surrounds. Omit generic window titles, close crosses, plus buttons,
layout toolbars and permanent drop targets.

| Gesture | Result |
| --- | --- |
| Click the label, including on a movable tab | Select it exactly as today. A slight wobble still counts as a click. |
| Point at the six recessed dots on the left | The dots darken, the cursor changes to a hand and a hint says “Drag to compare or click for options.” Keep the hit area larger than the dots. |
| Drag from the grip | After a small movement threshold, outline just the available destination in Apollo blue. Preview the space it will occupy. Leave the actual panes still until release. |
| Click the grip, or press Shift+F10 on the focused tab | Offer the same moves, such as **Show beside Photography**, **Show below Photography**, or **Return to tabs**. Give the grip its own accessible name and keyboard target. |
| Drag the divider or use its arrow keys | Resize within readable limits. Show a thin line with a wider invisible hit area. |
| Escape or drop outside a target | Cancel without switching tabs, seeking or leaving a floating panel. Return focus to the source. |

No setup screen or editing mode. Mention the gesture once in **How to explore**.
When a split exists, put a small, labeled **Return to tabs** action at
the far end of the second group's header so the way back is visible.
Keep the tab and menu button as sibling controls. Announce a successful
move to assistive technology and retain a visible focus ring.

## How much of the screen should move?

```text
Apollo 15 on arrival                       Comparing during EVA 1
┌─────────────────────────────────────┐    ┌─────────────────────────────────────┐
│ Patch · date · GET · navigator      │    │ Patch · date · GET · navigator      │
├───────────────┬───┬─────────────────┤    ├───────────────┬───┬────────┬────────┤
│ Video / status│ C │ Mission Control │    │ Video / status│ C │ Photo  │ Lunar  │
│               │ H │ Audio           │    │               │ H │ + rail │ Surface│
├───────────────┤   │                 │    ├───────────────┤   │        │        │
│ Play · source │   │ Room, activity, │    │ Play · source │   │        │        │
│ Transcript    │   │ waveform, text  │    │ Transcript    │   │        │        │
└───────────────┴───┴─────────────────┘    └───────────────┴───┴────────┴────────┘
```

- **Keep the header and navigator fixed.** Time is the common coordinate for
  everything on screen. Keeping all three tiers wide and in a predictable
  place protects scrubbing, label density and the relationship between
  hovering and seeking. If vertical space becomes scarce, try a shorter
  header before offering a movable timeline.
- **Keep the left side intact.** Video, automatic Mission Status and Search
  share the upper monitor. Transport, source, Transcript and Mission
  Milestones stay in reach below. Preserve the channel strip between columns.
  A visitor can always pause, mute, seek, search or get back to the programme.
- **Dock inside the right side.** Photography travels with its captions,
  credits and thumbnails. Lunar Surface takes its map controls with it.
  Astromaterial Samples keeps its filters and expanded bags. Mission Control
  Audio keeps the room, channel grid, activity, waveform and channel
  transcript together. Start with the photo and surface pair, then add
  the other panels once they work at smaller sizes.

### One split is enough to learn from

Start with the usual row of tabs and allow **one companion** to its right
or below. The other tabs stay in their original order in the main group.
Pulling out the active tab reveals the last viewed remaining tab, falling
back to mission order. Pulling out an inactive tab leaves the current view
alone. The companion stays visible while the visitor switches main tabs.

With two views open, dropping another main tab on the companion replaces
it and returns the old one to its original position. Show the replacement
in the preview. Dropping the companion back on the tab row merges them.
**Return to tabs** keeps the main selection. No duplicate panels, third
group, blank space, free-floating window or cross-monitor state to recover.
A reload starts with the normal mission layout. Revisit an explicit
“Remember this arrangement” only if people repeatedly rebuild a favorite pair.

### Fit the content first

At 1667 × 1005 the current Apollo 15 right side is roughly 915 px wide.
An equal split leaves about 450 px each. A 130 px thumbnail rail would
consume almost a third of the photo pane. Try a horizontal filmstrip below
the image at that width. Preserve the caption and selected frame. Keep the
map's compass, scale, camera controls and drag surface clear.

Mission Control is the hardest fit. Its [activity canvas](../src/components/mocrviz/timeline.ts)
alone takes at least 350 px in height, before the room and transcript.
A half-height panel could show a graph and almost nothing else. First
try a narrow version with the room and channel transcript stacked and
locally scrollable. Measure a useful minimum width and height for **each**
view with real data, including its header and any wrapped labels.

Offer a split direction only when both views fit. Clamp the divider to
those limits. If a newly selected tab needs the full area, show it full
size with **Resume comparison** available when the pair fits again.
If resizing makes the pair too small, temporarily fold it into the ordinary
tabs with the last used view selected. Restore the pair when space returns
unless the visitor chose **Return to tabs**. A new selection while narrow
updates the main tab unless it selects the companion. Keep one instance
of each panel throughout.

Use the existing stacked layout at the tablet and phone breakpoints.
Keep tap, scroll, terrain gestures, source selection and video fullscreen.
Hide grips where comparison is unavailable. A wide touch screen can use
the menu without dragging. Never require a long press to discover a feature.

## One listening choice, anywhere on screen

Apollo 15 already separates [what plays](../src/components/audio/MissionAudio.tsx)
from what is on screen. It opens on Photography with the space-to-ground
programme as the audio source. When the visitor opens Mission Control Audio,
CAPCOM-R (CH15) is selected for inspection. A blue console and a different
audible source can be confusing.
Make that distinction explicit before adding more views.

Use the existing source line below the left controls. Turn the source
name into a selector in place. Keep the one-click return to space-to-ground.
The selector lists **Space-to-ground** first, followed by the mission's
actual channels in strip order, with console label and channel number.
Keep the strip and room as fast ways into the same selection. A headphone
icon identifies the chosen source, a blue outline identifies the inspected
console, and shading means speech is present on that channel. None of
these indicators identifies the person speaking. Include text for each state.

| Action | Sound | Picture |
| --- | --- | --- |
| Enter Apollo 15 | Space-to-ground, including its scheduled CAPCOM cuts | Mission Control Audio shows CH15. Transcript follows the main mission record. |
| Choose FLIGHT · CH50 from the source line | Tune CH50 and remember its console | Keep the current views, even a photo and map pair. Update the room if visible. |
| Click a strip channel or room position | Tune that channel through the same command | Keep today's shortcut to the room. Reveal it in place if already open, otherwise in the main group. |
| Return to space-to-ground | Resume the scheduled programme at current GET | Keep the last inspected console, waveform and channel transcript clearly labeled. |
| Show, move, cover or merge Mission Control Audio | No change | Only the view changes. |

A scheduled CAPCOM interval still belongs to the programme. Identify it on
the source line without turning it into a manual selection. A manually
chosen silent channel stays selected. Distinguish silence from missing
coverage, blocked playback and load failure. Offer retry or a return to
the programme. Mute applies across changes. Only one source can be audible.

Try this at [landing](http://localhost:5173/15/?t=104:42:20&ch=15).
Listen to CAPCOM-R, then switch back to space-to-ground while watching
the CAPCOM waveform and reading its transcript alongside the main one.
This comparison is possible even on the original screen. It is a good
reason to develop the audio selector independently of docking.

## Several cameras, one video monitor

At [Apollo 15 liftoff](http://localhost:5173/15/?t=000:00:00) the visitor
can select eight numbered cameras and TV. In the staged manifest, Camera 1
enters around T−26 s, Camera 7 around T−3 s and the broadcast clip ends
around T+8 s. Creating a window on every arrival would rearrange the screen
repeatedly during the event people came to see.

Keep [Split](../src/components/video/HostedVideo.tsx) inside the monitor.
It already remembers the request when coverage falls to one camera. Make
that preference discoverable and reversible even during a single shot.
A visitor could turn on **Split when available** before launch and then
watch hands-free.

| Eligible views at this GET | Normal viewing | Split requested |
| --- | --- | --- |
| None | Existing automatic Mission Status behavior | Same, retain the request |
| One | One picture filling the monitor | One picture filling the monitor |
| Two or more | One picture and the existing camera choices | Two distinct synchronized pictures, with the selected side outlined |

Keep manual choices for as long as those shots are available. If a shot
ends, leave the surviving choice alone and fill the vacancy in existing
camera priority order.
Preserve simulation labels and exclusions, the dashboard override, Search
and fullscreen behavior. A failed second stream gets a local retry and
a way back to one picture. Losing a camera never interrupts the soundtrack
or pauses the mission.

**If people want two large monitors**, try **Move second camera to right**
as a later experiment. It uses the same companion space as Lunar Surface
and transfers the second stream out of the left split. Require an explicit
replacement if occupied. If coverage ends, keep the space with “No second
camera at this time” and **Return to tabs**. When hidden, release the
stream. Never decode a third camera. Test the existing two-camera
fullscreen experience first to see how often the extra window is useful.

## Comparing conversations

**The 30-track recordings have no speaker attribution.** A label such as
FLIGHT identifies the channel. Several people can be heard on it. Keep the
available filters tied to the source, even when two transcripts show the
same words at the same GET.

### Main mission transcript by speaker

Offer **Follow Irwin** only on lines where the
[mission transcript](../src/data/utteranceData.ts) identifies Irwin.
Use role labels as supplied and leave unattributed lines in **Everyone**.
Selecting the name opens a filtered pane beside the full conversation
without triggering the row's seek action. Seeing Scott's question next
to Irwin's answer keeps the
exchange intelligible. Keep **Everyone** one action away. Offer the same
filter in one pane on narrow screens.

Both sides use the same [mission utterances](../src/components/transcript/index.tsx),
ordered by GET and original row. Each has independent scrolling and
**Follow mission time**. When someone is quiet, show their last line with
its time, without implying they are speaking now. Clicking a timestamp
seeks the entire mission. Filtering never changes audio.

### Mission Control transcripts by channel

Each [30-track transcript entry](../src/components/mocrviz/data.ts) contains
only a time and text. Label the pane **FLIGHT · CH50** and show the GET
and words on each line. Offer text search and timestamp navigation.
Never assign a speaker from the console label, activity, or a coincident
line in the main transcript.

For a later comparison, let someone read **FLIGHT · CH50** alongside
**CAPCOM-R · CH15** at the same GET while listening to space-to-ground.
Each reader follows its chosen channel until the visitor changes it.
Opening a reader leaves the audio alone. **Listen to CH50** explicitly
switches the single audible source.

## What Dockview would own

Mount one `DockviewReact` inside the right section of
[MissionPage](../src/pages/MissionPage.tsx). Keep the shell grid and media
mounted outside it. Small, typed layout commands should work with the
ordinary tabs as well as with Dockview. This gives us a way to try the
interaction and decide whether the library earns its place.

| Owner | Responsibility |
| --- | --- |
| Route and [mission store](../src/store/missionStore.ts) | One clock, realtime mode, transport, seek revision, selected frame, listening choice and inspected channel. Split today's `selectChannel` into tuning and revealing the room. |
| Right panel layout in Zustand | One ordered list from mission capabilities, main selection, optional companion, direction, size ratio and last used view. Derive visible panels separately from keyboard focus. |
| Dockview adapter | Render groups, divider, drop previews and Apollo tabs. Translate allowed moves to layout commands. Keep the API in a ref. Never serialize the mission store or process a clock tick as a layout change. |
| Feature components | Keep query data in TanStack Query, view state with the feature, and media or canvas cleanup in effects. Give each view explicit visibility and measured space. |

Use [custom tabs](https://dockview.dev/docs/core/panels/tabs/) and
[header actions](https://dockview.dev/typedocs/interfaces/dockview-react.IDockviewReactProps.html).
Disable floating groups and omit popout, group drag and close commands.
Use the [drag events](https://dockview.dev/docs/core/dnd/dragAndDrop/)
to reject invalid previews and drops with the same rules as the menu.
Test grip-only initiation early. If native dragging also captures ordinary
clicks, [disable it](https://dockview.dev/docs/other/tabview/) and drive
the two allowed placements from the grip and menu. Pin the tested version.

There are two useful precedents in the adjacent projects. CODA's
`src/components/framework/dockview/dockview.tsx` has custom tabs and header
actions. Aegis2's `src/components/interface/dockview/MissionDockviewLayout.tsx`
shows how much control the app can retain over a locked layout. Apollo
needs very little of a general layout editor.

### Where the existing assumptions break

- **Two visible views.** Today `rightTab` gates [Photography](../src/components/photo/index.tsx),
  [Mission Control](../src/components/mocrviz/index.tsx),
  [channel highlighting](../src/components/mocrviz/ChannelStrip.tsx) and
  [navigator preview](../src/components/navigator/MissionNavigator.tsx).
  Replace each check with the question it actually asks. Hover previews
  only a visible surface, even when Photography has focus. Leaving the
  timeline restores live GET. A click seeks everything.
- **Hidden work.** Dockview's [rendering modes](https://dockview.dev/docs/core/panels/rendering)
  have different consequences for scroll and background work. Retain scroll,
  filters and orbit deliberately. Suspend hidden observers and WebGL work,
  remeasure on reveal and keep the audio owner alive. Scope transcript
  row IDs and [scroll lookups](../src/components/transcript/useFollowActiveRow.ts)
  to each reader before allowing two copies.
- **Links and Share.** Share a moment. Always include GET and add `ch` only
  for an explicitly tuned channel. Use the last deliberately chosen visible
  subject for `view=surface` or an exact `img` at its GET. With both on screen,
  selecting a thumbnail chooses the photo and interacting with the map chooses
  the surface. Moving a divider cannot change that choice. Once playback
  leaves the selected frame's GET, omit its ID so a shared link cannot rewind.
  On entry, a valid image takes visual priority over surface, then a valid
  channel reveals the room, then use mission defaults. Resolve audio
  independently. Guard delayed image resolution with the route's seek
  revision. Test `img` plus `ch` explicitly since today's tab selection can
  hide the requested image. Leave layout geometry out of URLs.
- **Overlays.** Search stays over the monitor. A bag link performs its one
  seek and temporarily covers the right area. Keep the arrangement underneath
  and restore focus to the initiating control on dismissal. Escape handles
  the topmost interaction once.

## Build in small steps

1. **Prove the Elbow Crater comparison on Apollo 15.** Behind a development
   flag, use the real Photography and Lunar Surface panels. Start with the
   menu command, then the grip, resize and return. Keep everything else
   working in the ordinary tabs. Compare Dockview with a simple two-pane
   CSS grid using the same commands. Favor Dockview if it handles resizing,
   targeting and movement cleanly with Apollo's buttons. If most of that
   needs overriding, keep the simpler implementation and the interaction.
2. **Prove listening continuity.** Add the source selector and separate
   tuning from opening the room. Test Samples and Mission Control in pairs.
   Test audio with the room hidden, a tape gap, CAPCOM fallback and a
   source change during a drag. Ship independently of extra camera windows.
3. **Try the other comparisons separately.** Test the advance Split choice
   at launch and a second mission transcript reader during EVA 1. Test
   channel comparison separately. Add a movable second camera
   only if people need it after trying fullscreen. Measure decoding and
   terrain rendering together on a modest laptop.
4. **Bring modernized missions across by capability.** Apollo 11 and 13
   should inherit Apollo 15's independent programme and silent camera
   model as their media become ready. Keep their current players isolated
   until then. Today [YouTube muting](../src/components/video/MissionVideo.tsx)
   and room audio depend on tab visibility. Leave those missions on their
   working layout during the transition. Retain Apollo 11's surface and
   collections, Apollo 13's Spacecraft and each mission's own channels.
   Apollo 17 can pair Photography and Samples. Omit the channel strip
   and keep Lunar Surface disabled until its data is ready.

### How to decide whether to ship

Give a first-time visitor an ordinary start and no instructions. Observe
whether they settle in and listen. Then ask them to keep the photograph
visible while finding where the crew was standing. Can they do it, get
back and say what they are listening to? Repeat with a returning visitor.
If people first ask how to set up the screen, accidentally drag when
switching tabs, or lose the way back, revise the interaction.

Use the [visual reference](visual-reference.md) and
[browser checks](../tests/e2e/README.md) for the implementation trial.

| Trial | Pass condition |
| --- | --- |
| Fresh Apollo 15 start through liftoff, hands off | Same buttons, positions, default panels and automatic content. No prompt, layout shift from camera arrivals, extra decoder or focus change. |
| Elbow Crater sequence, mouse and keyboard | Exact frame survives the split. Hover previews terrain alone. Bag 156 opens once. Closing restores the pair. Merging leaves time, audio and playback intact. |
| Follow Irwin with CH15 open at the same GET | Only the main transcript filters by speaker. CH15 retains all its lines, with no inferred speaker labels or person filters. The audio source stays unchanged. |
| CH50 with Photography and Surface, then Share and reopen | A single soundtrack continues while rearranging. The recipient gets the intended subject, GET and channel on a normal screen. |
| Launch with Split requested, then seek across coverage gaps | At most two silent streams, no duplicate view, continuous programme and no outer panel movement. |
| Desktop 1667 × 1005 and 1440 × 900, tablet 768 × 1024, phone 390 × 844 and landscape | All controls reachable, no clipped labels or empty panes. Narrowing and widening the same window preserves the mission and a usable selection. |

The first release could end after the Elbow Crater comparison. A visitor
who never discovers the grips should still get the full experience.
