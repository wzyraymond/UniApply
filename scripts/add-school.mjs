import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODULAR_ROOT = path.resolve(__dirname, "..", "src", "data", "modular");
const CORE_PATH = path.join(MODULAR_ROOT, "schools", "core.json");
const METADATA_PATH = path.join(MODULAR_ROOT, "metadata.json");
const METRIC_FILES = [
  "academic.json",
  "safety.json",
  "value.json",
  "employment.json",
  "internship.json",
  "weather.json",
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
      continue;
    }
    args[key] = next;
    i += 1;
  }
  return args;
}

function normalizeCountryCode(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase();
}

function toNumber(value, fallback) {
  if (value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function inferShortName(name) {
  const tokens = String(name)
    .split(/[^A-Za-z0-9]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
  const acronym = tokens.map((token) => token[0]).join("").toUpperCase();
  if (acronym.length >= 2) return acronym.slice(0, 8);
  return String(name).replace(/\s+/g, "").slice(0, 8).toUpperCase();
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function writeJson(filePath, payload) {
  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const id = String(args.id ?? "").trim();
  const name = String(args.name ?? "").trim();
  const country = String(args.country ?? "").trim();
  const countryCode = normalizeCountryCode(args.countryCode);
  const city = String(args.city ?? "").trim();

  if (!id || !name || !country || !countryCode || !city) {
    throw new Error(
      "Usage: node scripts/add-school.mjs --id <u-xxx> --name <name> --country <country> --countryCode <USA|GBR|...> --city <city> [--lat 0] [--lon 0] [--shortName XXX]",
    );
  }

  const core = await readJson(CORE_PATH);
  if (core.some((item) => item.id === id)) {
    throw new Error(`School id already exists: ${id}`);
  }

  const shortName = String(args.shortName ?? "").trim() || inferShortName(name);
  const lat = toNumber(args.lat, 0);
  const lon = toNumber(args.lon, 0);

  const newSchool = {
    id,
    name,
    shortName,
    country,
    countryCode,
    city,
    searchAliases: [name, shortName],
    coordinates: { lat, lon },
    climate: "mild",
    weather: {
      type: "mild",
      highC: 24,
      lowC: 5,
      humidity: 60,
    },
    seasons: {
      spring: 25,
      summer: 25,
      autumn: 25,
      winter: 25,
    },
    tuitionUsd: [20000, 45000],
    strongMajors: [],
    nobelLaureates: 0,
    admissionDifficulty: 65,
    chineseStudentShare: 8,
    chineseFriendly: 70,
    cityPopulation: 1000000,
    schoolPopulation: 12000,
    studentFacultyRatio: 12,
    gdpPerCapitaUsd: 30000,
    cityDevelopment: 70,
    cityIndustries: [],
    localCompanies: [],
    fitAdvice: "Add fit advice here.",
    intro: "Add school introduction here.",
  };

  core.push(newSchool);
  core.sort((a, b) => a.id.localeCompare(b.id));
  await writeJson(CORE_PATH, core);

  for (const fileName of METRIC_FILES) {
    const metricPath = path.join(MODULAR_ROOT, "metrics", fileName);
    const metricFile = await readJson(metricPath);
    metricFile.scores = metricFile.scores ?? {};
    if (metricFile.scores[id] === undefined) {
      metricFile.scores[id] = 60;
    }
    metricFile.updatedAt = new Date().toISOString();
    await writeJson(metricPath, metricFile);
  }

  const metadata = await readJson(METADATA_PATH);
  metadata.count = core.length;
  metadata.generatedAt = new Date().toISOString();
  metadata.notes = Array.isArray(metadata.notes) ? metadata.notes : [];
  metadata.notes.push(`Added school template: ${id} (${name})`);
  await writeJson(METADATA_PATH, metadata);

  console.log(`Added school template: ${id} (${name})`);
  console.log("Remember to set rankings in:");
  console.log(`- ${path.join(MODULAR_ROOT, "rankings", "usnews.json")}`);
  console.log(`- ${path.join(MODULAR_ROOT, "rankings", "qs.json")}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
