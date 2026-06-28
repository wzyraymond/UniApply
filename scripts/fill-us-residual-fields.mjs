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
const US_CITY_FACTS_CACHE_PATH = path.join(
  ROOT,
  "data",
  "ranking_sources",
  "us-city-company-facts.json",
);

const USER_AGENT = "WorldUniversityAssistant/2026.04 (US residual field refresh)";
const FETCH_TIMEOUT_MS = 12000;
const DRY_RUN = process.env.DRY_RUN === "1";
const REFRESH_LIMIT = Number.parseInt(process.env.REFRESH_LIMIT ?? "", 10);

const WIKIDATA_SEARCH_URL =
  "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=";
const WIKIDATA_SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";

const schoolQidCache = new Map();
const cityFactsCache = new Map();
const wikidataSearchCache = new Map();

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
  const out = [];
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function parseNumber(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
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
        await sleep(400 + i * 300);
      }
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function searchWikidata(query) {
  const key = query.trim();
  if (wikidataSearchCache.has(key)) return wikidataSearchCache.get(key);
  const data = await fetchJson(`${WIKIDATA_SEARCH_URL}${encodeURIComponent(query)}`);
  const results = Array.isArray(data?.search) ? data.search : [];
  wikidataSearchCache.set(key, results);
  return results;
}

function scoreSchoolCandidate(candidate, school) {
  const targetName = normalizeText(school.name);
  const label = normalizeText(candidate?.label ?? "");
  if (!targetName || !label) return 0;

  let score = 0;
  if (label === targetName) score += 130;
  if (label.includes(targetName) || targetName.includes(label)) score += 45;

  const aliases = Array.isArray(school.searchAliases) ? school.searchAliases.slice(0, 10) : [];
  for (const alias of aliases) {
    if (normalizeText(alias) === label) score += 30;
  }

  const description = String(candidate?.description ?? "").toLowerCase();
  if (description.includes("university") || description.includes("college")) score += 30;
  if (description.includes("usa") || description.includes("united states")) score += 18;
  if (description.includes(String(school.city ?? "").toLowerCase())) score += 10;

  return score;
}

async function resolveSchoolQid(school) {
  if (schoolQidCache.has(school.id)) return schoolQidCache.get(school.id);

  const aliasCandidates = Array.isArray(school.searchAliases)
    ? school.searchAliases.filter((alias) => String(alias).trim().length >= 6).slice(0, 8)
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
      .map((candidate) => ({
        candidate,
        score: scoreSchoolCandidate(candidate, school),
      }))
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

function scoreCityCandidate(candidate, city, country) {
  const target = normalizeText(city);
  const label = normalizeText(candidate?.label ?? "");
  let score = 0;
  if (label === target) score += 120;
  if (label.includes(target) || target.includes(label)) score += 35;
  const description = String(candidate?.description ?? "").toLowerCase();
  if (description.includes("city") || description.includes("town")) score += 20;
  if (description.includes(String(country ?? "").toLowerCase())) score += 10;
  return score;
}

async function resolveCityQid(school) {
  const cityKey = `${normalizeText(school.city)}|${normalizeText(school.country)}`;
  if (cityFactsCache.has(cityKey)) return cityFactsCache.get(cityKey)?.qid ?? null;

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
      .map((candidate) => ({
        candidate,
        score: scoreCityCandidate(candidate, school.city, school.country),
      }))
      .sort((a, b) => b.score - a.score);
    const current = scored[0];
    if (!current?.candidate?.id) continue;
    if (!best || current.score > best.score) best = current;
    if (current.score >= 75) break;
  }
  return best?.score >= 34 ? best.candidate.id : null;
}

function inferIndustryFromCompanyName(companyName) {
  const text = normalizeText(companyName);
  if (!text) return null;
  if (
    /(google|microsoft|amazon|salesforce|oracle|adobe|akamai|hubspot|servicenow|workday|palantir|rigetti|computing|software|data|cloud)/.test(
      text,
    )
  ) {
    return "software";
  }
  if (/(biogen|moderna|genentech|gilead|pfizer|vertex|health|medical|bio)/.test(text)) {
    return "biotech";
  }
  if (/(nvidia|intel|amd|qualcomm|broadcom|semiconductor|microelectronics)/.test(text)) {
    return "electronics";
  }
  if (/(capital|ventures|partners|bank|financial|insurance)/.test(text)) {
    return "finance";
  }
  if (/(tesla|ford|general motors|rivian|automotive)/.test(text)) {
    return "automotive";
  }
  if (/(radio|media|press|theatre|entertainment|publishing)/.test(text)) {
    return "media";
  }
  if (/(logistics|express|shipping|transport)/.test(text)) {
    return "logistics";
  }
  return null;
}

function deriveIndustriesFromCompanyNames(companies) {
  return dedupeText(
    (companies ?? [])
      .map((company) => inferIndustryFromCompanyName(company))
      .filter(Boolean),
  ).slice(0, 4);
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
  if (text.includes("energy") || text.includes("oil") || text.includes("gas")) {
    return "energy";
  }
  if (text.includes("automotive")) return "automotive";
  if (text.includes("logistics") || text.includes("transport")) return "logistics";
  if (text.includes("consulting")) return "consulting";
  if (text.includes("media") || text.includes("publishing")) return "media";
  if (text.includes("retail") || text.includes("consumer")) return "retail";
  return null;
}

async function fetchCityCompanyFacts(cityQid) {
  for (const cached of cityFactsCache.values()) {
    if (cached?.qid === cityQid && Array.isArray(cached.localCompanies)) {
      return cached;
    }
  }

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
    if (sector) {
      sectorCounts.set(sector, (sectorCounts.get(sector) ?? 0) + 1);
    }

    const existing = companiesByName.get(company) ?? {
      name: company,
      marketCap: null,
      revenue: null,
    };
    const marketCap = parseNumber(row?.marketCapAmount?.value);
    const revenue = parseNumber(row?.revenueAmount?.value);
    if (Number.isFinite(marketCap) && marketCap > (existing.marketCap ?? 0)) {
      existing.marketCap = marketCap;
    }
    if (Number.isFinite(revenue) && revenue > (existing.revenue ?? 0)) {
      existing.revenue = revenue;
    }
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
        if (qid && Number.isFinite(count)) {
          map.set(qid, Math.round(count));
        }
      }
    } catch {
      // Keep going even if one chunk fails.
    }
    console.log(`Nobel chunk ${Math.floor(i / chunkSize) + 1}/${Math.ceil(unique.length / chunkSize)}`);
    await sleep(180);
  }
  return map;
}

async function loadJsonIfExists(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

async function saveCaches() {
  const qids = {};
  for (const [schoolId, qid] of schoolQidCache.entries()) {
    qids[schoolId] = qid;
  }

  const cities = {};
  for (const [cityKey, facts] of cityFactsCache.entries()) {
    cities[cityKey] = facts;
  }

  await fs.mkdir(path.dirname(SCHOOL_QID_CACHE_PATH), { recursive: true });
  await Promise.all([
    fs.writeFile(
      SCHOOL_QID_CACHE_PATH,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), qids }, null, 2)}\n`,
      "utf8",
    ),
    fs.writeFile(
      US_CITY_FACTS_CACHE_PATH,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), cities }, null, 2)}\n`,
      "utf8",
    ),
  ]);
}

async function saveCore(coreSchools) {
  await fs.writeFile(CORE_PATH, `${JSON.stringify(coreSchools, null, 2)}\n`, "utf8");
}

async function main() {
  const [coreRaw, metadataRaw, schoolQidPayload, cityFactsPayload] = await Promise.all([
    fs.readFile(CORE_PATH, "utf8"),
    fs.readFile(METADATA_PATH, "utf8"),
    loadJsonIfExists(SCHOOL_QID_CACHE_PATH),
    loadJsonIfExists(US_CITY_FACTS_CACHE_PATH),
  ]);

  const coreSchools = JSON.parse(coreRaw);
  const metadata = JSON.parse(metadataRaw);
  const usSchools = coreSchools.filter((school) => school.countryCode === "USA");
  const workingSchools =
    Number.isFinite(REFRESH_LIMIT) && REFRESH_LIMIT > 0 ? usSchools.slice(0, REFRESH_LIMIT) : usSchools;

  for (const [schoolId, qid] of Object.entries(schoolQidPayload?.qids ?? {})) {
    if (typeof qid === "string" && /^Q\d+$/.test(qid)) {
      schoolQidCache.set(schoolId, qid);
    }
  }
  for (const [cityKey, facts] of Object.entries(cityFactsPayload?.cities ?? {})) {
    cityFactsCache.set(cityKey, facts);
  }

  console.log(`US residual refresh target: ${workingSchools.length}/${usSchools.length}`);

  const schoolIdToQid = new Map();
  for (let i = 0; i < workingSchools.length; i += 1) {
    const school = workingSchools[i];
    const qid = await resolveSchoolQid(school);
    if (qid) schoolIdToQid.set(school.id, qid);
    if ((i + 1) % 10 === 0 || i === workingSchools.length - 1) {
      console.log(`School QID progress: ${i + 1}/${workingSchools.length}`);
      if (!DRY_RUN) await saveCaches();
    }
    await sleep(50);
  }

  console.log(`School QIDs resolved: ${schoolIdToQid.size}/${workingSchools.length}`);
  const nobelCountByQid = await fetchNobelCountsByInstitutionQid([...schoolIdToQid.values()]);

  let updated = 0;
  for (let i = 0; i < workingSchools.length; i += 1) {
    const school = workingSchools[i];
    const schoolQid = schoolIdToQid.get(school.id) ?? null;
    school.nobelLaureates =
      schoolQid && nobelCountByQid.has(schoolQid) ? nobelCountByQid.get(schoolQid) : -1;

    const cityKey = `${normalizeText(school.city)}|${normalizeText(school.country)}`;
    let cityFacts = cityFactsCache.get(cityKey) ?? null;
    const inferredIndustries = deriveIndustriesFromCompanyNames(school.localCompanies);
    if (!cityFacts && inferredIndustries.length > 0) {
      cityFacts = {
        qid: null,
        cityIndustries: inferredIndustries,
        localCompanies: school.localCompanies ?? [],
      };
      cityFactsCache.set(cityKey, cityFacts);
    }
    if (!cityFacts) {
      try {
        const cityQid = await resolveCityQid(school);
        cityFacts = cityQid
          ? await fetchCityCompanyFacts(cityQid)
          : { qid: null, cityIndustries: [], localCompanies: school.localCompanies ?? [] };
      } catch {
        cityFacts = { qid: null, cityIndustries: [], localCompanies: school.localCompanies ?? [] };
      }
      cityFactsCache.set(cityKey, cityFacts);
    }

    school.cityIndustries =
      cityFacts.cityIndustries?.length > 0
        ? cityFacts.cityIndustries
        : deriveIndustriesFromCompanyNames(cityFacts.localCompanies ?? school.localCompanies ?? []);
    if (!Array.isArray(school.localCompanies) || school.localCompanies.length === 0) {
      school.localCompanies = cityFacts.localCompanies ?? [];
    }

    updated += 1;
    console.log(
      `[${updated}/${workingSchools.length}] ${school.name} | Nobel=${school.nobelLaureates} | Industries=${school.cityIndustries.join(", ") || "none"}`,
    );

    if (!DRY_RUN && (updated % 5 === 0 || updated === workingSchools.length)) {
      await Promise.all([saveCore(coreSchools), saveCaches()]);
    }
    await sleep(40);
  }

  metadata.generatedAt = new Date().toISOString();
  if (!Array.isArray(metadata.notes)) metadata.notes = [];
  const note = "US residual fields refreshed: city industries/local companies and Nobel laureate counts.";
  if (!metadata.notes.includes(note)) metadata.notes.push(note);

  if (!DRY_RUN) {
    await Promise.all([
      saveCore(coreSchools),
      saveCaches(),
      fs.writeFile(METADATA_PATH, `${JSON.stringify(metadata, null, 2)}\n`, "utf8"),
    ]);
  }

  console.log("US residual refresh complete.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
