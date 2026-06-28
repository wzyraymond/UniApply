import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, "..");
const MODULAR_ROOT = path.join(ROOT, "src", "data", "modular");
const CORE_PATH = path.join(MODULAR_ROOT, "schools", "core.json");
const USNEWS_PATH = path.join(MODULAR_ROOT, "rankings", "usnews.json");
const QS_PATH = path.join(MODULAR_ROOT, "rankings", "qs.json");
const ACADEMIC_PATH = path.join(MODULAR_ROOT, "metrics", "academic.json");
const OUTPUT_DIR = path.join(ROOT, "data", "ranking_sources");
const USNEWS_API_BASE =
  "https://www.usnews.com/best-colleges/api/search?_sort=rank&_sortDirection=asc&_mode=table&schoolType=national-universities";

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rankToAcademic(rank) {
  if (!Number.isFinite(rank) || rank <= 0) return 50;
  if (rank <= 10) return clamp(Math.round(98 - (rank - 1) * 0.9), 35, 99);
  if (rank <= 50) return clamp(Math.round(90 - (rank - 10) * 0.45), 35, 99);
  if (rank <= 120) return clamp(Math.round(72 - (rank - 50) * 0.22), 35, 99);
  if (rank <= 300) return clamp(Math.round(58 - (rank - 120) * 0.08), 30, 99);
  return clamp(Math.round(44 - (rank - 300) * 0.04), 24, 99);
}

function normalizeName(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/--/g, " ")
    .replace(/^the\s+/i, "")
    .replace(/&/g, " and ")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const STOP_WORDS = new Set([
  "university",
  "college",
  "institute",
  "school",
  "of",
  "the",
  "and",
  "at",
  "for",
  "in",
  "state",
  "campus",
]);

function tokenSet(value) {
  return new Set(
    normalizeName(value)
      .split(" ")
      .filter((token) => token && !STOP_WORDS.has(token)),
  );
}

function diceCoefficient(a, b) {
  const x = normalizeName(a).replace(/\s+/g, "");
  const y = normalizeName(b).replace(/\s+/g, "");
  if (!x || !y) return 0;
  if (x === y) return 1;

  const bigrams = (str) => {
    const map = new Map();
    for (let i = 0; i < str.length - 1; i += 1) {
      const key = str.slice(i, i + 2);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  };
  const aBigrams = bigrams(x);
  const bBigrams = bigrams(y);

  let overlap = 0;
  for (const [key, countA] of aBigrams.entries()) {
    const countB = bBigrams.get(key) ?? 0;
    overlap += Math.min(countA, countB);
  }
  return (2 * overlap) / Math.max(1, x.length + y.length - 2);
}

function tokenJaccard(a, b) {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return intersection / Math.max(1, union);
}

function similarity(a, b) {
  const exactA = normalizeName(a);
  const exactB = normalizeName(b);
  if (exactA && exactA === exactB) return 1;
  const dice = diceCoefficient(a, b);
  const jaccard = tokenJaccard(a, b);
  return 0.52 * dice + 0.48 * jaccard;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/g).filter((line) => line.trim());
  if (lines.length === 0) return [];
  const header = lines[0].split(",").map((item) => item.trim().toLowerCase());
  const nameIdx = header.indexOf("name");
  const rankIdx = header.indexOf("rank");
  const yearIdx = header.indexOf("year");
  if (nameIdx < 0 || rankIdx < 0) return [];

  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    const cells = [];
    let current = "";
    let inQuotes = false;
    for (let j = 0; j < line.length; j += 1) {
      const char = line[j];
      if (char === "\"") {
        const next = line[j + 1];
        if (inQuotes && next === "\"") {
          current += "\"";
          j += 1;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }
      if (char === "," && !inQuotes) {
        cells.push(current);
        current = "";
      } else {
        current += char;
      }
    }
    cells.push(current);

    const name = String(cells[nameIdx] ?? "").trim();
    const rank = Number.parseInt(String(cells[rankIdx] ?? "").replace(/[^\d]/g, ""), 10);
    const year = yearIdx >= 0 ? String(cells[yearIdx] ?? "").trim() : "";
    if (!name || !Number.isFinite(rank) || rank <= 0) continue;
    rows.push({ name, rank, year });
  }
  return rows;
}

function buildSchoolAliases(school) {
  const aliases = new Set();
  const candidates = [
    school.name,
    school.nameZh,
    school.shortName,
    ...(Array.isArray(school.searchAliases) ? school.searchAliases : []),
  ];
  for (const value of candidates) {
    const text = String(value ?? "").trim();
    if (!text) continue;
    aliases.add(text);
    aliases.add(normalizeName(text));
  }
  return [...aliases];
}

function matchRowsToSchools(rows, schools) {
  const byExact = new Map();
  const schoolData = schools.map((school) => {
    const aliases = buildSchoolAliases(school);
    aliases.forEach((alias) => {
      const key = normalizeName(alias);
      if (!key) return;
      if (!byExact.has(key)) byExact.set(key, []);
      byExact.get(key).push(school);
    });
    return { school, aliases };
  });

  const matched = new Map();
  const unmatched = [];
  const usedSchoolIds = new Set();

  for (const row of rows) {
    const rowKey = normalizeName(row.name);
    if (!rowKey) {
      unmatched.push({ row, reason: "empty-name" });
      continue;
    }

    const exactCandidates = byExact.get(rowKey) ?? [];
    if (exactCandidates.length === 1) {
      const target = exactCandidates[0];
      if (!usedSchoolIds.has(target.id)) {
        matched.set(target.id, row);
        usedSchoolIds.add(target.id);
        continue;
      }
    }

    let best = null;
    let second = null;
    for (const item of schoolData) {
      const school = item.school;
      if (usedSchoolIds.has(school.id)) continue;
      let score = 0;
      for (const alias of item.aliases) {
        score = Math.max(score, similarity(row.name, alias));
      }
      if (!best || score > best.score) {
        second = best;
        best = { school, score };
      } else if (!second || score > second.score) {
        second = { school, score };
      }
    }

    const secondScore = second?.score ?? 0;
    const bestScore = best?.score ?? 0;
    const confident =
      (bestScore >= 0.92 && bestScore - secondScore >= 0.03) ||
      (bestScore >= 0.86 && bestScore - secondScore >= 0.08) ||
      (bestScore >= 0.8 && bestScore - secondScore >= 0.16);

    if (!best || !confident) {
      unmatched.push({ row, reason: "fuzzy-not-confident", bestScore });
      continue;
    }

    matched.set(best.school.id, row);
    usedSchoolIds.add(best.school.id);
  }

  return { matched, unmatched };
}

async function fetchUsnewsNationalRows() {
  const headers = { "user-agent": "Mozilla/5.0" };
  const rows = [];

  const page1 = await fetch(`${USNEWS_API_BASE}&_page=1`, { headers });
  if (!page1.ok) throw new Error(`USNews request failed: ${page1.status}`);
  const json1 = await page1.json();
  const totalPages = Number(json1?.data?.total_pages ?? 1);

  const collect = (json) => {
    for (const item of json?.data?.items ?? []) {
      const name = String(item?.institution?.displayName ?? "").trim();
      const rank = Number(item?.institution?.rankingSortRank ?? NaN);
      if (!name || !Number.isFinite(rank) || rank <= 0) continue;
      rows.push({ name, rank, year: "2025-2026" });
    }
  };

  collect(json1);
  for (let page = 2; page <= totalPages; page += 1) {
    const res = await fetch(`${USNEWS_API_BASE}&_page=${page}`, { headers });
    if (!res.ok) throw new Error(`USNews page ${page} failed: ${res.status}`);
    collect(await res.json());
  }

  const dedup = new Map();
  for (const row of rows) {
    const key = normalizeName(row.name);
    if (!dedup.has(key) || row.rank < dedup.get(key).rank) dedup.set(key, row);
  }
  return [...dedup.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  const coreSchools = JSON.parse(await fs.readFile(CORE_PATH, "utf8"));
  const usSchools = coreSchools.filter((school) => school.countryCode === "USA");
  const nonUsSchools = coreSchools.filter((school) => school.countryCode !== "USA");

  const usnewsRows = await fetchUsnewsNationalRows();
  await fs.writeFile(
    path.join(OUTPUT_DIR, "usnews_national_2025_2026.json"),
    `${JSON.stringify(
      {
        source: "US News Best Colleges - National Universities",
        year: "2025-2026",
        count: usnewsRows.length,
        items: usnewsRows,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const qsCsvPath = path.join(OUTPUT_DIR, "qs_world_2026_top1500.csv");
  const qsCsvText = await fs.readFile(qsCsvPath, "utf8");
  const qsRows = parseCsv(qsCsvText);

  const usMatch = matchRowsToSchools(usnewsRows, usSchools);
  const qsMatch = matchRowsToSchools(qsRows, nonUsSchools);

  const usnewsPayload = JSON.parse(await fs.readFile(USNEWS_PATH, "utf8"));
  const qsPayload = JSON.parse(await fs.readFile(QS_PATH, "utf8"));
  const academicPayload = JSON.parse(await fs.readFile(ACADEMIC_PATH, "utf8"));

  const usnewsRankings = {};
  const qsRankings = {};
  const academicScores = { ...(academicPayload.scores ?? {}) };

  for (const school of usSchools) {
    const row = usMatch.matched.get(school.id);
    if (row) {
      usnewsRankings[school.id] = { rank: row.rank, year: row.year || "2025-2026" };
      academicScores[school.id] = rankToAcademic(row.rank);
    } else {
      usnewsRankings[school.id] = { rank: null, year: "2025-2026" };
      academicScores[school.id] = rankToAcademic(null);
    }
  }

  for (const school of nonUsSchools) {
    const row = qsMatch.matched.get(school.id);
    if (row) {
      qsRankings[school.id] = { rank: row.rank, year: row.year || "2026" };
      academicScores[school.id] = rankToAcademic(row.rank);
    } else {
      qsRankings[school.id] = { rank: null, year: "2026" };
      academicScores[school.id] = rankToAcademic(null);
    }
  }

  usnewsPayload.meta = {
    ...(usnewsPayload.meta ?? {}),
    source: "USNews National Universities (Undergraduate)",
    updatedAt: new Date().toISOString(),
  };
  usnewsPayload.rankings = usnewsRankings;

  qsPayload.meta = {
    ...(qsPayload.meta ?? {}),
    source: "QS World University Rankings",
    updatedAt: new Date().toISOString(),
  };
  qsPayload.rankings = qsRankings;

  academicPayload.updatedAt = new Date().toISOString();
  academicPayload.scores = academicScores;

  await fs.writeFile(USNEWS_PATH, `${JSON.stringify(usnewsPayload, null, 2)}\n`, "utf8");
  await fs.writeFile(QS_PATH, `${JSON.stringify(qsPayload, null, 2)}\n`, "utf8");
  await fs.writeFile(ACADEMIC_PATH, `${JSON.stringify(academicPayload, null, 2)}\n`, "utf8");

  await fs.writeFile(
    path.join(OUTPUT_DIR, "unmatched-usnews-national-2025-2026.json"),
    `${JSON.stringify(
      {
        source: "USNews National Universities (Undergraduate)",
        totalRows: usnewsRows.length,
        matched: usMatch.matched.size,
        unmatched: usMatch.unmatched.length,
        items: usMatch.unmatched.slice(0, 300),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  await fs.writeFile(
    path.join(OUTPUT_DIR, "unmatched-qs-world-2026.json"),
    `${JSON.stringify(
      {
        source: "QS World University Rankings 2026",
        totalRows: qsRows.length,
        matched: qsMatch.matched.size,
        unmatched: qsMatch.unmatched.length,
        items: qsMatch.unmatched.slice(0, 500),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  console.log(
    `US schools: ${usSchools.length}, matched USNews national: ${usMatch.matched.size}, unmatched: ${usMatch.unmatched.length}`,
  );
  console.log(
    `Non-US schools: ${nonUsSchools.length}, matched QS 2026: ${qsMatch.matched.size}, unmatched: ${qsMatch.unmatched.length}`,
  );
  console.log(`Updated files:`);
  console.log(`- ${USNEWS_PATH}`);
  console.log(`- ${QS_PATH}`);
  console.log(`- ${ACADEMIC_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
