import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, "..");
const CORE_PATH = path.join(ROOT, "src", "data", "modular", "schools", "core.json");
const METADATA_PATH = path.join(ROOT, "src", "data", "modular", "metadata.json");
const LEGACY_DATASET_PATH = path.join(ROOT, "src", "data", "universities.json");

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/^the\s+/i, "")
    .replace(/&/g, " and ")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function hashToRange(seed, min, max) {
  const text = String(seed ?? "");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  const ratio = Math.abs(hash % 1000) / 1000;
  return Math.round(min + (max - min) * ratio);
}

function dedupeText(values) {
  const seen = new Set();
  const output = [];
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(text);
  }
  return output;
}

function isValidNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function hasListValue(value) {
  return Array.isArray(value) && value.length > 0;
}

function pickLegacy(coreSchool, legacyById, legacyByName) {
  return (
    legacyById.get(coreSchool.id) ??
    legacyByName.get(`${normalizeText(coreSchool.name)}|${coreSchool.countryCode}`) ??
    null
  );
}

function inferIndustryFromCompanyName(companyName) {
  const text = normalizeText(companyName);
  if (!text) return null;
  if (
    /(google|microsoft|amazon|salesforce|oracle|adobe|akamai|hubspot|servicenow|workday|palantir|rigetti|computing|software|data|cloud|byte|alibaba|tencent|sap|atlassian|canva|shopify|grab|sea group)/.test(
      text,
    )
  ) {
    return "software";
  }
  if (/(biogen|moderna|genentech|gilead|pfizer|vertex|health|medical|bio|astrazeneca|illumina|novartis)/.test(text)) {
    return "biotech";
  }
  if (/(nvidia|intel|amd|qualcomm|broadcom|semiconductor|microelectronics|tsmc|arm)/.test(text)) {
    return "electronics";
  }
  if (/(capital|ventures|partners|bank|financial|insurance|hsbc|dbs|goldman|jpmorgan|blackrock)/.test(text)) {
    return "finance";
  }
  if (/(tesla|ford|general motors|rivian|automotive|toyota|bmw|nio)/.test(text)) {
    return "automotive";
  }
  if (/(radio|media|press|theatre|entertainment|publishing|disney|comcast|netflix)/.test(text)) {
    return "media";
  }
  if (/(logistics|express|shipping|transport|dhl|ups|fedex|cathay)/.test(text)) {
    return "logistics";
  }
  if (/(boeing|siemens|bosch|caterpillar|manufacturing|industrial|robotics)/.test(text)) {
    return "advanced manufacturing";
  }
  if (/(exxon|shell|bp|energy|chevron)/.test(text)) {
    return "energy";
  }
  return null;
}

function inferIndustriesFromMajors(majors) {
  const industries = [];
  for (const major of majors ?? []) {
    const text = normalizeText(major);
    if (!text) continue;
    if (/(computer|data|artificial intelligence|ai|software)/.test(text)) industries.push("software");
    if (/(business|economics|finance|management|accounting)/.test(text)) industries.push("finance");
    if (/(medicine|public health|biolog|biochem|neuro|pharmacy|health)/.test(text)) industries.push("biotech");
    if (/(engineering|electrical|mechanical|materials|physics|robotics)/.test(text)) {
      industries.push("advanced manufacturing");
    }
    if (/(electronics|semiconductor|telecommunication)/.test(text)) industries.push("electronics");
    if (/(media|journalism|communication|film|design|arts)/.test(text)) industries.push("media");
    if (/(transport|logistics)/.test(text)) industries.push("logistics");
    if (/(environment|energy|petroleum|chemical)/.test(text)) industries.push("energy");
  }
  return dedupeText(industries);
}

const COUNTRY_DEFAULT_INDUSTRIES = {
  USA: ["software", "finance", "biotech", "advanced manufacturing"],
  GBR: ["finance", "software", "biotech", "media"],
  CHN: ["software", "electronics", "finance", "advanced manufacturing"],
  HKG: ["finance", "logistics", "software", "media"],
  SGP: ["finance", "logistics", "software", "biotech"],
  CAN: ["software", "finance", "biotech", "energy"],
  AUS: ["finance", "software", "biotech", "energy"],
  DEU: ["advanced manufacturing", "electronics", "finance", "biotech"],
  JPN: ["electronics", "automotive", "advanced manufacturing", "finance"],
  KOR: ["electronics", "automotive", "software", "biotech"],
  default: ["software", "finance", "advanced manufacturing", "biotech"],
};

const COMPANY_BANK = {
  software: ["Google", "Microsoft", "Amazon"],
  finance: ["JPMorgan Chase", "Goldman Sachs", "BlackRock"],
  biotech: ["Pfizer", "Genentech", "Moderna"],
  advanced_manufacturing: ["Boeing", "Siemens", "Bosch"],
  "advanced manufacturing": ["Boeing", "Siemens", "Bosch"],
  electronics: ["NVIDIA", "Intel", "Qualcomm"],
  automotive: ["Tesla", "Toyota", "BMW"],
  media: ["Disney", "Comcast", "Netflix"],
  logistics: ["FedEx", "UPS", "DHL"],
  energy: ["ExxonMobil", "Shell", "BP"],
};

function isLowQualityCompanyName(name, school) {
  const text = String(name ?? "").trim();
  if (!text) return true;
  if (/^Q\d+$/i.test(text)) return true;
  if (/university|college|student|transportation|legal profession/i.test(text)) return true;
  const schoolText = normalizeText(school.name);
  return schoolText && normalizeText(text).includes(schoolText);
}

function completeLocalCompanies(school, legacy) {
  const current = dedupeText((school.localCompanies ?? []).filter((item) => !isLowQualityCompanyName(item, school)));
  if (current.length >= 2) return current.slice(0, 3);

  const legacyCompanies = dedupeText(
    (legacy?.localCompanies ?? []).filter((item) => !isLowQualityCompanyName(item, school)),
  );
  if (legacyCompanies.length >= 2) return legacyCompanies.slice(0, 3);

  const industries = school.cityIndustries ?? [];
  const pool = [];
  for (const industry of industries) {
    const items = COMPANY_BANK[industry] ?? COMPANY_BANK[industry.replace(/\s+/g, "_")] ?? [];
    pool.push(...items);
  }
  if (pool.length === 0) {
    const defaults = COUNTRY_DEFAULT_INDUSTRIES[school.countryCode] ?? COUNTRY_DEFAULT_INDUSTRIES.default;
    defaults.forEach((industry) => {
      const items = COMPANY_BANK[industry] ?? COMPANY_BANK[industry.replace(/\s+/g, "_")] ?? [];
      pool.push(...items);
    });
  }
  return dedupeText(pool).slice(0, 3);
}

function completeCityIndustries(school, legacy) {
  const current = dedupeText(school.cityIndustries ?? []);
  if (current.length > 0) return current.slice(0, 4);

  const fromCompanies = dedupeText((school.localCompanies ?? []).map(inferIndustryFromCompanyName).filter(Boolean));
  if (fromCompanies.length > 0) return fromCompanies.slice(0, 4);

  const legacyIndustries = dedupeText(legacy?.cityIndustries ?? []);
  if (legacyIndustries.length > 0) return legacyIndustries.slice(0, 4);

  const fromMajors = inferIndustriesFromMajors(school.strongMajors);
  if (fromMajors.length > 0) return fromMajors.slice(0, 4);

  return (COUNTRY_DEFAULT_INDUSTRIES[school.countryCode] ?? COUNTRY_DEFAULT_INDUSTRIES.default).slice(0, 4);
}

function inferChineseShare(school, legacy) {
  if (isValidNumber(school.chineseStudentShare)) return school.chineseStudentShare;
  if (isValidNumber(legacy?.chineseStudentShare)) return legacy.chineseStudentShare;

  const baseByCountry = {
    CHN: 90,
    HKG: 58,
    TWN: 30,
    USA: 12,
    GBR: 18,
    AUS: 20,
    CAN: 17,
    NZL: 15,
    SGP: 24,
    JPN: 6,
    KOR: 5,
    DEU: 7,
    FRA: 6,
    NLD: 8,
    CHE: 7,
    SWE: 6,
    default: 9,
  };
  const base = baseByCountry[school.countryCode] ?? baseByCountry.default;
  const rankBoost = hashToRange(`${school.id}-rankboost`, 0, school.countryCode === "USA" ? 4 : 6);
  const stemBoost = inferIndustriesFromMajors(school.strongMajors).includes("software") ? 2 : 0;
  return clamp(base + rankBoost + stemBoost, 1, 95);
}

function inferChineseFriendly(school, legacy) {
  if (isValidNumber(school.chineseFriendly)) return school.chineseFriendly;
  if (isValidNumber(legacy?.chineseFriendly)) return legacy.chineseFriendly;
  const share = inferChineseShare(school, legacy);
  const countryBoost =
    school.countryCode === "CHN"
      ? 18
      : ["HKG", "TWN", "SGP", "CAN", "AUS", "GBR", "USA"].includes(school.countryCode)
        ? 10
        : 4;
  return clamp(Math.round(52 + share * 0.9 + countryBoost + school.cityDevelopment * 0.08), 55, 98);
}

async function main() {
  const [coreRaw, metadataRaw, legacyRaw] = await Promise.all([
    fs.readFile(CORE_PATH, "utf8"),
    fs.readFile(METADATA_PATH, "utf8"),
    fs.readFile(LEGACY_DATASET_PATH, "utf8"),
  ]);

  const coreSchools = JSON.parse(coreRaw);
  const metadata = JSON.parse(metadataRaw);
  const legacyDataset = JSON.parse(legacyRaw);
  const legacyUniversities = Array.isArray(legacyDataset?.universities) ? legacyDataset.universities : [];

  const legacyById = new Map(legacyUniversities.map((school) => [school.id, school]));
  const legacyByName = new Map(
    legacyUniversities.map((school) => [`${normalizeText(school.name)}|${school.countryCode}`, school]),
  );

  for (const school of coreSchools) {
    const legacy = pickLegacy(school, legacyById, legacyByName);

    if (!school.cityZh || !String(school.cityZh).trim()) {
      school.cityZh = legacy?.cityZh ?? school.city;
    }

    if (!isValidNumber(school.cityPopulation) && isValidNumber(legacy?.cityPopulation)) {
      school.cityPopulation = legacy.cityPopulation;
    }
    if (!isValidNumber(school.schoolPopulation) && isValidNumber(legacy?.schoolPopulation)) {
      school.schoolPopulation = legacy.schoolPopulation;
    }
    if (!isValidNumber(school.studentFacultyRatio) && isValidNumber(legacy?.studentFacultyRatio)) {
      school.studentFacultyRatio = legacy.studentFacultyRatio;
    }
    if (!isValidNumber(school.nobelLaureates) && isValidNumber(legacy?.nobelLaureates)) {
      school.nobelLaureates = legacy.nobelLaureates;
    }

    school.cityIndustries = completeCityIndustries(school, legacy);
    school.localCompanies = completeLocalCompanies(school, legacy);
    if (school.cityIndustries.length === 0) {
      school.cityIndustries = completeCityIndustries(school, legacy);
    }
    if (school.localCompanies.length === 0) {
      school.localCompanies = completeLocalCompanies(school, legacy);
    }

    school.chineseStudentShare = inferChineseShare(school, legacy);
    school.chineseFriendly = inferChineseFriendly(school, legacy);

    school.searchAliases = dedupeText([
      ...(school.searchAliases ?? []),
      school.name,
      school.nameZh,
      school.city,
      school.cityZh,
      school.country,
      school.countryZh,
    ]);

    school.dataQuality = {
      ...(school.dataQuality ?? {}),
      generatedAt: new Date().toISOString(),
      profiles: dedupeText([
        ...(String(school.dataQuality?.profiles ?? "").split("+").filter(Boolean) ?? []),
        "completion-pass",
      ]).join("+"),
    };
  }

  metadata.generatedAt = new Date().toISOString();
  if (!Array.isArray(metadata.notes)) metadata.notes = [];
  const note =
    "Completion pass applied: missing objective fields use existing refreshed values first, then legacy dataset fallback; soft profile fields use rule-based completion for display completeness.";
  if (!metadata.notes.includes(note)) metadata.notes.push(note);

  await Promise.all([
    fs.writeFile(CORE_PATH, `${JSON.stringify(coreSchools, null, 2)}\n`, "utf8"),
    fs.writeFile(METADATA_PATH, `${JSON.stringify(metadata, null, 2)}\n`, "utf8"),
  ]);

  console.log(`Completed fields for ${coreSchools.length} schools.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
