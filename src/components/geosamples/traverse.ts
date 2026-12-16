export interface Specimen {
  id: string;
  site: string;
  material: string;
  grams: string;
  photo: string;
  name?: string;
  keywords?: string;
}

interface Stop {
  key: string;
  eva: number;
  title: string;
  description: string;
  sites?: string[];
  bags?: string[];
  samples?: string[];
}

export interface TraverseGuide {
  introduction: string;
  catalogNote: string;
  notes?: Record<string, string>;
  highlights: Record<string, { name: string; keywords?: string }>;
  stops: Stop[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseTraverseGuide(value: unknown): TraverseGuide {
  validateGuide(value);
  return value;
}

function validateGuide(guide: unknown): asserts guide is TraverseGuide {
  const keys = new Set<string>();
  if (
    !isRecord(guide) ||
    typeof guide.introduction !== "string" ||
    typeof guide.catalogNote !== "string" ||
    (guide.notes !== undefined &&
      (!isRecord(guide.notes) ||
        Object.values(guide.notes).some((note) => typeof note !== "string"))) ||
    !isRecord(guide.highlights) ||
    Object.values(guide.highlights).some(
      (h) =>
        !isRecord(h) ||
        typeof h.name !== "string" ||
        (h.keywords !== undefined && typeof h.keywords !== "string"),
    ) ||
    !Array.isArray(guide.stops)
  )
    throw new Error("Invalid sample guide");
  for (const stop of guide.stops) {
    if (
      !isRecord(stop) ||
      !stop.key ||
      typeof stop.key !== "string" ||
      keys.has(stop.key) ||
      typeof stop.eva !== "number" ||
      !Number.isInteger(stop.eva) ||
      stop.eva < 0 ||
      typeof stop.title !== "string" ||
      typeof stop.description !== "string" ||
      [stop.sites, stop.bags, stop.samples].some(
        (ids) =>
          ids !== undefined && (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")),
      )
    )
      throw new Error("Invalid traverse stop");
    keys.add(stop.key);
  }
  if (!keys.has("other")) throw new Error("Missing fallback stop");
}

export interface Collection {
  label: string;
  time: string;
  samples: Specimen[];
}

export function buildTraverse(
  rows: readonly string[][],
  inventory: readonly string[][],
  guide: TraverseGuide,
) {
  // A bag's transcript time can be later than collection. Keep the catalog site
  // on the specimen even when the mission guide assigns a different stop.
  function stopFor(sample: Specimen, bag: string) {
    return (
      guide.stops.find((stop) => stop.bags?.includes(bag))?.key ??
      guide.stops.find((stop) => stop.samples?.includes(sample.id))?.key ??
      guide.stops.find((stop) => stop.sites?.includes(sample.site))?.key ??
      "other"
    );
  }
  const specimens = new Map<string, Specimen>();
  for (const [id, site = "", material = "", grams = "", photo = ""] of inventory.slice(1)) {
    if (id) specimens.set(id, { id, site, material, grams, photo, ...guide.highlights[id] });
  }

  const groups = guide.stops.map(({ key, eva, title, description }) => ({
    key,
    eva,
    title,
    description,
    collections: [] as Collection[],
  }));
  const byStop = new Map(groups.map((group) => [group.key, group]));
  const remaining = new Map(specimens);
  for (const [time = "", kind = "", bag = "", , , numbers = ""] of rows) {
    const samples = [...new Set(numbers.match(/\b\d{5}\b/g))].map((id) => {
      remaining.delete(id);
      let sample = specimens.get(id);
      if (!sample) {
        sample = { id, site: "", material: "", grams: "", photo: "", ...guide.highlights[id] };
        specimens.set(id, sample);
      }
      return sample;
    });
    const first = samples[0];
    if (!first) continue;
    const label =
      kind === "DB"
        ? "Bag " + bag
        : kind.startsWith("Core tube")
          ? kind
          : [kind, bag].filter(Boolean).join(" · ");
    byStop.get(stopFor(first, bag))?.collections.push({ label, time, samples });
  }
  for (const group of groups) {
    group.collections.sort((a, b) => (a.time || "z").localeCompare(b.time || "z"));
  }
  for (const sample of remaining.values()) {
    const group = byStop.get(stopFor(sample, ""));
    if (!group) continue;
    const label = "NASA catalog · no bag link";
    let collection = group.collections.find((c) => c.label === label);
    if (!collection) {
      collection = { label, time: "", samples: [] };
      group.collections.push(collection);
    }
    collection.samples.push(sample);
  }
  return groups.filter((group) => group.collections.length);
}
