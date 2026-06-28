import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODULAR_ROOT = path.resolve(__dirname, "..", "src", "data", "modular");
const CORE_PATH = path.join(MODULAR_ROOT, "schools", "core.json");
const USNEWS_PATH = path.join(MODULAR_ROOT, "rankings", "usnews.json");
const QS_PATH = path.join(MODULAR_ROOT, "rankings", "qs.json");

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

function normalizeToken(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function parseDelimitedLine(line, delimiter) {
  const out = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (char === "\"") {
      const next = line[i + 1];
      if (inQuotes && next === "\"") {
        current += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === delimiter && !inQuotes) {
      out.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  out.push(current);
  return out;
}

function pickDelimiter(headerLine) {
  const candidates = [",", "\t", ";", "|"];
  let best = ",";
  let bestCount = -1;
  for (const delimiter of candidates) {
    const count = headerLine.split(delimiter).length;
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

function parseTableText(text) {
  const lines = text
    .split(/\r?\n/g)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = pickDelimiter(lines[0]);
  const headers = parseDelimitedLine(lines[0], delimiter).map((item) => item.trim());
  const rows = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseDelimitedLine(lines[i], delimiter);
    const row = {};
    headers.forEach((header, idx) => {
      row[header] = (cells[idx] ?? "").trim();
    });
    rows.push(row);
  }

  return rows;
}

async function readRows(filePath) {
  const content = await fs.readFile(filePath, "utf8");
  const extension = path.extname(filePath).toLowerCase();

  if (extension === ".json") {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.rows)) return parsed.rows;
    if (Array.isArray(parsed.data)) return parsed.data;
    throw new Error(`Unsupported JSON format: ${filePath}`);
  }

  return parseTableText(content);
}

function parseRank(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).replace(/[^\d]/g, "");
  if (!normalized) return null;
  const rank = Number.parseInt(normalized, 10);
  if (!Number.isFinite(rank) || rank <= 0) return null;
  return rank;
}

function findColumn(headers, candidates) {
  const normalizedHeaders = headers.map((header) => normalizeToken(header));
  for (const candidate of candidates) {
    const target = normalizeToken(candidate);
    const index = normalizedHeaders.indexOf(target);
    if (index >= 0) return headers[index];
  }
  return null;
}

function findValue(row, columnNames) {
  for (const columnName of columnNames) {
    const value = row[columnName];
    if (value !== undefined && value !== null && String(value).trim()) return value;
  }
  return null;
}

function buildSchoolIndexes(coreSchools) {
  const byId = new Map();
  const namesToIds = new Map();

  for (const school of coreSchools) {
    byId.set(school.id, school);

    const aliases = [
      school.id,
      school.name,
      school.nameZh,
      school.shortName,
      ...(Array.isArray(school.searchAliases) ? school.searchAliases : []),
    ].filter(Boolean);

    for (const alias of aliases) {
      const key = normalizeToken(alias);
      if (!key) continue;
      if (!namesToIds.has(key)) namesToIds.set(key, new Set());
      namesToIds.get(key).add(school.id);
    }
  }

  return { byId, namesToIds };
}

function resolveSchoolId(row, byId, namesToIds, idColumns, nameColumns) {
  const rawId = findValue(row, idColumns);
  if (rawId) {
    const id = String(rawId).trim();
    if (byId.has(id)) return { schoolId: id, mode: "id" };
  }

  const rawName = findValue(row, nameColumns);
  if (!rawName) return { schoolId: null, mode: "missing-name" };

  const key = normalizeToken(rawName);
  const candidates = namesToIds.get(key);
  if (!candidates || candidates.size === 0) return { schoolId: null, mode: "name-not-found" };
  if (candidates.size > 1) return { schoolId: null, mode: "name-ambiguous" };

  return { schoolId: [...candidates][0], mode: "name" };
}

function rankingFilePath(source) {
  return source === "usnews" ? USNEWS_PATH : QS_PATH;
}

function sourceDisplayName(source) {
  return source === "usnews" ? "US News National Universities" : "QS";
}

async function loadRankingFile(source) {
  const filePath = rankingFilePath(source);
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function saveRankingFile(source, payload) {
  const filePath = rankingFilePath(source);
  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function collectColumnHints(source, headers) {
  const idColumn = findColumn(headers, ["id", "school_id", "university_id", "uid"]);
  const nameColumn = findColumn(headers, [
    "name",
    "school_name",
    "university",
    "university_name",
    "学校",
    "学校名称",
    "大学",
  ]);
  const rankColumn = findColumn(headers, [
    source === "usnews" ? "usnews_rank" : "qs_rank",
    "rank",
    "ranking",
    "world_rank",
    "global_rank",
    "名次",
    "排名",
  ]);
  const yearColumn = findColumn(headers, ["year", "ranking_year", "年份", "年度"]);

  return { idColumn, nameColumn, rankColumn, yearColumn };
}

async function applyImport({
  source,
  inputPath,
  fixedYear,
  schoolIndexes,
}) {
  const rows = await readRows(inputPath);
  if (rows.length === 0) {
    throw new Error(`${sourceDisplayName(source)} import file is empty: ${inputPath}`);
  }

  const headers = Object.keys(rows[0]);
  const { idColumn, nameColumn, rankColumn, yearColumn } = collectColumnHints(source, headers);
  if (!rankColumn) {
    throw new Error(
      `${sourceDisplayName(source)} import failed: could not find rank column in ${inputPath}`,
    );
  }

  const idColumns = [idColumn, "id", "school_id", "university_id"].filter(Boolean);
  const nameColumns = [nameColumn, "name", "school_name", "university"].filter(Boolean);

  const rankingPayload = await loadRankingFile(source);
  const rankings = rankingPayload.rankings ?? {};
  const unmatched = [];
  let updated = 0;

  for (const row of rows) {
    const rank = parseRank(row[rankColumn]);
    if (rank === null) continue;

    const { schoolId, mode } = resolveSchoolId(
      row,
      schoolIndexes.byId,
      schoolIndexes.namesToIds,
      idColumns,
      nameColumns,
    );
    if (!schoolId) {
      unmatched.push({ row, reason: mode });
      continue;
    }

    const rowYearRaw = yearColumn ? row[yearColumn] : null;
    const rowYear =
      rowYearRaw !== null && rowYearRaw !== undefined && String(rowYearRaw).trim()
        ? String(rowYearRaw).trim()
        : null;
    const year = fixedYear ?? rowYear ?? rankings[schoolId]?.year ?? null;

    rankings[schoolId] = { rank, year };
    updated += 1;
  }

  rankingPayload.rankings = rankings;
  rankingPayload.meta = {
    ...(rankingPayload.meta ?? {}),
    updatedAt: new Date().toISOString(),
  };
  await saveRankingFile(source, rankingPayload);

  const unmatchedPath = path.join(
    MODULAR_ROOT,
    "rankings",
    `unmatched-${source}.json`,
  );
  await fs.writeFile(
    unmatchedPath,
    `${JSON.stringify(
      {
        source,
        inputPath,
        generatedAt: new Date().toISOString(),
        totalRows: rows.length,
        unmatchedCount: unmatched.length,
        unmatched,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  return {
    source,
    rows: rows.length,
    updated,
    unmatched: unmatched.length,
    unmatchedPath,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const usnewsInput = typeof args.usnews === "string" ? args.usnews : null;
  const qsInput = typeof args.qs === "string" ? args.qs : null;

  if (!usnewsInput && !qsInput) {
    throw new Error(
      "Usage: node scripts/import-rankings.mjs --usnews <path/to/usnews.csv|json> --qs <path/to/qs.csv|json>",
    );
  }

  const coreSchools = JSON.parse(await fs.readFile(CORE_PATH, "utf8"));
  const schoolIndexes = buildSchoolIndexes(coreSchools);

  const results = [];

  if (usnewsInput) {
    results.push(
      await applyImport({
        source: "usnews",
        inputPath: path.resolve(process.cwd(), usnewsInput),
        fixedYear:
          typeof args["year-usnews"] === "string"
            ? args["year-usnews"].trim()
            : null,
        schoolIndexes,
      }),
    );
  }

  if (qsInput) {
    results.push(
      await applyImport({
        source: "qs",
        inputPath: path.resolve(process.cwd(), qsInput),
        fixedYear:
          typeof args["year-qs"] === "string"
            ? args["year-qs"].trim()
            : null,
        schoolIndexes,
      }),
    );
  }

  for (const result of results) {
    console.log(
      `[${sourceDisplayName(result.source)}] rows=${result.rows}, updated=${result.updated}, unmatched=${result.unmatched}`,
    );
    console.log(`Unmatched details: ${result.unmatchedPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
