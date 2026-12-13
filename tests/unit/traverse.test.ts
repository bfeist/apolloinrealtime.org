import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parsePipeCsv } from "../../src/data/csvLoader.js";
import { buildTraverse } from "../../src/components/geosamples/traverse.js";

const rows = parsePipeCsv(readFileSync("public/17/indexes/geoData.csv", "utf8"));
const inventory = parsePipeCsv(readFileSync("public/17/indexes/geoSampleInventory.csv", "utf8"));
const groups = buildTraverse(rows, inventory);
const collections = groups.flatMap((group) => group.collections);
const records = new Map(collections.flatMap((c) => c.samples.map((s) => [s.id, s] as const)));

it("includes all mission entries and NASA-only numbers, counting shared bags once", () => {
  expect(groups.every((g) => g.collections.length)).toBe(true);
  const mission = collections.filter((c) => !c.label.startsWith("NASA"));
  expect(mission).toHaveLength(145);
  expect(mission.filter((c) => !c.time)).toHaveLength(15);
  expect(new Set(mission.flatMap((c) => c.samples.map((s) => s.id))).size).toBe(735);
  expect(records.size).toBe(761);
  expect([...records.values()].filter((s) => !s.material).map((s) => s.id)).toEqual([
    "79530",
    "79531",
    "79532",
    "79533",
    "79534",
  ]);
  expect(
    collections.filter((c) => c.samples.some((s) => s.id === "71520")).map((c) => c.label),
  ).toEqual(["Bag 457", "Bag 458"]);
  expect([...records.values()].filter((s) => s.photo)).toHaveLength(419);
});

it("keeps core sections and delayed bag references at their collection sites", () => {
  expect(
    groups
      .find((g) => g.key === "landing")
      ?.collections.some((c) => !c.time && c.samples.some((s) => s.id === "70009")),
  ).toBe(true);
  expect(
    groups
      .find((g) => g.key === "shorty")
      ?.collections.some((c) => c.label === "Bag 12E" && c.time === "149:12:08"),
  ).toBe(true);
  expect(groups.find((g) => g.key === "other")?.collections.every((c) => !c.time)).toBe(true);
});
