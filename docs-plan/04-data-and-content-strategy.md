# Data and media contract

## Current runtime contract

The typed app consumes the preserved mission files under
`public/{11,13,17}/indexes/` plus the existing mission-specific MOCR assets
and media paths. These source files stay unchanged. Loaders in `src/data/`
normalize real schema differences into the contracts in `src/types/`; row
types do not validate downloaded content, so inspect the source file before
changing an adapter. React components consume these adapters through the
fetchers and TanStack Query hooks in `src/api/`. Query keys include the mission
ID; downloaded records belong in the query cache, not duplicated in Zustand.
Panel-specific sample and biometric hooks follow the same pattern beside
their components.

Important differences include two-column Apollo 13 versus four-column Apollo
11/17 commentary, multiple `videoURLData.csv` formats, and mission-specific
photo and MOCR filenames. Shared loaders normalize those differences without
rewriting a source CSV. Tests cover normalization and boundary lookup where a
schema difference affects behavior.

GET is Ground Elapsed Time and may be negative during countdown. Numeric
seconds, colon-formatted GET, and compact time IDs are distinct representations.
Use the shared time conversion code and preserve mission bounds and historical
date behavior.

Mission configuration in `src/missions/` and the types in `src/types/` are the
implementation contract. Apollo 11 and 13 have separate MOCR channel catalogs,
redactions, console positions, tape ranges, and audio paths. Apollo 17 has no
MOCR recordings in the current project. Share code, not mission data. Missing,
unsupported, and failed media states must be distinguishable; never fabricate
waveforms, activity, descriptions, transcripts, or substitute another mission's
data.

Typed media URLs use `https://media.apolloinrealtime.org/A{N}` and configured
mission-specific roots. Deployment paths such as `/{N}/img/`, `/{N}/indexes/`,
and `/{N}/MOCRviz/` are case-sensitive. Preserve photo identifiers, filenames,
attribution, and source links. Do not add KeyCDN URLs or CDN-switching logic to
the typed app.

Apollo 15 uses the separate video root `https://video.apolloinrealtime.org/A15/`.
The v1 manifest has `baseUrl: "./"` and bare MP4 filenames. Each file sits beside
`videoClips.json`. The player filters the nine flagged simulations locally.
`videoClips-no-simulations.json` is a verification reference. See the
[local preview](../README.md#apollo-15-media) and [player contract](../src/README.md).

## Mission data processing

[AIRT-data-processing](https://github.com/bfeist/AIRT-data-processing) preserves mission-specific inputs, editorial decisions, branch variants, and historical processing scripts. Its source manifests identify each archived file by source commit, path, and blob.

Publish verified runtime indexes and media references for the website. Compare regenerated data against the current mission files, including GET, channel identity, coverage, and existing URLs, before adopting a new export.
