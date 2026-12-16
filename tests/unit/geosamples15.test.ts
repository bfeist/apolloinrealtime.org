import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parsePipeCsv } from "../../src/data/csvLoader.js";
import { parseUtteranceData } from "../../src/data/utteranceData.js";
import {
  parseGeoSampleBags,
  parseMetadata,
  transcriptBagSegments,
} from "../../src/components/geosamples/data.js";
import { parseTraverseGuide, buildTraverse } from "../../src/components/geosamples/traverse.js";
import { sampleCatalogLinks, parseSamplePhotos } from "../../src/components/samples/data.js";

const read = (name: string) => readFileSync("public/15/indexes/" + name, "utf8");
const rows = parsePipeCsv(read("geoData.csv"));
const inventory = parsePipeCsv(read("geoSampleInventory.csv"));
const guide = parseTraverseGuide(JSON.parse(read("geoSampleGuide.json")));
const groups = buildTraverse(rows, inventory, guide);

it("binds each Apollo 15 announcement once without linking the later readbacks", () => {
  const transcript = parseUtteranceData(parsePipeCsv(read("utteranceData.csv")));
  const bags = parseGeoSampleBags(rows);
  expect(bags).toHaveLength(49);
  for (const bag of bags) {
    const matches = transcript.entries
      .filter((e) => e.timeId === bag.timeId)
      .flatMap((e) => transcriptBagSegments(e.words, [bag]))
      .filter((s) => s.bag);
    expect(matches, bag.timeStr).toHaveLength(1);
  }
  expect(bags.find((b) => b.bagNumber === "196")).toMatchObject({
    timeId: "1454337",
    matchText: "196",
    samples: ["15415", "15924"],
  });
  expect(bags.some((b) => b.bagNumber === "159")).toBe(false);
});

it("keeps all Apollo 15 returns and distinguishes station activity from an exact bag link", () => {
  const all = groups.flatMap((g) => g.collections);
  expect(all.filter((c) => c.time)).toHaveLength(61);
  expect(all.find((c) => c.label === "Bag 159")?.time).toBe("122:45:46");
  const assignments = groups.flatMap((g) =>
    g.collections.flatMap((c) => c.samples.map((s) => [s.id, g.key] as const)),
  );
  const stop = new Map(assignments);
  expect(assignments).toHaveLength(480);
  expect(stop.size).toBe(480);
  expect(stop.get("15415")).toBe("spur");
  expect(stop.get("15013")).toBe("engine");
  expect(stop.get("15014")).toBe("alsep");
  expect(stop.get("15059")).toBe("alsep");
  expect(stop.get("15001")).toBe("core");
  expect(stop.get("15281")).toBe("other");
  expect(stop.get("15498")).toBe("other");
  expect(stop.get("15558")).toBe("other");
  expect(groups.find((g) => g.key === "other")?.collections.every((c) => !c.time)).toBe(true);
});

it("resolves all published catalog paths and photo indexes, including NASA residues", () => {
  const metadata = parseMetadata(JSON.parse(read("geoSampleMetadata.json")));
  expect(metadata.size).toBe(480);
  const docs = parsePipeCsv(read("geoCompendiumData.csv")).filter((row) => row[0]);
  for (const row of docs) {
    const sample = row[1]?.slice(0, 5) ?? "";
    expect(sampleCatalogLinks([row], sample, "15"), row[0]).toHaveLength(2);
  }
  expect(sampleCatalogLinks([["../15415", "15415", "catalog"]], "15415", "15")).toHaveLength(1);
  for (const [id, , , , photo] of inventory.slice(1)) {
    if (!id) continue;
    expect(metadata.get(id)?.hasPhotos, id).toBe(Boolean(photo));
    if (photo) expect(parseSamplePhotos(read("geosampledetails/" + id + ".csv"))[0]).toBe(photo);
  }
});
