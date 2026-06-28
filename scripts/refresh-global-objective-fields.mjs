import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, "..");
const CORE_PATH = path.join(ROOT, "src", "data", "modular", "schools", "core.json");
const METADATA_PATH = path.join(ROOT, "src", "data", "modular", "metadata.json");
const SCHOOL_QID_CACHE_PATH = path.join(ROOT, "data", "ranking_sources", "school-qids.json");
const CITY_CACHE_PATH = path.join(ROOT, "data", "ranking_sources", "global-city-facts.json");
const REFRESH_SUMMARY_PATH = path.join(
  ROOT,
  "data",
  "ranking_sources",
  "global-objective-refresh-summary.json",
);

const USER_AGENT = "WorldUniversityAssistant/2026.04 (global objective refresh)";
const FETCH_TIMEOUT_MS = 12000;
const DRY_RUN = process.env.DRY_RUN === "1";
const REFRESH_LIMIT = Number.parseInt(process.env.REFRESH_LIMIT ?? "", 10);

const WIKIDATA_SEARCH_URL =
  "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=";
const WIKIDATA_ENTITY_URL_PREFIX = "https://www.wikidata.org/wiki/Special:EntityData/";
const WIKIDATA_SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";

const schoolQidCache = new Map();
const cityCache = new Map();
const searchCache = new Map();
const entityCache = new Map();
const wikipediaCache = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function parseNumber(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseLeadingNumber(value) {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/[-+~>]?(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1].replace(/,/g, ""));
  return Number.isFinite(num) ? num : null;
}

function parseRatioFromText(value) {
  const ratioMatch = /(\d{1,2}(?:\.\d+)?)\s*(?::|to)\s*1/i.exec(String(value ?? ""));
  if (ratioMatch) {
    const ratio = Number.parseFloat(ratioMatch[1]);
    return Number.isFinite(ratio) ? Math.round(ratio) : null;
  }
  const directMatch = /(\d{1,2}(?:\.\d+)?)/.exec(String(value ?? ""));
  if (!directMatch) return null;
  const ratio = Number.parseFloat(directMatch[1]);
  return Number.isFinite(ratio) ? Math.round(ratio) : null;
}

function quantityToNumber(rawQuantity) {
  if (rawQuantity === null || rawQuantity === undefined) return null;
  if (typeof rawQuantity === "number" && Number.isFinite(rawQuantity)) {
    return Math.abs(rawQuantity);
  }
  if (typeof rawQuantity === "string") {
    const num = Number.parseFloat(rawQuantity);
    return Number.isFinite(num) ? Math.abs(num) : null;
  }
  if (typeof rawQuantity === "object") {
    const amount = parseNumber(rawQuantity.amount);
    return amount === null ? null : Math.abs(amount);
  }
  return null;
}

function extractYearFromStatement(statement) {
  const qualifierTime =
    statement?.qualifiers?.P585?.[0]?.datavalue?.value?.time ??
    statement?.qualifiers?.P577?.[0]?.datavalue?.value?.time ??
    "";
  const match = /\+(\d{4})/.exec(String(qualifierTime));
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  return Number.isFinite(year) ? year : null;
}

function latestQuantityFromClaims(claims) {
  if (!Array.isArray(claims) || claims.length === 0) return null;
  let picked = null;
  for (const statement of claims) {
    const value = quantityToNumber(statement?.mainsnak?.datavalue?.value);
    if (!Number.isFinite(value) || value < 0) continue;
    const year = extractYearFromStatement(statement);
    if (!picked || (year ?? 0) > (picked.year ?? 0)) {
      picked = { value, year };
      continue;
    }
    if ((year ?? 0) === (picked.year ?? 0) && value > picked.value) {
      picked = { value, year };
    }
  }
  return picked;
}

function extractChineseLabel(entity) {
  return (
    entity?.labels?.["zh-cn"]?.value ??
    entity?.labels?.["zh-hans"]?.value ??
    entity?.labels?.zh?.value ??
    entity?.labels?.["zh-hant"]?.value ??
    null
  );
}

function extractEntityIdsFromClaims(claims) {
  if (!Array.isArray(claims)) return [];
  const ids = [];
  for (const statement of claims) {
    const id = statement?.mainsnak?.datavalue?.value?.id;
    if (typeof id === "string" && /^Q\d+$/.test(id)) ids.push(id);
  }
  return [...new Set(ids)];
}

function extractSchoolCityQids(entity) {
  return [
    ...extractEntityIdsFromClaims(entity?.claims?.P131),
    ...extractEntityIdsFromClaims(entity?.claims?.P159),
    ...extractEntityIdsFromClaims(entity?.claims?.P276),
  ];
}

function normalizeIndustryLabel(label) {
  const text = normalizeText(label);
  if (!text) return null;
  if (
    text.includes("software") ||
    text.includes("internet") ||
    text.includes("cloud") ||
    text.includes("web hosting") ||
    text.includes("information technology") ||
    text.includes("analytics") ||
    text.includes("artificial intelligence") ||
    text.includes("machine learning") ||
    text.includes("automation") ||
    text.includes("customer relationship management") ||
    text.includes("saas") ||
    text.includes("software as a service") ||
    text.includes("marketing technology")
  ) {
    return "software";
  }
  if (
    text.includes("biotech") ||
    text.includes("pharmaceutical") ||
    text.includes("drug") ||
    text.includes("medical") ||
    text.includes("health care") ||
    text.includes("life science")
  ) {
    return "biotech";
  }
  if (
    text.includes("finance") ||
    text.includes("bank") ||
    text.includes("insurance") ||
    text.includes("investment") ||
    text.includes("venture capital") ||
    text.includes("private equity") ||
    text.includes("asset management")
  ) {
    return "finance";
  }
  if (
    text.includes("semiconductor") ||
    text.includes("electronics") ||
    text.includes("telecommunications") ||
    text.includes("chip")
  ) {
    return "electronics";
  }
  if (
    text.includes("manufacturing") ||
    text.includes("industrial") ||
    text.includes("machinery") ||
    text.includes("robotics")
  ) {
    return "advanced manufacturing";
  }
  if (text.includes("energy") || text.includes("oil") || text.includes("gas")) return "energy";
  if (text.includes("automotive")) return "automotive";
  if (text.includes("logistics") || text.includes("transport")) return "logistics";
  if (text.includes("consulting")) return "consulting";
  if (text.includes("media") || text.includes("publishing")) return "media";
  if (text.includes("retail") || text.includes("consumer")) return "retail";
  return null;
}

function decodeHtml(text) {
  return String(text ?? "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'");
}

function stripHtml(value) {
  return decodeHtml(
    String(value ?? "")
      .replace(/<sup[\s\S]*?<\/sup>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\[[^\]]*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function requestUrl(url, headers = {}, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === "https:" ? https : http;
    const req = client.request(
      parsedUrl,
      {
        method: "GET",
        headers,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const statusText = res.statusMessage ?? "";
        const responseHeaders = res.headers ?? {};

        if (
          status >= 300 &&
          status < 400 &&
          responseHeaders.location &&
          redirectsLeft > 0
        ) {
          const nextUrl = new URL(responseHeaders.location, parsedUrl).toString();
          res.resume();
          requestUrl(nextUrl, headers, redirectsLeft - 1).then(resolve, reject);
          return;
        }

        const chunks = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => {
          resolve({
            status,
            statusText,
            headers: responseHeaders,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.setTimeout(FETCH_TIMEOUT_MS, () => {
      req.destroy(new Error(`Timeout after ${FETCH_TIMEOUT_MS}ms`));
    });
    req.on("error", reject);
    req.end();
  });
}

async function fetchJson(url, retries = 3) {
  let lastError = null;
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await requestUrl(url, {
        "user-agent": USER_AGENT,
        "accept-language": "en-US,en;q=0.9",
        accept: "application/json,text/plain,*/*",
      });
      if (response.status === 429) {
        await sleep(1000 + i * 500);
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return JSON.parse(response.body);
    } catch (error) {
      lastError = error;
      if (i < retries - 1) {
        await sleep(500 + i * 300);
      }
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function fetchText(url, retries = 3) {
  let lastError = null;
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await requestUrl(url, {
        "user-agent": USER_AGENT,
        "accept-language": "en-US,en;q=0.9",
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      });
      if (response.status === 429) {
        await sleep(1000 + i * 500);
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return response.body;
    } catch (error) {
      lastError = error;
      if (i < retries - 1) {
        await sleep(500 + i * 300);
      }
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function searchWikidata(query) {
  const key = query.trim();
  if (searchCache.has(key)) return searchCache.get(key);
  const data = await fetchJson(`${WIKIDATA_SEARCH_URL}${encodeURIComponent(query)}`);
  const results = Array.isArray(data?.search) ? data.search : [];
  searchCache.set(key, results);
  return results;
}

async function getWikidataEntity(qid) {
  if (!qid) return null;
  if (entityCache.has(qid)) return entityCache.get(qid);
  const data = await fetchJson(`${WIKIDATA_ENTITY_URL_PREFIX}${qid}.json`);
  const entity = data?.entities?.[qid] ?? null;
  entityCache.set(qid, entity);
  return entity;
}

function scoreSchoolCandidate(candidate, school) {
  const targetName = normalizeText(school.name);
  const label = normalizeText(candidate?.label ?? candidate?.display?.label?.value ?? "");
  if (!targetName || !label) return 0;
  let score = 0;
  if (label === targetName) score += 130;
  if (label.includes(targetName) || targetName.includes(label)) score += 45;
  const aliases = Array.isArray(school.searchAliases) ? school.searchAliases.slice(0, 12) : [];
  for (const alias of aliases) {
    if (normalizeText(alias) === label) score += 30;
  }
  const description = String(candidate?.description ?? candidate?.display?.description?.value ?? "").toLowerCase();
  if (description.includes("university") || description.includes("college")) score += 30;
  if (description.includes(String(school.country ?? "").toLowerCase())) score += 18;
  if (description.includes(String(school.city ?? "").toLowerCase())) score += 10;
  return score;
}

async function resolveSchoolQid(school) {
  if (schoolQidCache.has(school.id)) return schoolQidCache.get(school.id);
  const aliasCandidates = Array.isArray(school.searchAliases)
    ? school.searchAliases.filter((alias) => String(alias).trim().length >= 6).slice(0, 10)
    : [];
  const queries = dedupeText([school.name, ...aliasCandidates, `${school.name} ${school.city}`]);
  let best = null;
  for (const query of queries) {
    let candidates = [];
    try {
      candidates = await searchWikidata(query);
    } catch {
      candidates = [];
    }
    const scored = candidates
      .map((candidate) => ({ candidate, score: scoreSchoolCandidate(candidate, school) }))
      .sort((a, b) => b.score - a.score);
    const current = scored[0];
    if (!current?.candidate?.id) continue;
    if (!best || current.score > best.score) best = current;
    if (current.score >= 80) break;
  }
  const qid = best?.score >= 45 ? best.candidate.id : null;
  if (qid) schoolQidCache.set(school.id, qid);
  return qid;
}

function scoreCityCandidate(candidate, school) {
  const target = normalizeText(school.city);
  const label = normalizeText(candidate?.label ?? candidate?.display?.label?.value ?? "");
  let score = 0;
  if (label === target) score += 120;
  if (label.includes(target) || target.includes(label)) score += 35;
  const description = String(candidate?.description ?? candidate?.display?.description?.value ?? "").toLowerCase();
  if (description.includes("city") || description.includes("capital") || description.includes("town")) score += 25;
  if (description.includes(String(school.country ?? "").toLowerCase())) score += 15;
  return score;
}

async function resolveCityQid(school) {
  const cityKey = `${normalizeText(school.city)}|${normalizeText(school.country)}`;
  if (cityCache.has(cityKey)) return cityCache.get(cityKey)?.qid ?? null;
  const queries = dedupeText([`${school.city} ${school.country}`, school.city]);
  let best = null;
  for (const query of queries) {
    let candidates = [];
    try {
      candidates = await searchWikidata(query);
    } catch {
      candidates = [];
    }
    const scored = candidates
      .map((candidate) => ({ candidate, score: scoreCityCandidate(candidate, school) }))
      .sort((a, b) => b.score - a.score);
    const current = scored[0];
    if (!current?.candidate?.id) continue;
    if (!best || current.score > best.score) best = current;
    if (current.score >= 75) break;
  }
  return best?.score >= 34 ? best.candidate.id : null;
}

async function fetchWikipediaInfoboxRows(title) {
  const normalizedTitle = String(title ?? "").trim();
  if (!normalizedTitle) return null;
  if (wikipediaCache.has(normalizedTitle)) return wikipediaCache.get(normalizedTitle);
  try {
    const html = await fetchText(
      `https://en.wikipedia.org/wiki/${encodeURIComponent(normalizedTitle.replace(/\s+/g, "_"))}`,
    );
    const rowRegex =
      /<tr[^>]*>\s*<th[^>]*class="infobox-label"[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*class="infobox-data"[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
    const rows = new Map();
    let match = rowRegex.exec(html);
    while (match) {
      const label = stripHtml(match[1]).toLowerCase();
      const value = stripHtml(match[2]);
      if (label && value && !rows.has(label)) rows.set(label, value);
      match = rowRegex.exec(html);
    }
    wikipediaCache.set(normalizedTitle, rows);
    return rows;
  } catch {
    wikipediaCache.set(normalizedTitle, null);
    return null;
  }
}

function readWikipediaRow(rows, candidates) {
  if (!rows) return null;
  for (const candidate of candidates) {
    for (const [label, value] of rows.entries()) {
      if (label === candidate || label.includes(candidate)) return value;
    }
  }
  return null;
}

function extractWikipediaProfile(rows) {
  if (!rows) return null;
  const studentsText = readWikipediaRow(rows, ["students"]);
  const undergradText = readWikipediaRow(rows, ["undergraduates", "undergrad"]);
  const postgradText = readWikipediaRow(rows, ["postgraduates", "postgrad"]);
  const academicStaffText = readWikipediaRow(rows, ["academic staff", "faculty", "teaching staff"]);
  const explicitRatioText = readWikipediaRow(rows, [
    "students per staff",
    "student staff ratio",
    "student-to-staff ratio",
  ]);
  return {
    students: parseLeadingNumber(studentsText),
    undergrad: parseLeadingNumber(undergradText),
    postgrad: parseLeadingNumber(postgradText),
    academicStaff: parseLeadingNumber(academicStaffText),
    explicitRatio: parseRatioFromText(explicitRatioText),
  };
}

function buildNobelCountQuery(qids) {
  const values = qids.map((qid) => `wd:${qid}`).join(" ");
  return `
SELECT ?inst (COUNT(DISTINCT ?person) AS ?count) WHERE {
  VALUES ?inst { ${values} }
  ?person wdt:P166 wd:Q37922 .
  { ?person wdt:P69 ?inst } UNION { ?person wdt:P108 ?inst }
}
GROUP BY ?inst
`.trim();
}

async function fetchNobelCountsByInstitutionQid(qids) {
  const map = new Map();
  const unique = [...new Set(qids)].filter((qid) => /^Q\d+$/.test(qid));
  const chunkSize = 35;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const query = buildNobelCountQuery(chunk);
    const url = `${WIKIDATA_SPARQL_ENDPOINT}?format=json&query=` + encodeURIComponent(query);
    try {
      const data = await fetchJson(url);
      const rows = data?.results?.bindings ?? [];
      for (const row of rows) {
        const uri = String(row?.inst?.value ?? "");
        const qid = uri.split("/").pop();
        const count = parseNumber(row?.count?.value);
        if (qid && Number.isFinite(count)) map.set(qid, Math.round(count));
      }
    } catch {
      // Continue on chunk failure.
    }
    console.log(`Nobel chunk ${Math.floor(i / chunkSize) + 1}/${Math.ceil(unique.length / chunkSize)}`);
    await sleep(180);
  }
  return map;
}

async function fetchCityCompanyFacts(cityQid) {
  const query = `
SELECT ?company ?companyLabel ?industryLabel ?marketCapAmount ?revenueAmount
WHERE {
  VALUES ?city { wd:${cityQid} }
  ?company wdt:P159 ?city .
  ?company wdt:P31/wdt:P279* wd:Q4830453 .
  OPTIONAL { ?company wdt:P452 ?industry . }
  OPTIONAL { ?company p:P2226 ?marketCapStmt . ?marketCapStmt ps:P2226 ?marketCapAmount . }
  OPTIONAL { ?company p:P2139 ?revenueStmt . ?revenueStmt ps:P2139 ?revenueAmount . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
ORDER BY DESC(?marketCapAmount) DESC(?revenueAmount)
LIMIT 18
`.trim();
  const url = `${WIKIDATA_SPARQL_ENDPOINT}?format=json&query=` + encodeURIComponent(query);
  const data = await fetchJson(url);
  const rows = data?.results?.bindings ?? [];
  const companiesByName = new Map();
  const sectorCounts = new Map();
  for (const row of rows) {
    const company = String(row?.companyLabel?.value ?? "").trim();
    if (!company) continue;
    const sector = normalizeIndustryLabel(row?.industryLabel?.value);
    if (sector) sectorCounts.set(sector, (sectorCounts.get(sector) ?? 0) + 1);
    const existing = companiesByName.get(company) ?? { name: company, marketCap: null, revenue: null };
    const marketCap = parseNumber(row?.marketCapAmount?.value);
    const revenue = parseNumber(row?.revenueAmount?.value);
    if (Number.isFinite(marketCap) && marketCap > (existing.marketCap ?? 0)) existing.marketCap = marketCap;
    if (Number.isFinite(revenue) && revenue > (existing.revenue ?? 0)) existing.revenue = revenue;
    companiesByName.set(company, existing);
  }
  return {
    qid: cityQid,
    cityIndustries: [...sectorCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
      .slice(0, 4)
      .map(([sector]) => sector),
    localCompanies: dedupeText(
      [...companiesByName.values()]
        .sort((a, b) => (b.marketCap ?? b.revenue ?? 0) - (a.marketCap ?? a.revenue ?? 0))
        .map((item) => item.name),
    ).slice(0, 3),
  };
}

async function loadCaches() {
  try {
    const raw = await fs.readFile(SCHOOL_QID_CACHE_PATH, "utf8");
    const payload = JSON.parse(raw);
    for (const [schoolId, qid] of Object.entries(payload?.qids ?? {})) {
      if (typeof qid === "string" && /^Q\d+$/.test(qid)) schoolQidCache.set(schoolId, qid);
    }
  } catch {}

  try {
    const raw = await fs.readFile(CITY_CACHE_PATH, "utf8");
    const payload = JSON.parse(raw);
    for (const [cityKey, item] of Object.entries(payload?.cities ?? {})) {
      cityCache.set(cityKey, item);
    }
  } catch {}
}

async function saveCaches() {
  const qids = {};
  for (const [schoolId, qid] of schoolQidCache.entries()) qids[schoolId] = qid;
  const cities = {};
  for (const [cityKey, value] of cityCache.entries()) cities[cityKey] = value;
  await fs.mkdir(path.dirname(SCHOOL_QID_CACHE_PATH), { recursive: true });
  await Promise.all([
    fs.writeFile(
      SCHOOL_QID_CACHE_PATH,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), qids }, null, 2)}\n`,
      "utf8",
    ),
    fs.writeFile(
      CITY_CACHE_PATH,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), cities }, null, 2)}\n`,
      "utf8",
    ),
  ]);
}

async function saveProgress(coreSchools, metadata, summary) {
  if (DRY_RUN) return;
  await Promise.all([
    fs.writeFile(CORE_PATH, `${JSON.stringify(coreSchools, null, 2)}\n`, "utf8"),
    fs.writeFile(METADATA_PATH, `${JSON.stringify(metadata, null, 2)}\n`, "utf8"),
    fs.writeFile(REFRESH_SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, "utf8"),
    saveCaches(),
  ]);
}

async function main() {
  const [coreRaw, metadataRaw] = await Promise.all([
    fs.readFile(CORE_PATH, "utf8"),
    fs.readFile(METADATA_PATH, "utf8"),
    loadCaches(),
  ]);

  const coreSchools = JSON.parse(coreRaw);
  const metadata = JSON.parse(metadataRaw);
  const workingSchools =
    Number.isFinite(REFRESH_LIMIT) && REFRESH_LIMIT > 0 ? coreSchools.slice(0, REFRESH_LIMIT) : coreSchools;

  const summary = {
    generatedAt: new Date().toISOString(),
    dryRun: DRY_RUN,
    totalSchools: coreSchools.length,
    processedSchools: workingSchools.length,
    schoolQidsResolved: 0,
    cityPopulationUpdated: 0,
    cityZhUpdated: 0,
    schoolPopulationUpdated: 0,
    studentFacultyRatioUpdated: 0,
    nobelUpdated: 0,
    cityIndustriesUpdated: 0,
    localCompaniesUpdated: 0,
  };

  console.log(`Global objective refresh target: ${workingSchools.length}/${coreSchools.length}`);

  for (let i = 0; i < workingSchools.length; i += 1) {
    const school = workingSchools[i];
    const qid = await resolveSchoolQid(school);
    if (qid) summary.schoolQidsResolved += 1;
    if ((i + 1) % 20 === 0 || i === workingSchools.length - 1) {
      console.log(`School QID progress: ${i + 1}/${workingSchools.length}`);
      await saveProgress(coreSchools, metadata, summary);
    }
    await sleep(40);
  }

  const workingQids = dedupeText(
    workingSchools
      .map((school) => schoolQidCache.get(school.id))
      .filter((qid) => typeof qid === "string" && /^Q\d+$/.test(qid)),
  );
  const nobelCountByQid = await fetchNobelCountsByInstitutionQid(workingQids);

  for (let i = 0; i < workingSchools.length; i += 1) {
    const school = workingSchools[i];
    const schoolQid = schoolQidCache.get(school.id) ?? null;
    const schoolEntity = schoolQid ? await getWikidataEntity(schoolQid).catch(() => null) : null;

    if (schoolQid && nobelCountByQid.has(schoolQid)) {
      school.nobelLaureates = nobelCountByQid.get(schoolQid);
      summary.nobelUpdated += 1;
    }

    if (schoolEntity) {
      const schoolPop = latestQuantityFromClaims(schoolEntity?.claims?.P2196 ?? null);
      if (schoolPop?.value && schoolPop.value > 0) {
        school.schoolPopulation = Math.round(schoolPop.value);
        summary.schoolPopulationUpdated += 1;
      }
    }

    const cityKey = `${normalizeText(school.city)}|${normalizeText(school.country)}`;
    let cityFacts = cityCache.get(cityKey) ?? null;
    if (!cityFacts) {
      const cityQidFromSchool = extractSchoolCityQids(schoolEntity)[0] ?? null;
      const cityQid = cityQidFromSchool ?? (await resolveCityQid(school));
      cityFacts = {
        qid: cityQid,
        cityZh: null,
        cityPopulation: null,
        cityIndustries: [],
        localCompanies: [],
      };
      if (cityQid) {
        const cityEntity = await getWikidataEntity(cityQid).catch(() => null);
        if (cityEntity) {
          const population = latestQuantityFromClaims(cityEntity?.claims?.P1082 ?? null);
          cityFacts.cityPopulation = population ? Math.round(population.value) : null;
          cityFacts.cityZh = extractChineseLabel(cityEntity);
        }
        try {
          const companyFacts = await fetchCityCompanyFacts(cityQid);
          cityFacts.cityIndustries = companyFacts.cityIndustries;
          cityFacts.localCompanies = companyFacts.localCompanies;
        } catch {
          // Leave empty if company query fails.
        }
      }
      cityCache.set(cityKey, cityFacts);
    }

    if (cityFacts?.cityZh) {
      school.cityZh = cityFacts.cityZh;
      summary.cityZhUpdated += 1;
    }
    if (Number.isFinite(cityFacts?.cityPopulation) && cityFacts.cityPopulation > 0) {
      school.cityPopulation = cityFacts.cityPopulation;
      summary.cityPopulationUpdated += 1;
    }
    if (Array.isArray(cityFacts?.cityIndustries) && cityFacts.cityIndustries.length > 0) {
      school.cityIndustries = cityFacts.cityIndustries;
      summary.cityIndustriesUpdated += 1;
    }
    if (Array.isArray(cityFacts?.localCompanies) && cityFacts.localCompanies.length > 0) {
      school.localCompanies = cityFacts.localCompanies;
      summary.localCompaniesUpdated += 1;
    }

    const wikiTitle = schoolEntity?.sitelinks?.enwiki?.title ?? school.name;
    const wikiRows = await fetchWikipediaInfoboxRows(wikiTitle);
    const wikiProfile = extractWikipediaProfile(wikiRows);
    if (wikiProfile) {
      if (Number.isFinite(wikiProfile.students) && wikiProfile.students > 0) {
        school.schoolPopulation = Math.round(wikiProfile.students);
        summary.schoolPopulationUpdated += 1;
      } else if (
        Number.isFinite(wikiProfile.undergrad) &&
        Number.isFinite(wikiProfile.postgrad) &&
        wikiProfile.undergrad > 0 &&
        wikiProfile.postgrad > 0
      ) {
        school.schoolPopulation = Math.round(wikiProfile.undergrad + wikiProfile.postgrad);
        summary.schoolPopulationUpdated += 1;
      }
      if (Number.isFinite(wikiProfile.explicitRatio) && wikiProfile.explicitRatio > 0) {
        school.studentFacultyRatio = wikiProfile.explicitRatio;
        summary.studentFacultyRatioUpdated += 1;
      } else if (
        Number.isFinite(wikiProfile.students) &&
        Number.isFinite(wikiProfile.academicStaff) &&
        wikiProfile.students > 0 &&
        wikiProfile.academicStaff > 0
      ) {
        const derivedRatio = Math.round(wikiProfile.students / wikiProfile.academicStaff);
        if (derivedRatio >= 4 && derivedRatio <= 40) {
          school.studentFacultyRatio = derivedRatio;
          summary.studentFacultyRatioUpdated += 1;
        }
      }
    }

    school.dataQuality = {
      ...(school.dataQuality ?? {}),
      generatedAt: new Date().toISOString(),
      profiles: dedupeText([
        ...(String(school.dataQuality?.profiles ?? "").split("+").filter(Boolean) ?? []),
        "objective-refresh",
      ]).join("+"),
    };

    if ((i + 1) % 10 === 0 || i === workingSchools.length - 1) {
      console.log(`Field refresh progress: ${i + 1}/${workingSchools.length}`);
      summary.generatedAt = new Date().toISOString();
      await saveProgress(coreSchools, metadata, summary);
    }
    await sleep(30);
  }

  metadata.generatedAt = new Date().toISOString();
  metadata.sources = dedupeText([
    ...(metadata.sources ?? []),
    "Wikidata entities and query service",
    "English Wikipedia infobox pages",
  ]);
  metadata.notes = dedupeText([
    ...(metadata.notes ?? []),
    "Objective-field refresh applied: city facts, school population, staff ratio, and Nobel counts prefer live sources when available.",
  ]);

  summary.generatedAt = new Date().toISOString();
  await saveProgress(coreSchools, metadata, summary);
  console.log("Global objective refresh complete.");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
