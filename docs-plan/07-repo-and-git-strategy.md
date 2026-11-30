# 07 — Repository provenance and preservation

AiRT2 contains the unified website, published mission indexes and assets, and application tests. The adjacent source repositories provide historical web references.

| Mission | Source repository         | Webroot                 |
| ------- | ------------------------- | ----------------------- |
| 11      | `../Apollo_11`            | `_website/_webroot/11/` |
| 13      | `../Apollo_13`            | `_website/_webroot/13/` |
| 17      | `../Apollo17.org`         | `_Website/_webroot/17/` |
| Landing | `../apolloinrealtime.org` | `_website/_webroot/`    |

The typed app reads published mission files from `public/{11,13,17}/`.
In AIRT-data-processing, `MISSION_DATA/<number>/` holds the data for that
mission and `legacy/<number>/` holds its historical scripts.
For imported archives, `MISSION_DATA/<number>/SOURCE-MANIFEST.tsv` maps each
destination to its original path, branch snapshot, commit, and blob.
Apollo 17’s earlier OCR scratch tree is documented in the processing archive.
[Mission data](https://github.com/bfeist/AIRT-data-processing/tree/main/MISSION_DATA)

The complete commit topology from each adjacent repository is retained in
namespaced `legacy/{apollo11,apollo13,apollo17,landing}/` branch and tag refs.
Those refs carry filtered web histories. The processing repository and the original mission repositories preserve the data provenance. Each source repository's imported default-branch
tip is the second parent of its original import merge on `main`. Auxiliary
branches are published as `legacy/<source>/<original-branch>`; for example, the
919-commit Apollo 17 development line is `legacy/apollo17/develop`. Namespaced
tags and the older internal `heads/` and `remotes/origin/` refs remain available
as additional provenance pointers. The three legacy `master` aliases stop at
their filtered archival tips, immediately before the later README-only
abandonment-notice commits in the now-frozen source repositories.

If runtime drift is found, inspect a targeted diff against the appropriate
adjacent webroot and restore only the affected files. The retired `/mobile/`
applications, A13 `spacecraft_dev/`, and A17 `nominee/` remain out of scope.
CRLF/LF-only differences are harmless.
