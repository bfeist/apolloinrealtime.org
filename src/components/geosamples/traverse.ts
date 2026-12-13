export interface Specimen {
  id: string;
  site: string;
  material: string;
  grams: string;
  photo: string;
}

const stops = [
  [
    "landing",
    1,
    "Landing site · ALSEP",
    "The deep drill brought up layers of soil from nearly three meters below the surface.",
  ],
  [
    "steno",
    1,
    "Station 1 · Steno Crater",
    "Compare individual basalts with the many fragments from the rake collection. Bags 457 and 458 share a sample list.",
  ],
  [
    "return1",
    1,
    "Return from Station 1",
    "The crew carried a large loose basalt back to the lunar module.",
  ],
  [
    "outbound2",
    2,
    "SEP site and drive to Station 2",
    "Small bags document the changing surface on the way to the South Massif.",
  ],
  [
    "south",
    2,
    "Station 2 · South Massif",
    "At the foot of the massif near Nansen Crater, the crew sampled boulders and the soil around them.",
  ],
  [
    "laraDrive",
    2,
    "Station 2A and drive to Lara",
    "The rover stops between the massif and Lara Crater provide a sequence of soil samples.",
  ],
  [
    "lara",
    2,
    "Station 3 · Lara Crater",
    "Look for fragments of older rocks trapped in impact melt breccia 73255.",
  ],
  [
    "shortyDrive",
    2,
    "Drive to Shorty Crater",
    "Two bags record the traverse from Lara toward Shorty.",
  ],
  [
    "shorty",
    2,
    "Station 4 · Shorty Crater",
    "The orange soil in 74220 contains tiny beads of volcanic glass. An impact exposed the ancient deposit.",
  ],
  [
    "camelotDrive",
    2,
    "Drive to Camelot Crater",
    "These rover samples precede the stop at the rim of Camelot.",
  ],
  [
    "camelot",
    2,
    "Station 5 · Camelot Crater",
    "The coarse crystals of basalt 75015 grew as lava cooled beneath the surface.",
  ],
  [
    "outbound3",
    3,
    "SEP site and drive to Station 6",
    "The last traverse led north across the valley toward the North Massif.",
  ],
  [
    "tracy",
    3,
    "Station 6 · Tracy’s Rock",
    "Compare impact melt from the large boulder (76215) with troctolite 76535, a piece of deep lunar crust found by raking soil.",
  ],
  [
    "north",
    3,
    "Station 7 · North Massif",
    "A second stop along the massif lets you compare breccias from neighboring boulders.",
  ],
  [
    "hills",
    3,
    "Station 8 · Sculptured Hills",
    "Norite 78235 preserves evidence of both slow cooling deep in the crust and the shock of an impact.",
  ],
  [
    "vanSerg",
    3,
    "Station 9 · Van Serg Crater",
    "A double core preserves the order of soil layers. Compare it with the loose rocks and breccias from this stop.",
  ],
  [
    "return3",
    3,
    "Return to the lunar module",
    "The last part of the traverse includes the Touchstone Rock and the Goodwill Rock.",
  ],
  ["other", 0, "Other returns", "These entries have no recorded traverse in the mission index."],
] as const;

export interface Collection {
  label: string;
  time: string;
  samples: Specimen[];
}

// Follow the mission milestones. A bag's transcript time may be later than
// collection (notably 12E). Keep NASA's site designation on each specimen.

type Stop = (typeof stops)[number][0];
const stations: Record<string, Stop> = {
  ALSEP: "landing",
  "1A": "steno",
  "2": "south",
  "2A": "laraDrive",
  "3": "lara",
  "4": "shorty",
  "5": "camelot",
  "6": "tracy",
  "7": "north",
  "8": "hills",
  "9": "vanSerg",
  "EVA-1": "landing",
  "EVA-3": "return3",
  "LRV-12": "return3",
  SEP: "return1",
};
function stopFor(sample: Specimen, bag: string): Stop {
  if (["22E", "23E", "26E", "27E", "28E", "29E"].includes(bag)) return "outbound2";
  if (["41Y", "42Y"].includes(bag)) return "shortyDrive";
  if (["43Y", "44Y"].includes(bag)) return "camelotDrive";
  if (["45Y", "46Y", "47Y"].includes(bag)) return "outbound3";
  if (["55Y", "15E", "BSLSS"].includes(bag)) return "return3";
  if (sample.id === "70011") return "landing";
  if (sample.id === "71010") return "steno";
  return stations[sample.site] ?? "other";
}

export function buildTraverse(rows: readonly string[][], inventory: readonly string[][]) {
  // NASA Lunar Sample and Photo Catalog, Apollo 17 mission search. The final
  // column is the first local photograph ID, including for mission-only records.
  const specimens = new Map<string, Specimen>();
  for (const [id, site = "", material = "", grams = "", photo = ""] of inventory.slice(1)) {
    if (id) specimens.set(id, { id, site, material, grams, photo });
  }

  const groups = stops.map(([key, eva, title, description]) => ({
    key,
    eva,
    title,
    description,
    collections: [] as Collection[],
  }));
  const byStop = new Map(groups.map((group) => [group.key, group]));
  const remaining = new Map(specimens);
  for (const [time = "", kind = "", bag = "", , , numbers = ""] of rows) {
    const samples = [...new Set(numbers.match(/\b7\d{4}\b/g))].map((id) => {
      remaining.delete(id);
      return specimens.get(id) ?? { id, site: "", material: "", grams: "", photo: "" };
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
  return groups;
}
