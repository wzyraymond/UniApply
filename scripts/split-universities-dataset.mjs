import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LEGACY_DATASET_PATH = path.resolve(
  __dirname,
  "..",
  "src",
  "data",
  "universities.json",
);
const MODULAR_ROOT = path.resolve(__dirname, "..", "src", "data", "modular");

const METRIC_KEYS = [
  "academic",
  "safety",
  "value",
  "employment",
  "internship",
  "weather",
];

function pickRankingBucket(university) {
  const source = String(university.ranking?.source ?? "").toLowerCase();
  if (source.includes("usnews") || source.includes("us news")) return "usnews";
  if (source.includes("qs")) return "qs";
  if (university.countryCode === "USA") return "usnews";
  return "qs";
}

async function writeJson(filePath, payload) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function main() {
  const raw = await fs.readFile(LEGACY_DATASET_PATH, "utf8");
  const legacyDataset = JSON.parse(raw);
  const universities = Array.isArray(legacyDataset.universities)
    ? legacyDataset.universities
    : [];

  const generatedAt = new Date().toISOString();

  const core = [];
  const rankingStores = {
    usnews: {},
    qs: {},
  };
  const metricStores = Object.fromEntries(
    METRIC_KEYS.map((metricKey) => [metricKey, {}]),
  );

  for (const university of universities) {
    const {
      ranking,
      metrics,
      ...corePart
    } = university;

    core.push(corePart);

    const rankingBucket = pickRankingBucket(university);
    const rankValue =
      typeof ranking?.value === "number" && Number.isFinite(ranking.value)
        ? ranking.value
        : null;
    rankingStores[rankingBucket][university.id] = {
      rank: rankValue,
      year:
        typeof ranking?.year === "string" && ranking.year.trim()
          ? ranking.year.trim()
          : null,
    };

    for (const metricKey of METRIC_KEYS) {
      const value =
        typeof metrics?.[metricKey] === "number" && Number.isFinite(metrics[metricKey])
          ? metrics[metricKey]
          : null;
      if (value !== null) {
        metricStores[metricKey][university.id] = value;
      }
    }
  }

  const metadataPayload = {
    generatedAt,
    count: core.length,
    sources: Array.isArray(legacyDataset.metadata?.sources)
      ? legacyDataset.metadata.sources
      : [],
    notes: [
      ...(Array.isArray(legacyDataset.metadata?.notes)
        ? legacyDataset.metadata.notes
        : []),
      "Data has been normalized into modular files for easier maintenance.",
    ],
  };

  await writeJson(path.join(MODULAR_ROOT, "metadata.json"), metadataPayload);
  await writeJson(path.join(MODULAR_ROOT, "schools", "core.json"), core);

  await writeJson(path.join(MODULAR_ROOT, "rankings", "usnews.json"), {
    meta: {
      source: "USNews National Universities (Undergraduate)",
      updatedAt: generatedAt,
    },
    rankings: rankingStores.usnews,
  });
  await writeJson(path.join(MODULAR_ROOT, "rankings", "qs.json"), {
    meta: {
      source: "QS World University Rankings",
      updatedAt: generatedAt,
    },
    rankings: rankingStores.qs,
  });

  for (const metricKey of METRIC_KEYS) {
    await writeJson(path.join(MODULAR_ROOT, "metrics", `${metricKey}.json`), {
      metric: metricKey,
      updatedAt: generatedAt,
      scores: metricStores[metricKey],
    });
  }

  console.log(`Modular dataset created under: ${MODULAR_ROOT}`);
  console.log(`Schools: ${core.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
