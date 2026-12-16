import { useMemo, useRef, useState } from "react";
import { timeStrToSeconds } from "../../shell/clock.js";
import { useMissionStore } from "../../store/missionStore.js";
import { cx } from "../../styles/classNames.js";
import layout from "../../styles/base.module.css";
import searchStyles from "../search/SearchPanel.module.css";
import controls from "../../styles/controls.module.css";
import shared from "../samples/SamplesPanel.module.css";
import type { CatalogEntry } from "./data.js";
import { SampleCard } from "./GeoSampleOverlay.js";
import { buildTraverse, type Collection, type Specimen } from "./traverse.js";
import { useTraverseData, useGeoSampleDetail, useGeoSampleIndex } from "./useGeoSampleData.js";
import styles from "./TraversePanel.module.css";

function Moment({ time }: { time: string }) {
  const seek = useMissionStore((state) => state.seek);
  return time ? (
    <button
      className={styles.time}
      aria-label={"Seek to " + time}
      onClick={() => {
        seek(timeStrToSeconds(time));
      }}
    >
      {time}
    </button>
  ) : (
    <span>No GET</span>
  );
}

function countSamples(collections: Pick<Collection, "samples">[]) {
  return new Set(collections.flatMap((c) => c.samples.map((s) => s.id))).size;
}

function SampleDescription({
  id,
  entry,
  subtype,
  fallback,
}: {
  id: string;
  entry: CatalogEntry | undefined;
  subtype: string;
  fallback: string;
}) {
  const { data } = useGeoSampleDetail(id, !entry);
  const description = (entry?.detail ?? data)?.description.trim();
  const text =
    [subtype, description === subtype ? "" : description].filter(Boolean).join(" - ") || fallback;
  return (
    <td className={styles.description} title={text}>
      {text}
    </td>
  );
}

function ContainerRows({
  collection,
  metadata,
  publicationCounts,
  matches,
  show,
}: {
  collection: Collection;
  metadata: ReadonlyMap<string, CatalogEntry>;
  publicationCounts: ReadonlyMap<string, number>;
  matches: Specimen[];
  show: (sample: Specimen, button: HTMLButtonElement) => void;
}) {
  const { time, label, samples } = collection;
  const jumpLabel = `Jump to ${time} for ${label}`;
  const [open, setOpen] = useState(false);
  const seek = useMissionStore((state) => state.seek);
  function sampleLink(sample: Specimen) {
    const name = sample.name;
    return (
      <button
        key={sample.id}
        className={styles.number}
        aria-label={name ? sample.id + " " + name : sample.id}
        title={sample.photo ? "Photos available" : undefined}
        onClick={(e) => {
          show(sample, e.currentTarget);
        }}
      >
        {sample.photo && (
          <svg className={styles.camera} viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              fillRule="evenodd"
              d="M3 6h4l2-3h6l2 3h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm9 2a5 5 0 1 0 0 10 5 5 0 1 0 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z"
            />
          </svg>
        )}
        {sample.id}
      </button>
    );
  }
  return (
    <tbody>
      <tr className={open ? styles.current : undefined}>
        <td>
          <Moment time={time} />
        </td>
        <td>
          <div className={styles.actions}>
            <button
              className={styles.container}
              aria-label={label}
              aria-expanded={open}
              onClick={() => {
                setOpen(!open);
              }}
            >
              <svg className={styles.caret} viewBox="0 0 12 12" aria-hidden="true">
                <path fill="currentColor" d="M3 1l7 5-7 5z" />
              </svg>
              {label}
            </button>
            {time && (
              <button
                className={cx(controls.airtActionBtn, styles.jump)}
                title={jumpLabel}
                aria-label={jumpLabel}
                onClick={() => {
                  seek(timeStrToSeconds(time));
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 11a9 9 0 1 1 9 10M12 7v5l3 2M2 17h7m-3-3 3 3-3 3" />
                </svg>
              </button>
            )}
          </div>
        </td>
        <td>
          {open ? (
            String(samples.length) + (samples.length === 1 ? " sample" : " samples")
          ) : (
            <div className={styles.numbers}>{matches.map(sampleLink)}</div>
          )}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={3} className={styles.contents}>
            <table aria-label={label + " contents"}>
              <thead>
                <tr>
                  <th>Sample</th>
                  <th>Material</th>
                  <th>Description</th>
                  <th>Mass (g)</th>
                  <th>Publications</th>
                </tr>
              </thead>
              <tbody>
                {samples.map((sample) => {
                  const [material = "", subtype] = sample.material.split(" · ");
                  const name = sample.name;
                  return (
                    <tr
                      key={sample.id}
                      className={
                        matches.length < samples.length && matches.includes(sample)
                          ? styles.current
                          : undefined
                      }
                    >
                      <td>{sampleLink(sample)}</td>
                      <td>{material || "Unclassified"}</td>
                      <SampleDescription
                        id={sample.id}
                        entry={metadata.get(sample.id)}
                        subtype={subtype ?? ""}
                        fallback={name ?? (material ? "—" : "Mission index only")}
                      />
                      <td>{sample.grams || "—"}</td>
                      <td>{publicationCounts.get(sample.id)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </tbody>
  );
}

export default function TraversePanel({ config }: { config: MissionConfig }) {
  const index = useGeoSampleIndex(config);
  const inventory = useTraverseData(config);
  const groups = useMemo(
    () =>
      index.data && inventory.data
        ? buildTraverse(index.data.rows, inventory.data.rows, inventory.data.guide)
        : [],
    [index.data, inventory.data],
  );
  const [eva, setEva] = useState("");
  const [stop, setStop] = useState("");
  const [material, setMaterial] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Specimen | null>(null);

  const opener = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  function resetScroll() {
    list.current?.scrollTo(0, 0);
  }
  function show(sample: Specimen, button: HTMLButtonElement) {
    opener.current = button;
    setSelected(sample);
  }
  function back() {
    setSelected(null);
    requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  }

  if (index.isError || inventory.isError)
    return (
      <p>
        Sample index unavailable.{" "}
        <button
          onClick={() => {
            if (index.isError) void index.refetch();
            if (inventory.isError) void inventory.refetch();
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!index.data || !inventory.data) return <p>Loading lunar samples…</p>;
  const metadata = index.data.metadata;
  const evas = [...new Set(groups.map((g) => g.eva))];
  const materials = [
    ...new Set(
      groups.flatMap((g) =>
        g.collections.flatMap((c) =>
          c.samples.map((s) => s.material.split(" · ")[0]).filter(Boolean),
        ),
      ),
    ),
  ].sort();
  const words = query
    .toLowerCase()
    .trim()
    .replace(/(station|bag)\s+(\d)/g, "$1$2")
    .split(/\s+/);
  const filtered = groups
    .filter((g) => (!eva || String(g.eva) === eva) && (!stop || g.key === stop))
    .map((g) => ({
      ...g,
      collections: g.collections
        .map((c) => ({
          collection: c,
          samples: c.samples.filter((s) => {
            if (material && s.material.split(" · ")[0] !== material) return false;
            const entry = [
              g.title,
              c.label,
              c.time,
              s.id,
              s.site,
              s.material,
              s.name,
              s.keywords,
              metadata.get(s.id)?.detail.landmark,
            ]
              .join(" ")
              .toLowerCase()
              .replace(/(station|bag)\s+(\d)/g, "$1$2");
            return words.every((word) => entry.includes(word));
          }),
        }))
        .filter((c) => c.samples.length),
    }))
    .filter((g) => g.collections.length);
  const count = countSamples(filtered.flatMap((g) => g.collections));
  const searching = Boolean(query.trim() || material || stop);

  return (
    <section
      className={styles.panel}
      aria-label={config.name + " samples"}
      onKeyDown={(event) => {
        if (event.key === "Escape" && selected) back();
      }}
    >
      <div
        className={cx(shared.samplesPanel, styles.browse)}
        ref={list}
        aria-hidden={!!selected}
        inert={!!selected}
      >
        <h2 className={shared.samplesPanelSectionHeading}>{config.name} Lunar Samples</h2>
        <p>{inventory.data.guide.introduction}</p>
        <p>
          Select a bag to see its contents. Use the clock button beside it to jump to its mention in
          the mission. Select a sample number for photographs, curation records and research.
        </p>
        <div className={styles.tools}>
          <div className={cx(layout.airtOverlayHead, styles.searchHead)}>
            <h3 className={layout.airtOverlayTitle}>Search samples</h3>
          </div>
          <div className={styles.filters} onChange={resetScroll}>
            <input
              className={searchStyles.searchInputField}
              type="search"
              aria-label="Search lunar samples"
              placeholder="Search by sample, bag, station or rock..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
            <select
              aria-label="Spacewalk"
              value={eva}
              onChange={(e) => {
                setEva(e.target.value);
                setStop("");
              }}
            >
              <option value="">All EVAs</option>
              {evas.map((n) => (
                <option key={n} value={n}>
                  {n ? "EVA " + String(n) : "Other returns"}
                </option>
              ))}
            </select>
            <select
              aria-label="Station or traverse"
              value={stop}
              onChange={(e) => {
                setStop(e.target.value);
              }}
            >
              <option value="">All stations</option>
              {groups
                .filter((g) => !eva || String(g.eva) === eva)
                .map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.title}
                  </option>
                ))}
            </select>
            <select
              aria-label="Material"
              value={material}
              onChange={(e) => {
                setMaterial(e.target.value);
              }}
            >
              <option value="">All materials</option>
              {materials.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <div className={styles.status}>
            <span role="status">
              {count} unique sample {count === 1 ? "number" : "numbers"}
            </span>
            {(eva || searching) && (
              <button
                onClick={() => {
                  setEva("");
                  resetScroll();
                  setStop("");
                  setMaterial("");
                  setQuery("");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
        {!count && <p>No matching samples. Try a different sample number or clear the filters.</p>}
        {filtered.map((group) => (
          <section key={group.key}>
            <h3 className={shared.samplesPanelSectionHeading}>
              {group.eva ? "EVA " + String(group.eva) + " · " : ""}
              {group.title}
            </h3>
            <p>{group.description}</p>
            <div className={cx(shared.samplesPanelCollections, styles.frame)}>
              <table
                className={cx(shared.samplesPanelCollectionsTable, styles.index)}
                aria-label={group.title}
              >
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Container</th>
                    <th>Sample numbers</th>
                  </tr>
                </thead>
                {group.collections.map(({ collection, samples }) => (
                  <ContainerRows
                    key={collection.label + (collection.samples[0]?.id ?? "") + query + material}
                    collection={collection}
                    metadata={metadata}
                    publicationCounts={index.data.publicationCounts}
                    matches={samples}
                    show={show}
                  />
                ))}
              </table>
            </div>
          </section>
        ))}
        <footer>
          <p>
            Counts include separately numbered soil fractions and core sections. A number shared by
            two bags counts once. Times link to mission references and may follow collection.
          </p>
          <p>
            <a
              href="https://curator.jsc.nasa.gov/lunar/samplecatalog/"
              target="_blank"
              rel="noreferrer"
            >
              NASA catalog
            </a>{" "}
            {inventory.data.guide.catalogNote}{" "}
            <a
              href={
                "https://www.lpi.usra.edu/lunar/missions/apollo/apollo_" + config.id + "/samples/"
              }
              target="_blank"
              rel="noreferrer"
            >
              Geology overview
            </a>{" "}
            ·{" "}
            <a href="https://www.lpi.usra.edu/lunar/samples/" target="_blank" rel="noreferrer">
              Rock catalogs
            </a>
          </p>
        </footer>
      </div>
      {selected && (
        <div className={styles.detail}>
          <div className={styles.navigation}>
            <button type="button" autoFocus className={styles.back} onClick={back}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path fill="currentColor" d="M7 1 0 8l7 7 1.5-1.5L4 9h12V7H4l4.5-4.5z" />
              </svg>
              Back to samples
            </button>
          </div>
          {groups.map((g) =>
            g.collections
              .filter((c) => c.samples.includes(selected))
              .map((c) => (
                <div key={c.label} className={styles.bag}>
                  <span>
                    {g.eva ? "EVA " + String(g.eva) + " / " : ""}
                    {g.title} / {c.label}
                  </span>
                  <Moment time={c.time} />
                </div>
              )),
          )}
          <p>
            {selected.material
              ? [
                  selected.material,
                  selected.grams && selected.grams + " g",
                  selected.site && "NASA site " + selected.site,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Mission index only. No matching NASA catalog entry."}
          </p>
          {selected.material && (
            <SampleCard
              config={config}
              sample={selected.id}
              entry={metadata.get(selected.id)}
              note={inventory.data.guide.notes?.[selected.id]}
              catalog={index.data.catalog}
              papers={index.data.papers}
              hasPhotos={!!selected.photo}
            />
          )}
        </div>
      )}
    </section>
  );
}
