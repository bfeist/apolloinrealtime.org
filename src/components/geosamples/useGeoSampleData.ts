import { parseTraverseGuide } from "./traverse.js";
import { useQuery } from "@tanstack/react-query";
import { loadCsv } from "../../data/csvLoader.js";
import { parseSamplePublications } from "../samples/data.js";
import { parseGeoSampleBags, parseGeoSampleDetail, parseMetadata } from "./data.js";

export function useGeoSampleIndex(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "geosamples"],
    queryFn: async ({ signal }) => {
      const root = `/${config.id}/indexes/`;
      const options: LoadCsvOptions = { fetchFn: (url) => fetch(url, { signal }) };
      const [bags, catalog, papers, metadata] = await Promise.all([
        loadCsv(`${root}geoData.csv`, options),
        loadCsv(`${root}geoCompendiumData.csv`, options).catch(() => []),
        loadCsv(`${root}paperData.csv`, options).catch(() => []),
        config.sampleMetadata
          ? fetch(root + "geoSampleMetadata.json", { signal })
              .then(async (response): Promise<unknown> => (response.ok ? response.json() : null))
              .catch(() => null)
          : null,
      ]);
      const parsedBags = parseGeoSampleBags(bags);
      const byTimeId = new Map<string, (typeof parsedBags)[number][]>();
      for (const bag of parsedBags) {
        const atTime = byTimeId.get(bag.timeId) ?? [];
        atTime.push(bag);
        byTimeId.set(bag.timeId, atTime);
      }
      const publications = parseSamplePublications(papers);
      const publicationCounts = new Map<string, number>();
      for (const paper of publications) {
        for (const id of paper.samples) {
          publicationCounts.set(id, (publicationCounts.get(id) ?? 0) + 1);
        }
      }
      return {
        metadata: parseMetadata(metadata),
        bags: parsedBags,
        byTimeId,
        rows: bags,
        catalog: catalog.map(([document = "", samples = "", type]) => [
          document,
          samples,
          type ?? "compendium",
        ]),
        papers: publications,
        publicationCounts,
      };
    },
    enabled: config.samples === "traverse",
    staleTime: Infinity,
  });
}

export function useTraverseData(config: MissionConfig) {
  return useQuery({
    queryKey: ["mission", config.id, "sampleInventory"],
    queryFn: async ({ signal }) => {
      const [rows, response] = await Promise.all([
        loadCsv(`/${config.id}/indexes/geoSampleInventory.csv`, {
          fetchFn: (url) => fetch(url, { signal }),
        }),
        fetch(`/${config.id}/indexes/geoSampleGuide.json`, { signal }),
      ]);
      if (!response.ok) throw new Error("Sample guide unavailable");
      if (rows[0]?.[0] !== "sample" || !rows[1]?.[0]) throw new Error("Invalid sample inventory");
      return { rows, guide: parseTraverseGuide(await response.json()) };
    },
    staleTime: Infinity,
  });
}

export function useGeoSampleDetail(sample: string, enabled = true) {
  return useQuery({
    queryKey: ["lunarSampleDetail", sample],
    enabled,
    queryFn: async ({ signal }) => {
      const response = await fetch(
        `https://curator.jsc.nasa.gov/rest/lunarapi/samples/sampledetails/${encodeURIComponent(sample)}`,
        { signal },
      );
      if (!response.ok) throw new Error(`Sample information: ${String(response.status)}`);
      const value: unknown = await response.json();
      return parseGeoSampleDetail(value);
    },
    staleTime: Infinity,
  });
}
