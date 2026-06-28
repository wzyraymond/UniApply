import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENT = "WorldUniversityAssistant/zh-enrichment-1.0";
const DATASET_PATH = path.resolve(__dirname, "..", "src", "data", "universities.json");
const MANUAL_NAMES_PATH = path.resolve(__dirname, "..", "ALL_SCHOOL_NAMES.txt");

const STOP_WORDS = new Set(["of", "the", "and", "for", "at", "in", "&", "to"]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeNameKey(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

function dedupe(values) {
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

function englishTokens(name) {
  return String(name ?? "")
    .replace(/[()]/g, " ")
    .replace(/[^\w\s-]+/g, " ")
    .replace(/_/g, " ")
    .split(/[\s-]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function acronymAliases(name) {
  const words = englishTokens(name);
  if (words.length === 0) return [];

  const aliases = new Set();
  const allInitials = words.map((word) => word[0].toUpperCase()).join("");
  if (allInitials.length >= 2) aliases.add(allInitials);

  const significant = words.filter((word) => !STOP_WORDS.has(word.toLowerCase()));
  const significantInitials = significant.map((word) => word[0].toUpperCase()).join("");
  if (significantInitials.length >= 2) aliases.add(significantInitials);

  if (
    words.length >= 3 &&
    words[0].toLowerCase() === "university" &&
    words[1].toLowerCase() === "of"
  ) {
    const tail = words.slice(2).filter((word) => !STOP_WORDS.has(word.toLowerCase()));
    const uAlias = `U${tail.map((word) => word[0].toUpperCase()).join("")}`;
    if (uAlias.length >= 3) aliases.add(uAlias);
  }

  const commaParts = String(name ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (commaParts.length >= 2) {
    const partA = acronymAliases(commaParts[0]);
    const partBWords = englishTokens(commaParts.slice(1).join(" "));
    const partB = partBWords
      .filter((word) => !STOP_WORDS.has(word.toLowerCase()))
      .map((word) => word[0].toUpperCase())
      .join("");
    partA.forEach((a) => {
      if (a.startsWith("U") && partB) aliases.add(`${a}${partB}`);
    });
  }

  return [...aliases];
}

function buildAliases(university) {
  const base = [
    university.shortName,
    university.name,
    university.nameZh,
    ...(Array.isArray(university.searchAliases) ? university.searchAliases : []),
    ...acronymAliases(university.name),
    String(university.name ?? "").replace(/\s+/g, ""),
    String(university.nameZh ?? "").replace(/\s+/g, ""),
  ];
  return dedupe(base);
}

async function fetchJson(url, retries = 5) {
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": USER_AGENT },
      });
      if (response.status === 429) {
        await sleep(700 + i * 400);
        throw new Error("429");
      }
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      if (i === retries - 1) throw error;
      await sleep(360 + i * 320);
    }
  }
  throw new Error(`Failed to fetch json: ${url}`);
}

const searchCache = new Map();
const entityCache = new Map();

async function searchWikidata(query) {
  if (searchCache.has(query)) return searchCache.get(query);
  const url =
    "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=" +
    encodeURIComponent(query);
  const data = await fetchJson(url, 4);
  const result = data.search ?? [];
  searchCache.set(query, result);
  return result;
}

async function getEntity(qid) {
  if (entityCache.has(qid)) return entityCache.get(qid);
  const url = `https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`;
  const data = await fetchJson(url, 4);
  const entity = data.entities?.[qid] ?? null;
  entityCache.set(qid, entity);
  return entity;
}

function scoreCandidate(candidate, university) {
  const normalizedLabel = normalizeNameKey(candidate.label ?? "");
  const normalizedName = normalizeNameKey(university.name ?? "");
  let score = 0;
  if (normalizedLabel === normalizedName) score += 140;
  if (
    normalizedLabel.includes(normalizedName) ||
    normalizedName.includes(normalizedLabel)
  ) {
    score += 46;
  }
  const description = String(candidate.description ?? "").toLowerCase();
  if (description.includes("university") || description.includes("college")) score += 24;
  if (description.includes(String(university.country ?? "").toLowerCase())) score += 12;
  return score;
}

async function resolveChineseFromWikidata(university) {
  const candidates = await searchWikidata(`${university.name} ${university.country}`);
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const best = [...candidates].sort(
    (a, b) => scoreCandidate(b, university) - scoreCandidate(a, university),
  )[0];
  if (!best?.id) return null;
  const entity = await getEntity(best.id);
  if (!entity) return null;

  const nameZh =
    entity.labels?.["zh-cn"]?.value ??
    entity.labels?.["zh-hans"]?.value ??
    entity.labels?.zh?.value ??
    entity.labels?.["zh-hant"]?.value ??
    null;
  const aliases = dedupe(
    [
      ...(entity.aliases?.zh ?? []).map((item) => item.value),
      ...(entity.aliases?.["zh-cn"] ?? []).map((item) => item.value),
      ...(entity.aliases?.["zh-hans"] ?? []).map((item) => item.value),
      ...(entity.aliases?.["zh-hant"] ?? []).map((item) => item.value),
    ].filter(Boolean),
  );

  if (!nameZh && aliases.length === 0) return null;
  return { nameZh, aliases };
}

async function parseManualMap() {
  const manualText = await fs.readFile(MANUAL_NAMES_PATH, "utf8");
  const lines = manualText.split(/\r?\n/g);
  const byEn = new Map();
  for (const line of lines) {
    const match = line.match(/^\s*\d+\.\s*(.+?)\s*\((.+?)\)\s*$/);
    if (!match) continue;
    const zh = match[1].trim();
    const en = match[2].trim();
    if (!zh || !en) continue;
    byEn.set(normalizeNameKey(en), zh);
  }
  return byEn;
}

async function main() {
  const dataset = JSON.parse(await fs.readFile(DATASET_PATH, "utf8"));
  const universities = Array.isArray(dataset.universities) ? dataset.universities : [];
  const manualMap = await parseManualMap();

  let manualApplied = 0;
  for (const university of universities) {
    if (university.nameZh && String(university.nameZh).trim()) continue;
    const manual = manualMap.get(normalizeNameKey(university.name));
    if (manual) {
      university.nameZh = manual;
      manualApplied += 1;
    }
  }

  const missing = universities.filter(
    (item) => !(item.nameZh && String(item.nameZh).trim()),
  );
  console.log(
    `Manual Chinese names applied: ${manualApplied}; remaining missing: ${missing.length}`,
  );

  let wikidataHit = 0;
  for (let i = 0; i < missing.length; i += 1) {
    const university = missing[i];
    try {
      const resolved = await resolveChineseFromWikidata(university);
      if (resolved?.nameZh) {
        university.nameZh = resolved.nameZh;
      }
      if (resolved?.aliases?.length) {
        university.searchAliases = dedupe([
          ...(Array.isArray(university.searchAliases) ? university.searchAliases : []),
          ...resolved.aliases,
        ]);
      }
      if (resolved?.nameZh || (resolved?.aliases?.length ?? 0) > 0) {
        wikidataHit += 1;
      }
    } catch {
      // Keep going; remaining entries will use fallback label.
    }
    if ((i + 1) % 30 === 0) {
      console.log(`Wikidata enrichment progress: ${i + 1}/${missing.length}`);
    }
    await sleep(90);
  }

  let fallbackFilled = 0;
  for (const university of universities) {
    if (university.nameZh && String(university.nameZh).trim()) continue;
    university.nameZh = `待补中文名：${university.name}`;
    fallbackFilled += 1;
  }

  for (const university of universities) {
    university.searchAliases = buildAliases(university);
  }

  dataset.metadata = {
    ...(dataset.metadata ?? {}),
    generatedAt: new Date().toISOString(),
    notes: [
      ...(Array.isArray(dataset.metadata?.notes) ? dataset.metadata.notes : []),
      `Chinese name enrichment applied (manual=${manualApplied}, wikidata=${wikidataHit}, fallback=${fallbackFilled}).`,
    ],
  };

  await fs.writeFile(DATASET_PATH, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
  console.log(
    `Done. total=${universities.length}, wikidataHit=${wikidataHit}, fallbackFilled=${fallbackFilled}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

