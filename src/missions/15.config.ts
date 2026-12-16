// Recording bounds from MISSION_DATA/15/catalog/historical_delivery.tsv.
export const a15Config: MissionConfig = {
  id: "15",
  name: "Apollo 15",
  samples: "traverse",
  sampleMetadata: true,
  stopCache: false,
  mediaRoot: "https://media.apolloinrealtime.org/A15",
  videoRoot: "https://video.apolloinrealtime.org/A15",
  fontLoaderDelay: 3,
  missionDurationSeconds: 1069165,
  countdownSeconds: 43667,
  defaultStartTimeId: "-000100",
  launchDate: "1971-07-26T13:34:00Z",
  launchDateModernSuffix: "-07-26 13:34:00 GMT",
  countdownStartDate: "1971-07-26 01:26:13 GMT",
  countdownStartDateModernSuffix: "-07-26 01:26:13 GMT",
  backgroundColorActive: "#1e1e1e",
  speakerLabels: {
    CDR: "Scott",
    CMP: "Worden",
    LMP: "Irwin",
    PAO: "Public Affairs",
    CC: "Mission Control",
  },
  splash: {
    tagline: "The first lunar rover at Hadley–Apennine.",
    description:
      "Watch the mission with the original space-to-ground and Mission Control recordings.",
    year: "1971",
    included: [
      "Synchronized film and television with multiple camera angles",
      "Mission Control audio and waveforms",
      "Searchable channel transcripts",
      "Mission milestones and crew status",
      "Lunar samples linked to crew bag announcements",
    ],
  },
  meta: {
    title: "Apollo 15 in Real Time",
    description:
      "Watch Apollo 15 from multiple camera angles with synchronized space-to-ground audio, Mission Control recordings, photographs and transcripts.",
    ogImage: "https://apolloinrealtime.org/15/img/AS15-88-11866.webp",
    ogUrl: "https://apolloinrealtime.org/15/",
    fbAppId: "2942541712463314",
  },
  features: { mocrviz: true, surface: true, telemetry: false, commentary: false },
  head: {
    paperVariant: "dev",
    includeYouTubeIframeApi: false,
    extendedFavicons: false,
    manifestFile: "site.webmanifest",
  },
};
