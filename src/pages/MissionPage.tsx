import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { PageHead } from "../components/layout/PageHead.js";
import { MissionHeader } from "../components/layout/MissionHeader.js";
import { MissionSplash } from "../components/layout/MissionSplash.js";
import { MissionDialogs } from "../components/layout/MissionDialogs.js";
import { TransportControls } from "../components/layout/TransportControls.js";
import { MissionVideo } from "../components/video/MissionVideo.js";
import { HostedVideo } from "../components/video/HostedVideo.js";
import { MissionAudio } from "../components/audio/MissionAudio.js";
import { TranscriptPanel } from "../components/transcript/index.js";
import { TocPanel } from "../components/toc/index.js";
import { CommentaryPanel } from "../components/commentary/index.js";
import { SearchPanel } from "../components/search/index.js";
import { PhotoPanel } from "../components/photo/index.js";
import { DashboardPanel } from "../components/dashboard/index.js";
import { ChannelStrip } from "../components/mocrviz/ChannelStrip.js";
import { useMissionStore, type RightTab } from "../store/missionStore.js";
import { useVideoClips, useVideoSegmentData } from "../api/useMissionData.js";
import { findVideoSegmentIndex } from "../data/videoSegmentData.js";
import { secondsToTimeStr } from "../shell/clock.js";
import layout from "../styles/base.module.css";
import controls from "../styles/controls.module.css";
import spacecraftStyles from "../components/spacecraft/SpacecraftPanel.module.css";
import { cx } from "../styles/classNames.js";
import { GeoSampleOverlay } from "../components/geosamples/GeoSampleOverlay.js";
import type { GeoSampleBag } from "../components/geosamples/data.js";

const MocrvizPanel = lazy(() =>
  import("../components/mocrviz/index.js").then((m) => ({ default: m.MocrvizPanel })),
);
const SpacecraftPanel = lazy(() =>
  import("../components/spacecraft/index.js").then((m) => ({ default: m.SpacecraftPanel })),
);
const TraversePanel = lazy(() => import("../components/geosamples/TraversePanel.js"));
const SurfacePanel = lazy(() => import("../components/surface/SurfacePanel.js"));
const SamplesPanel = lazy(() =>
  import("../components/samples/index.js").then((m) => ({ default: m.SamplesPanel })),
);

const textTabs = [
  {
    id: "transcript",
    label: "Transcript",
    title: "Every word spoken on the mission",
    Panel: TranscriptPanel,
  },
  {
    id: "toc",
    label: "Mission Milestones",
    title: "Points of interest throughout the mission",
    Panel: TocPanel,
  },
  {
    id: "commentary",
    label: "Commentary",
    title: "Description of events and post-mission interviews with the crew",
    Panel: CommentaryPanel,
  },
] as const;

export function MissionPage({ config }: { config: MissionConfig }) {
  const location = useLocation();
  // Also remount for browser back/forward between query links on one mission.
  return <MissionExperience key={location.key} config={config} />;
}

/** Composition only: panels select data/time themselves rather than receiving every tick. */
function MissionExperience({ config }: { config: MissionConfig }) {
  const tabs =
    config.features?.commentary === false
      ? textTabs.filter((tab) => tab.id !== "commentary")
      : textTabs;
  const [splash, setSplash] = useState(() => window.location.search === "");
  const [about, setAbout] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sampleBag, setSampleBag] = useState<GeoSampleBag | null>(null);
  const textTab = useMissionStore((s) => s.textTab);
  const rightTab = useMissionStore((s) => s.rightTab);
  const searchVisible = useMissionStore((s) => s.searchVisible);
  const previous = useRef({ splash, searchVisible });
  useLayoutEffect(() => {
    // Move focus only on overlay transitions. Deep links should not steal focus on mount.
    if (previous.current.splash && !splash) {
      document.getElementById("playPauseBtn")?.focus({ preventScroll: true });
    } else if (previous.current.searchVisible !== searchVisible) {
      document.getElementById(searchVisible ? "searchInputField" : "searchBtn")?.focus();
    }
    previous.current = { splash, searchVisible };
  }, [splash, searchVisible]);
  const override = useMissionStore((s) => s.dashboardOverride);
  const videos = useVideoSegmentData(config);
  const hosted = useVideoClips(config);
  const inVideo = useMissionStore((s) =>
    hosted.data
      ? hosted.data.union.some(({ start, end }) => start <= s.seconds && s.seconds < end)
      : videos.data
        ? findVideoSegmentIndex(videos.data, s.seconds) >= 0
        : false,
  );
  const dashboardVisible = override ?? (!searchVisible && !inVideo);
  const videoEmblem =
    config.id === "15" && !inVideo ? (
      <img className={layout.missionVideoEmblem} src="/15/img/insignia.png" alt="" />
    ) : null;
  const [opened, setOpened] = useState<RightTab[]>([rightTab]);
  if (!opened.includes(rightTab)) setOpened([...opened, rightTab]);
  useEffect(() => {
    // One clock publisher. High-frequency canvas/audio consumers use the same GET;
    // text panels select a row index so they render only when the active row changes.
    const timer = window.setInterval(() => {
      useMissionStore.getState().tick();
    }, 100);
    return () => {
      window.clearInterval(timer);
      // The next route loader replaces the clock. Do not pause that new clock
      // from the outgoing page's cleanup (including its realtime selection).
    };
  }, []);
  const showAbout = (): void => {
    if (config.id === "17") setSplash(false);
    setAbout(true);
  };
  const share = (): void => {
    const state = useMissionStore.getState();
    const url = new URL(window.location.href);
    const channel =
      (config.id === "15" ? state.listening === "channel" : state.rightTab === "mocr") &&
      state.selectedChannel !== null
        ? `&ch=${encodeURIComponent(String(state.selectedChannel))}`
        : "";
    const photo =
      state.rightTab === "photo" && state.photoSeek?.seconds === state.seconds
        ? `&img=${encodeURIComponent(state.photoSeek.photoId)}`
        : "";
    const mode = state.surfaceMode ? `-${state.surfaceMode}` : "";
    const view = state.rightTab === "surface" ? `&view=surface${mode}` : "";
    setShareUrl(
      `${url.origin}/${config.id}/?t=${secondsToTimeStr(state.seconds)}${channel}${photo}${view}`,
    );
  };
  const rightTabs: { id: RightTab; label: string }[] = [
    { id: "photo", label: "Photography" },
    ...(config.features?.mocrviz ? [{ id: "mocr" as const, label: "Mission Control Audio" }] : []),
    ...(config.features?.surface ? [{ id: "surface" as const, label: "Lunar Surface" }] : []),
    ...(config.id === "13" ? [{ id: "spacecraft" as const, label: "Spacecraft" }] : []),
    ...(config.samples ? [{ id: "samples" as const, label: "Astromaterial Samples" }] : []),
  ];
  return (
    <>
      <PageHead config={config} />
      <div id="mission-root">
        <div className={layout.airtApp} role="application" aria-label={config.name} inert={splash}>
          <MissionHeader config={config} />
          <main className={layout.airtMain}>
            <section className={layout.airtLeft} aria-label="Mission video and transcript">
              <div
                className={cx(layout.airtMonitor, layout.airtMonitorTop)}
                data-testid="mission-monitor"
              >
                {videoEmblem}
                {config.hostedVideo ? (
                  <HostedVideo
                    root={`${config.mediaRoot}/video`}
                    clips={hosted.data?.clips}
                    failed={hosted.isError}
                    retry={() => {
                      void hosted.refetch();
                    }}
                    hidden={splash || searchVisible}
                  />
                ) : (
                  <MissionVideo config={config} />
                )}
                <div
                  className={layout.airtDashboardOverlay}
                  data-overlay="dashboard"
                  hidden={!dashboardVisible}
                >
                  <div className={layout.airtOverlayHead}>
                    <span className={layout.airtOverlayTitle}>Mission Status</span>
                    <button
                      className={layout.airtOverlayClose}
                      type="button"
                      data-close="dashboard"
                      aria-label="Close"
                      onClick={() => {
                        useMissionStore.getState().setDashboardVisible(false);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <div id="dashboardContent" className={layout.airtDashboard}>
                    <DashboardPanel config={config} />
                  </div>
                </div>
                <div
                  id="searchOverlay"
                  className={layout.airtSearchOverlay}
                  hidden={!searchVisible}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      useMissionStore.getState().setSearchVisible(false);
                    }
                  }}
                >
                  <div className={layout.airtOverlayHead}>
                    <span className={layout.airtOverlayTitle}>Search</span>
                    <button
                      id="searchClose"
                      className={layout.airtOverlayClose}
                      type="button"
                      aria-label="Close"
                      onClick={() => {
                        useMissionStore.getState().setSearchVisible(false);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <div id="searchPanelHost" className={layout.airtSearchOverlayResults}>
                    <SearchPanel config={config} />
                  </div>
                </div>
              </div>
              <div className={controls.airtTabsWrapper} data-testid="text-controls">
                <div className={controls.airtButtonRow} role="tablist" aria-label="Mission text">
                  {tabs.map(({ id, label, title }) => (
                    <button
                      key={id}
                      id={`${id}Tab`}
                      className={cx(controls.airtTab, textTab === id && controls.isActive)}
                      type="button"
                      role="tab"
                      aria-selected={textTab === id}
                      aria-controls={`${id}Wrapper`}
                      title={title}
                      onClick={() => {
                        useMissionStore.getState().setTextTab(id);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <TransportControls
                  dashboardVisible={dashboardVisible}
                  onAbout={showAbout}
                  onShare={share}
                />
                {config.id === "15" && <MissionAudio config={config} />}
              </div>
              <div
                className={cx(layout.airtMonitor, layout.airtMonitorText)}
                data-testid="text-monitor"
              >
                {tabs.map(({ id, Panel }) => (
                  <div
                    key={id}
                    id={`${id}Wrapper`}
                    className={layout.airtTextPanel}
                    role="tabpanel"
                    aria-labelledby={`${id}Tab`}
                    hidden={textTab !== id}
                  >
                    {id === "transcript" ? (
                      config.samples === "traverse" ? (
                        <TranscriptPanel
                          config={config}
                          onOpenSampleBag={(bag) => {
                            useMissionStore.getState().setRightTab("photo");
                            setSampleBag(bag);
                          }}
                        />
                      ) : (
                        <TranscriptPanel config={config} />
                      )
                    ) : (
                      <Panel config={config} />
                    )}
                  </div>
                ))}
              </div>
            </section>
            <section
              className={layout.airtChannels}
              data-testid="mission-channels"
              aria-label="Mission Control channels"
              hidden={!config.features?.mocrviz}
            >
              <div className={layout.airtChannelsTitle}>Mission Control Channels</div>
              <div id="thirtytrack-container" className={layout.airtChannelsList}>
                <ChannelStrip config={config} />
              </div>
            </section>
            <section
              className={cx(layout.airtRight, rightTab === "mocr" && layout.isMocrvizActive)}
              data-testid="right-panel"
              aria-label={rightTabs.find((tab) => tab.id === rightTab)?.label}
            >
              <div className={layout.airtRightTabs} data-testid="right-tabs">
                {rightTabs.map(({ id, label }) => (
                  <button
                    key={id}
                    id={`${id}Tab`}
                    className={cx(controls.airtAppTab, rightTab === id && controls.isActive)}
                    type="button"
                    aria-selected={rightTab === id}
                    onClick={() => {
                      useMissionStore.getState().setRightTab(id);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className={layout.airtRightBody}>
                <PhotoPanel config={config} />
                <div
                  id="mocrviz-host"
                  className={layout.airtMocrvizHost}
                  style={{ padding: 0 }}
                  hidden={rightTab !== "mocr"}
                >
                  {opened.includes("mocr") && (
                    <Suspense fallback="Loading Mission Control recordings...">
                      <MocrvizPanel config={config} />
                    </Suspense>
                  )}
                </div>
                {config.features?.surface && rightTab === "surface" && (
                  <Suspense fallback="Loading lunar surface…">
                    <SurfacePanel config={config} />
                  </Suspense>
                )}
                {config.id === "13" && (
                  <div
                    id="spacecraft-host"
                    className={cx(layout.airtMocrvizHost, spacecraftStyles.spacecraftPanel)}
                    hidden={rightTab !== "spacecraft"}
                  >
                    {opened.includes("spacecraft") && (
                      <Suspense fallback="Loading...">
                        <SpacecraftPanel config={config} visible={rightTab === "spacecraft"} />
                      </Suspense>
                    )}
                  </div>
                )}
                {config.samples && (
                  <div
                    id="samples-host"
                    className={layout.airtMocrvizHost}
                    style={{ padding: 0 }}
                    hidden={rightTab !== "samples"}
                  >
                    {opened.includes("samples") && (
                      <Suspense fallback="Loading...">
                        {config.samples === "traverse" ? (
                          <TraversePanel config={config} />
                        ) : (
                          <SamplesPanel config={config} />
                        )}
                      </Suspense>
                    )}
                  </div>
                )}
              </div>
              {config.samples === "traverse" && sampleBag && (
                <GeoSampleOverlay
                  config={config}
                  bag={sampleBag}
                  onClose={() => {
                    setSampleBag(null);
                  }}
                />
              )}
            </section>
          </main>
          <div
            id="debug-host"
            className={layout.airtDebug}
            hidden={!new URLSearchParams(window.location.search).has("debug")}
          >
            <h2>config</h2>
            <pre>{JSON.stringify(config, null, 2)}</pre>
          </div>
        </div>
        <MissionDialogs
          config={config}
          about={about}
          shareUrl={shareUrl}
          onClose={() => {
            setAbout(false);
            setShareUrl(null);
          }}
        />
        {splash && (
          <MissionSplash
            config={config}
            onDismiss={() => {
              setSplash(false);
            }}
            onAbout={showAbout}
          />
        )}
      </div>
    </>
  );
}
