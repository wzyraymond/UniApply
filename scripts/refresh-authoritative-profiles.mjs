import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, "..");
const MODULAR_ROOT = path.join(ROOT, "src", "data", "modular");
const CORE_PATH = path.join(MODULAR_ROOT, "schools", "core.json");
const METADATA_PATH = path.join(MODULAR_ROOT, "metadata.json");
const USNEWS_PATH = path.join(MODULAR_ROOT, "rankings", "usnews.json");
const QS_PATH = path.join(MODULAR_ROOT, "rankings", "qs.json");
const ACADEMIC_PATH = path.join(MODULAR_ROOT, "metrics", "academic.json");
const WEATHER_PATH = path.join(MODULAR_ROOT, "metrics", "weather.json");
const PROFILE_REFRESH_SUMMARY_PATH = path.join(
  ROOT,
  "data",
  "ranking_sources",
  "profile-refresh-summary.json",
);
const SCHOOL_QID_CACHE_PATH = path.join(ROOT, "data", "ranking_sources", "school-qids.json");
const XUANXIAO_INDEX_CACHE_PATH = path.join(
  ROOT,
  "data",
  "ranking_sources",
  "xuanxiao-index.json",
);

const USER_AGENT =
  "WorldUniversityAssistant/2026.04 (authoritative profile refresh; contact: local-app)";
const REFRESH_LIMIT = Number.parseInt(process.env.REFRESH_LIMIT ?? "", 10);
const DRY_RUN = process.env.DRY_RUN === "1";
const ENABLE_SCHOOL_WIKIDATA = false;
const ONLY_COUNTRY = String(process.env.ONLY_COUNTRY ?? "").trim().toUpperCase();
const FETCH_TIMEOUT_MS = 12000;

const WEATHER_START_DATE = "2025-01-01";
const WEATHER_END_DATE = "2025-12-31";

const USNEWS_API_BASE =
  "https://www.usnews.com/best-colleges/api/search?_sort=rank&_sortDirection=asc&_mode=table&schoolType=national-universities";
const WIKIDATA_SEARCH_URL =
  "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=";
const WIKIDATA_ENTITY_URL_PREFIX = "https://www.wikidata.org/wiki/Special:EntityData/";
const WORLD_BANK_URL_PREFIX = "https://api.worldbank.org/v2/country/";
const WIKIDATA_SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";
const XUANXIAO_SITEMAP_URL = "https://xuanxiao.org/sitemap.xml";

const ISO3_TO_ISO2 = {
  USA: "US",
  GBR: "GB",
  CHN: "CN",
  CAN: "CA",
  AUS: "AU",
  SGP: "SG",
  CHE: "CH",
  DEU: "DE",
  FRA: "FR",
  NLD: "NL",
  SWE: "SE",
  JPN: "JP",
  KOR: "KR",
  HKG: "HK",
  TWN: "TW",
  ITA: "IT",
  ESP: "ES",
  BEL: "BE",
  DNK: "DK",
  AUT: "AT",
  NOR: "NO",
  FIN: "FI",
  IRL: "IE",
  NZL: "NZ",
  IND: "IN",
  MYS: "MY",
  ISR: "IL",
  TUR: "TR",
  ARE: "AE",
  QAT: "QA",
  SAU: "SA",
  BRA: "BR",
  MEX: "MX",
  ARG: "AR",
  CHL: "CL",
  POL: "PL",
  CZE: "CZ",
  HUN: "HU",
  PRT: "PT",
  RUS: "RU",
  UKR: "UA",
  ROU: "RO",
  GRC: "GR",
  ZAF: "ZA",
  EGY: "EG",
  IDN: "ID",
  THA: "TH",
  VNM: "VN",
  PHL: "PH",
  PAK: "PK",
  KAZ: "KZ",
};

const COUNTRY_ZH_MAP = {
  USA: "美国",
  GBR: "英国",
  CHN: "中国大陆",
  CAN: "加拿大",
  AUS: "澳大利亚",
  SGP: "新加坡",
  CHE: "瑞士",
  DEU: "德国",
  FRA: "法国",
  NLD: "荷兰",
  SWE: "瑞典",
  JPN: "日本",
  KOR: "韩国",
  HKG: "中国香港",
  TWN: "中国台湾",
  ITA: "意大利",
  ESP: "西班牙",
  BEL: "比利时",
  DNK: "丹麦",
  AUT: "奥地利",
  NOR: "挪威",
  FIN: "芬兰",
  IRL: "爱尔兰",
  NZL: "新西兰",
  IND: "印度",
  MYS: "马来西亚",
  ISR: "以色列",
  TUR: "土耳其",
  ARE: "阿联酋",
  QAT: "卡塔尔",
  SAU: "沙特阿拉伯",
  BRA: "巴西",
  MEX: "墨西哥",
  ARG: "阿根廷",
  CHL: "智利",
  POL: "波兰",
  CZE: "捷克",
  HUN: "匈牙利",
  PRT: "葡萄牙",
  RUS: "俄罗斯",
  UKR: "乌克兰",
  ROU: "罗马尼亚",
  GRC: "希腊",
  ZAF: "南非",
  EGY: "埃及",
  IDN: "印度尼西亚",
  THA: "泰国",
  VNM: "越南",
  PHL: "菲律宾",
  PAK: "巴基斯坦",
  KAZ: "哈萨克斯坦",
};

const CURRENCY_QID_TO_CODE = {
  Q4917: "USD",
  Q4916: "EUR",
  Q25224: "GBP",
  Q2834: "HKD",
  Q8146: "JPY",
  Q213: "CZK",
  Q270: "AED",
  Q81893: "AUD",
  Q11926: "CNY",
  Q12433: "CAD",
  Q122922: "INR",
  Q4127: "KRW",
  Q188608: "SGD",
  Q200337: "TWD",
};

const FX_TO_USD = {
  USD: 1,
  EUR: 1.09,
  GBP: 1.28,
  HKD: 0.128,
  JPY: 0.0067,
  AUD: 0.67,
  CNY: 0.14,
  CAD: 0.74,
  INR: 0.012,
  KRW: 0.00074,
  SGD: 0.74,
  TWD: 0.031,
  AED: 0.27,
  CZK: 0.043,
};

const HTML_ENTITY_MAP = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
};

const XUANXIAO_STOPWORDS = new Set([
  "of",
  "the",
  "and",
  "for",
  "at",
  "in",
  "de",
  "la",
  "di",
  "university",
  "college",
  "school",
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sum(values) {
  return values.reduce((acc, value) => acc + value, 0);
}

function average(values) {
  return values.length === 0 ? 0 : sum(values) / values.length;
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = clamp(Math.round((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[index];
}

function normalizePercentages(values) {
  const total = sum(values);
  if (total <= 0) {
    return { spring: 25, summer: 25, autumn: 25, winter: 25 };
  }
  const scaled = values.map((value) => Math.max(1, Math.round((value / total) * 100)));
  let diff = 100 - sum(scaled);
  while (diff !== 0) {
    const pivot = scaled.indexOf(diff > 0 ? Math.max(...scaled) : Math.min(...scaled));
    if (pivot < 0) break;
    scaled[pivot] += diff > 0 ? 1 : -1;
    diff = 100 - sum(scaled);
  }
  return {
    spring: scaled[0],
    summer: scaled[1],
    autumn: scaled[2],
    winter: scaled[3],
  };
}

function seasonIndexFromTemperature(meanTemp) {
  if (meanTemp <= 7) return 3;
  if (meanTemp <= 16) return 0;
  if (meanTemp <= 24) return 2;
  return 1;
}

function climateBucketFromAnnualTemp(annualTemp) {
  if (annualTemp < 8) return "cold";
  if (annualTemp < 16) return "mild";
  if (annualTemp < 24) return "warm";
  return "hot";
}

function normalizeText(value) {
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

function slugify(value) {
  return normalizeText(value).replace(/\s+/g, "-");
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

function parseInteger(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num)) return null;
  return Math.round(num);
}

function parseNumber(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num)) return null;
  return num;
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
  if (!Number.isFinite(ratio)) return null;
  return Math.round(ratio);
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
    if (amount === null) return null;
    return Math.abs(amount);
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
    const valueRaw = statement?.mainsnak?.datavalue?.value;
    const value = quantityToNumber(valueRaw);
    if (!Number.isFinite(value) || value < 0) continue;
    const year = extractYearFromStatement(statement);
    if (!picked) {
      picked = { value, year };
      continue;
    }
    if ((year ?? 0) > (picked.year ?? 0)) {
      picked = { value, year };
      continue;
    }
    if ((year ?? 0) === (picked.year ?? 0) && value > picked.value) {
      picked = { value, year };
    }
  }
  return picked;
}

function extractCoordinate(entity) {
  const value = entity?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  if (!value) return null;
  const lat = Number(value.latitude);
  const lon = Number(value.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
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

function extractChineseAliases(entity) {
  const buckets = [
    ...(entity?.aliases?.zh ?? []),
    ...(entity?.aliases?.["zh-cn"] ?? []),
    ...(entity?.aliases?.["zh-hans"] ?? []),
    ...(entity?.aliases?.["zh-hant"] ?? []),
  ];
  return dedupeText(buckets.map((item) => item?.value));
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

function mergeSearchAliases(existingAliases, additions) {
  return dedupeText([...(existingAliases ?? []), ...(additions ?? [])]);
}

function decodeHtml(text) {
  return String(text ?? "").replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_, entity) => {
    if (entity.startsWith("#x")) {
      const codePoint = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : _;
    }
    if (entity.startsWith("#")) {
      const codePoint = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : _;
    }
    return HTML_ENTITY_MAP[entity] ?? _;
  });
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

async function processWithConcurrency(items, concurrency, worker) {
  const queue = [...items];
  const results = [];
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (item === undefined) break;
      const result = await worker(item);
      if (result !== undefined) results.push(result);
    }
  });
  await Promise.all(workers);
  return results;
}

async function fetchText(url, retries = 5, headers = {}) {
  let lastError = null;
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await requestUrl(url, {
        headers: {
          "user-agent": USER_AGENT,
          "accept-language": "en-US,en;q=0.9",
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          ...headers,
        },
      });
      if (response.status === 429) {
        const retryAfter = Number.parseInt(response.headers["retry-after"] ?? "0", 10);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500;
        await sleep(waitMs + i * 500);
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return response.body;
    } catch (error) {
      lastError = error;
      if (i === retries - 1) break;
      await sleep(500 + i * 450);
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function fetchJson(url, retries = 5, headers = {}) {
  let lastError = null;
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await requestUrl(url, {
        headers: {
          "user-agent": USER_AGENT,
          "accept-language": "en-US,en;q=0.9",
          accept: "application/json,text/plain,*/*",
          ...headers,
        },
      });
      if (response.status === 429) {
        const retryAfter = Number.parseInt(response.headers["retry-after"] ?? "0", 10);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500;
        await sleep(waitMs + i * 500);
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return JSON.parse(response.body);
    } catch (error) {
      lastError = error;
      if (i === retries - 1) break;
      await sleep(500 + i * 450);
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

async function requestUrl(url, options = {}, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === "https:" ? https : http;
    const req = client.request(
      parsedUrl,
      {
        method: "GET",
        headers: options.headers ?? {},
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const statusText = res.statusMessage ?? "";
        const headers = res.headers ?? {};

        if (
          status >= 300 &&
          status < 400 &&
          headers.location &&
          redirectsLeft > 0
        ) {
          const nextUrl = new URL(headers.location, parsedUrl).toString();
          res.resume();
          requestUrl(nextUrl, options, redirectsLeft - 1).then(resolve, reject);
          return;
        }

        const chunks = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => {
          resolve({
            status,
            statusText,
            headers,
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

const wikidataSearchCache = new Map();
const wikidataEntityCache = new Map();
const cityInfoCache = new Map();
const gdpCache = new Map();
const companyFactsCache = new Map();
const wikipediaProfileCache = new Map();
const weatherCache = new Map();
const xuanxiaoPageCache = new Map();
const xuanxiaoSchoolMatchCache = new Map();
const schoolQidCache = new Map();

let xuanxiaoIndexPromise = null;

async function searchWikidata(query) {
  const key = query.trim();
  if (wikidataSearchCache.has(key)) return wikidataSearchCache.get(key);
  const data = await fetchJson(`${WIKIDATA_SEARCH_URL}${encodeURIComponent(query)}`, 2);
  const result = Array.isArray(data?.search) ? data.search : [];
  wikidataSearchCache.set(key, result);
  return result;
}

async function getWikidataEntity(qid) {
  if (!qid) return null;
  if (wikidataEntityCache.has(qid)) return wikidataEntityCache.get(qid);
  const data = await fetchJson(`${WIKIDATA_ENTITY_URL_PREFIX}${qid}.json`, 2);
  const entity = data?.entities?.[qid] ?? null;
  wikidataEntityCache.set(qid, entity);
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

  const description = String(
    candidate?.description ?? candidate?.display?.description?.value ?? "",
  ).toLowerCase();
  if (description.includes("university") || description.includes("college")) score += 30;
  if (description.includes(String(school.country ?? "").toLowerCase())) score += 18;
  if (description.includes(String(school.city ?? "").toLowerCase())) score += 10;

  return score;
}

async function loadSchoolQidCache() {
  try {
    const raw = await fs.readFile(SCHOOL_QID_CACHE_PATH, "utf8");
    const payload = JSON.parse(raw);
    for (const [schoolId, qid] of Object.entries(payload?.qids ?? {})) {
      if (typeof qid === "string" && /^Q\d+$/.test(qid)) {
        schoolQidCache.set(schoolId, qid);
      }
    }
  } catch {
    // No cache yet.
  }
}

async function saveSchoolQidCache() {
  const qids = {};
  for (const [schoolId, qid] of schoolQidCache.entries()) {
    qids[schoolId] = qid;
  }
  await fs.mkdir(path.dirname(SCHOOL_QID_CACHE_PATH), { recursive: true });
  await fs.writeFile(
    SCHOOL_QID_CACHE_PATH,
    `${JSON.stringify({ generatedAt: new Date().toISOString(), qids }, null, 2)}\n`,
    "utf8",
  );
}

async function resolveSchoolQid(school) {
  if (schoolQidCache.has(school.id)) return schoolQidCache.get(school.id);

  const aliasCandidates = Array.isArray(school.searchAliases)
    ? school.searchAliases.filter((alias) => String(alias).trim().length >= 6).slice(0, 8)
    : [];
  const queries = dedupeText([
    school.name,
    ...aliasCandidates,
    `${school.name} ${school.city}`,
  ]);

  let best = null;
  for (const query of queries) {
    if (!query) continue;
    const candidates = await searchWikidata(query);
    if (!Array.isArray(candidates) || candidates.length === 0) continue;
    const scored = candidates
      .map((candidate) => ({
        candidate,
        score: scoreSchoolCandidate(candidate, school),
      }))
      .sort((a, b) => b.score - a.score);
    const current = scored[0];
    if (!current?.candidate?.id) continue;
    if (!best || current.score > best.score) {
      best = current;
    }
    if (current.score >= 80) break;
  }

  const qid = best?.score >= 45 ? best.candidate.id : null;
  if (qid) schoolQidCache.set(school.id, qid);
  return qid;
}

async function resolveSchoolWikidata(school) {
  const queries = dedupeText([
    `${school.name} ${school.country}`,
    school.name,
    school.shortName,
  ]);
  let best = null;

  for (const query of queries) {
    if (!query) continue;
    const candidates = await searchWikidata(query);
    if (!Array.isArray(candidates) || candidates.length === 0) continue;
    const scored = candidates
      .map((candidate) => ({
        candidate,
        score: scoreSchoolCandidate(candidate, school),
      }))
      .sort((a, b) => b.score - a.score);
    const current = scored[0];
    if (!current?.candidate?.id) continue;
    if (!best || current.score > best.score) {
      best = current;
    }
    if (current.score >= 85) break;
    await sleep(30);
  }

  if (!best?.candidate?.id || best.score < 48) return null;
  const entity = await getWikidataEntity(best.candidate.id);
  if (!entity) return null;
  return { qid: best.candidate.id, entity };
}

function scoreCityCandidate(candidate, cityName, countryName) {
  const normalizedCity = normalizeText(cityName);
  const label = normalizeText(candidate?.label ?? candidate?.display?.label?.value ?? "");
  let score = 0;
  if (label === normalizedCity) score += 120;
  if (label.includes(normalizedCity) || normalizedCity.includes(label)) score += 35;
  const description = String(
    candidate?.description ?? candidate?.display?.description?.value ?? "",
  ).toLowerCase();
  if (description.includes("city") || description.includes("capital")) score += 25;
  if (description.includes(String(countryName ?? "").toLowerCase())) score += 15;
  return score;
}

async function resolveCityInfo({ city, country }) {
  const cacheKey = `${normalizeText(city)}|${normalizeText(country)}`;
  if (cityInfoCache.has(cacheKey)) return cityInfoCache.get(cacheKey);

  let resolved = {
    cityZh: null,
    population: null,
    qid: null,
  };
  try {
    const queries = dedupeText([`${city} ${country}`, city]);
    let best = null;
    for (const query of queries) {
      if (!query) continue;
      const candidates = await searchWikidata(query);
      const scored = candidates
        .map((candidate) => ({
          candidate,
          score: scoreCityCandidate(candidate, city, country),
        }))
        .sort((a, b) => b.score - a.score);
      const current = scored[0];
      if (!current?.candidate?.id) continue;
      if (!best || current.score > best.score) {
        best = current;
      }
      if (current.score >= 75) break;
      await sleep(30);
    }

    if (best?.candidate?.id && best.score >= 34) {
      const entity = await getWikidataEntity(best.candidate.id);
      const population = latestQuantityFromClaims(entity?.claims?.P1082 ?? null);
      resolved = {
        cityZh: extractChineseLabel(entity),
        population: population ? Math.round(population.value) : null,
        qid: best.candidate.id,
      };
    }
  } catch {
    // Keep empty fallback and continue.
  }
  cityInfoCache.set(cacheKey, resolved);
  return resolved;
}

function convertMoneyToUsd(amount, currencyQid) {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const code = CURRENCY_QID_TO_CODE[currencyQid] ?? "USD";
  const rate = FX_TO_USD[code] ?? 1;
  return Math.round(amount * rate);
}

function extractMonetaryRangeFromClaims(claims) {
  if (!Array.isArray(claims) || claims.length === 0) return null;
  const values = [];
  for (const statement of claims) {
    const datavalue = statement?.mainsnak?.datavalue?.value;
    if (!datavalue) continue;
    const amount = quantityToNumber(datavalue);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const unit = String(datavalue.unit ?? "");
    const qid = /Q\d+$/.exec(unit)?.[0] ?? null;
    const usd = convertMoneyToUsd(amount, qid);
    if (!Number.isFinite(usd) || usd <= 0) continue;
    values.push(usd);
  }
  if (values.length === 0) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  return [low, high];
}

function extractTuitionRangeFromEntity(entity) {
  return (
    extractMonetaryRangeFromClaims(entity?.claims?.P5894 ?? null) ??
    extractMonetaryRangeFromClaims(entity?.claims?.P2555 ?? null)
  );
}

function normalizeAcceptanceRatePercent(value) {
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value <= 1) return value * 100;
  if (value <= 100) return value;
  return null;
}

function acceptanceRateToDifficulty(acceptanceRatePercent) {
  if (!Number.isFinite(acceptanceRatePercent) || acceptanceRatePercent <= 0) return null;
  return clamp(Math.round(100 - acceptanceRatePercent * 0.88), 50, 99);
}

function rankToAcademic(rank) {
  if (!Number.isFinite(rank) || rank <= 0) return 50;
  if (rank <= 10) return clamp(Math.round(98 - (rank - 1) * 0.9), 35, 99);
  if (rank <= 50) return clamp(Math.round(90 - (rank - 10) * 0.45), 35, 99);
  if (rank <= 120) return clamp(Math.round(72 - (rank - 50) * 0.22), 35, 99);
  if (rank <= 300) return clamp(Math.round(58 - (rank - 120) * 0.08), 30, 99);
  return clamp(Math.round(44 - (rank - 300) * 0.04), 24, 99);
}

function rankToDifficulty(rank) {
  if (!Number.isFinite(rank) || rank <= 0) return 65;
  const academic = rankToAcademic(rank);
  return clamp(Math.round(104 - academic * 0.7), 45, 99);
}

function buildUsNewsMajorList(searchData, fallbackMajors) {
  const majorScoreFields = [
    ["computerScienceRepScore", "Computer Science"],
    ["economicsRepScore", "Economics"],
    ["engineeringRepScore", "Engineering"],
    ["businessRepScore", "Business"],
    ["psychologyRepScore", "Psychology"],
    ["nursingRepScore", "Nursing"],
  ];
  const picked = majorScoreFields
    .map(([field, label]) => ({
      label,
      score: parseNumber(searchData?.[field]?.rawValue),
    }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.label);

  if (picked.length > 0) return picked;
  return Array.isArray(fallbackMajors) && fallbackMajors.length > 0
    ? fallbackMajors
    : ["Computer Science", "Engineering", "Economics", "Mathematics"];
}

async function fetchUsNewsNationalRows() {
  const page1 = await fetchJson(`${USNEWS_API_BASE}&_page=1`, 5);
  const totalPages = Number(page1?.data?.total_pages ?? 1);

  const byXwalkId = new Map();
  const byName = new Map();

  function consume(json) {
    const items = json?.data?.items ?? [];
    for (const item of items) {
      const institution = item?.institution ?? {};
      const searchData = item?.searchData ?? {};
      const xwalkIdRaw = institution?.xwalkId ?? item?.xwalkId ?? "";
      const xwalkId = String(xwalkIdRaw ?? "").trim();
      const name = String(institution?.displayName ?? "").trim();
      const rank = parseInteger(institution?.rankingSortRank ?? item?.ranking?.sortRank);
      if (!name || !Number.isFinite(rank) || rank <= 0) continue;

      const tuition = parseInteger(searchData?.tuition?.rawValue);
      const enrollment = parseInteger(searchData?.enrollment?.rawValue);
      const acceptanceRate = parseNumber(searchData?.acceptanceRate?.rawValue);
      const row = {
        name,
        rank,
        year: "2025-2026",
        tuition,
        enrollment,
        acceptanceRate,
        blurb: String(item?.blurb ?? ""),
        searchData,
      };

      const normalizedName = normalizeText(name);
      if (normalizedName && !byName.has(normalizedName)) byName.set(normalizedName, row);
      if (xwalkId && !byXwalkId.has(xwalkId)) byXwalkId.set(xwalkId, row);
    }
  }

  consume(page1);
  for (let page = 2; page <= totalPages; page += 1) {
    const json = await fetchJson(`${USNEWS_API_BASE}&_page=${page}`, 5);
    consume(json);
    await sleep(120);
  }

  return { byXwalkId, byName, totalRows: byName.size };
}

async function fetchGdpPerCapitaUsdByIso3(iso3) {
  const iso2 = ISO3_TO_ISO2[iso3];
  if (!iso2) return null;
  if (gdpCache.has(iso2)) return gdpCache.get(iso2);
  try {
    const url = `${WORLD_BANK_URL_PREFIX}${iso2}/indicator/NY.GDP.PCAP.CD?format=json&per_page=80`;
    const data = await fetchJson(url, 5);
    const rows = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [];
    let found = null;
    for (const row of rows) {
      const value = Number(row?.value);
      if (!Number.isFinite(value) || value <= 0) continue;
      found = {
        value: Math.round(value),
        year: String(row?.date ?? ""),
      };
      break;
    }
    gdpCache.set(iso2, found);
    return found;
  } catch {
    gdpCache.set(iso2, null);
    return null;
  }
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
    const url =
      `${WIKIDATA_SPARQL_ENDPOINT}?format=json&query=` + encodeURIComponent(query);
    try {
      const data = await fetchJson(url, 5);
      const rows = data?.results?.bindings ?? [];
      for (const row of rows) {
        const uri = String(row?.inst?.value ?? "");
        const qid = uri.split("/").pop();
        const count = parseInteger(row?.count?.value);
        if (qid && Number.isFinite(count)) {
          map.set(qid, count);
        }
      }
    } catch {
      // Ignore chunk-level errors and continue.
    }
    await sleep(220);
  }
  return map;
}

function gdpToDevelopmentScore(gdpPerCapitaUsd) {
  if (!Number.isFinite(gdpPerCapitaUsd) || gdpPerCapitaUsd <= 0) return 0;
  const score = 40 + (Math.log(gdpPerCapitaUsd) - Math.log(2000)) * 15;
  return clamp(Math.round(score), 40, 98);
}

function computeTuitionRangeFromPoint(pointUsd, fallbackRange) {
  if (!Number.isFinite(pointUsd) || pointUsd <= 0) return fallbackRange;
  const low = Math.round(pointUsd * 0.92);
  const high = Math.round(pointUsd * 1.08);
  return [Math.max(1, low), Math.max(low + 1, high)];
}

function parseUsNewsSchoolId(universityId) {
  const match = /^u-(\d+)$/.exec(String(universityId ?? ""));
  return match?.[1] ?? null;
}

function applyRankingToAcademicMetric(coreSchools, usnewsRankings, qsRankings, academicPayload) {
  const scores = {};
  for (const school of coreSchools) {
    const rankingBucket = school.countryCode === "USA" ? usnewsRankings : qsRankings;
    const rankEntry = rankingBucket?.[school.id];
    const rank = parseInteger(rankEntry?.rank);
    scores[school.id] = rankToAcademic(rank);
  }
  return {
    ...(academicPayload ?? {}),
    metric: "academic",
    updatedAt: new Date().toISOString(),
    scores,
  };
}

function discoverRankingEntry(university, usnewsRankings, qsRankings) {
  const bucket = university.countryCode === "USA" ? usnewsRankings : qsRankings;
  const entry = bucket?.[university.id] ?? null;
  const rank = parseInteger(entry?.rank);
  const year = String(entry?.year ?? "").trim();
  return {
    rank: Number.isFinite(rank) ? rank : null,
    year: year || (university.countryCode === "USA" ? "2025-2026" : "2026"),
  };
}

async function fetchWikipediaInfoboxRows(title) {
  const normalizedTitle = String(title ?? "").trim();
  if (!normalizedTitle) return null;
  if (wikipediaProfileCache.has(normalizedTitle)) return wikipediaProfileCache.get(normalizedTitle);

  const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(
    normalizedTitle.replace(/\s+/g, "_"),
  )}`;
  try {
    const html = await fetchText(url, 4);
    const rowRegex =
      /<tr[^>]*>\s*<th[^>]*class="infobox-label"[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*class="infobox-data"[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
    const rows = new Map();
    let match = rowRegex.exec(html);
    while (match) {
      const label = stripHtml(match[1]).toLowerCase();
      const value = stripHtml(match[2]);
      if (label && value && !rows.has(label)) {
        rows.set(label, value);
      }
      match = rowRegex.exec(html);
    }
    wikipediaProfileCache.set(normalizedTitle, rows);
    return rows;
  } catch {
    wikipediaProfileCache.set(normalizedTitle, null);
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
  const academicStaffText = readWikipediaRow(rows, [
    "academic staff",
    "faculty",
    "teaching staff",
  ]);
  const explicitRatioText = readWikipediaRow(rows, [
    "students per staff",
    "student staff ratio",
    "student-to-staff ratio",
  ]);
  const acceptanceText = readWikipediaRow(rows, ["acceptance rate"]);

  return {
    students: parseLeadingNumber(studentsText),
    undergrad: parseLeadingNumber(undergradText),
    postgrad: parseLeadingNumber(postgradText),
    academicStaff: parseLeadingNumber(academicStaffText),
    explicitRatio: parseRatioFromText(explicitRatioText),
    acceptanceRatePercent: normalizeAcceptanceRatePercent(parseLeadingNumber(acceptanceText)),
  };
}

function extractEnwikiTitle(entity) {
  return entity?.sitelinks?.enwiki?.title ?? null;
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
  if (text.includes("automotive")) {
    return "automotive";
  }
  if (text.includes("logistics") || text.includes("transport")) {
    return "logistics";
  }
  if (text.includes("consulting")) {
    return "consulting";
  }
  if (text.includes("media") || text.includes("publishing")) {
    return "media";
  }
  if (text.includes("retail") || text.includes("consumer")) {
    return "retail";
  }
  return null;
}

async function fetchCityCompanyFacts(cityQid) {
  if (!cityQid) return null;
  if (companyFactsCache.has(cityQid)) return companyFactsCache.get(cityQid);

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
LIMIT 12
`.trim();

  try {
    const url =
      `${WIKIDATA_SPARQL_ENDPOINT}?format=json&query=` + encodeURIComponent(query);
    const data = await fetchJson(url, 5);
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

    const uniqueCompanies = dedupeText(
      [...companiesByName.values()]
        .sort((a, b) => (b.marketCap ?? b.revenue ?? 0) - (a.marketCap ?? a.revenue ?? 0))
        .map((item) => item.name),
    ).slice(0, 3);

    const cityIndustries = [...sectorCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
      .slice(0, 4)
      .map(([sector]) => sector);

    const payload = {
      cityIndustries,
      localCompanies: uniqueCompanies,
    };
    companyFactsCache.set(cityQid, payload);
    return payload;
  } catch {
    const payload = {
      cityIndustries: [],
      localCompanies: [],
    };
    companyFactsCache.set(cityQid, payload);
    return payload;
  }
}

async function buildXuanxiaoIndex() {
  if (xuanxiaoIndexPromise) return xuanxiaoIndexPromise;

  xuanxiaoIndexPromise = (async () => {
    try {
      const cachedRaw = await fs.readFile(XUANXIAO_INDEX_CACHE_PATH, "utf8");
      const cached = JSON.parse(cachedRaw);
      if (Array.isArray(cached?.entries) && cached.entries.length > 0) {
        const entries = cached.entries;
        const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
        const byNormalizedText = new Map();
        const tokenToEntryIndexes = new Map();
        entries.forEach((entry, index) => {
          if (!byNormalizedText.has(entry.normalizedText)) {
            byNormalizedText.set(entry.normalizedText, entry);
          }
          for (const token of entry.tokens ?? []) {
            if (!tokenToEntryIndexes.has(token)) tokenToEntryIndexes.set(token, []);
            tokenToEntryIndexes.get(token).push(index);
          }
        });
        return {
          entries,
          bySlug,
          byNormalizedText,
          tokenToEntryIndexes,
        };
      }
    } catch {
      // No cache yet, fall through to live sitemap fetch.
    }

    const sitemapIndexXml = await fetchText(XUANXIAO_SITEMAP_URL, 4);
    const sitemapUrls = [...sitemapIndexXml.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((match) => match[1])
      .filter((url) => url.includes("universities-"));

    const slugSet = new Set();
    for (const sitemapUrl of sitemapUrls) {
      const xml = await fetchText(sitemapUrl, 4);
      const urls = [...xml.matchAll(/<loc>(https:\/\/xuanxiao\.org\/en\/universities\/[^<]+)<\/loc>/g)]
        .map((match) => match[1]);
      urls.forEach((url) => slugSet.add(url));
      await sleep(120);
    }

    const entries = [...slugSet]
      .map((url) => {
        const slug = url.split("/").pop();
        const normalizedText = normalizeText(String(slug).replace(/-/g, " "));
        const tokens = normalizedText
          .split(" ")
          .filter((token) => token.length >= 3 && !XUANXIAO_STOPWORDS.has(token));
        return {
          url,
          slug,
          normalizedText,
          tokens,
        };
      })
      .sort((a, b) => a.slug.localeCompare(b.slug, "en"));

    const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
    const byNormalizedText = new Map();
    const tokenToEntryIndexes = new Map();

    entries.forEach((entry, index) => {
      if (!byNormalizedText.has(entry.normalizedText)) {
        byNormalizedText.set(entry.normalizedText, entry);
      }
      for (const token of entry.tokens) {
        if (!tokenToEntryIndexes.has(token)) tokenToEntryIndexes.set(token, []);
        tokenToEntryIndexes.get(token).push(index);
      }
    });

    await fs.mkdir(path.dirname(XUANXIAO_INDEX_CACHE_PATH), { recursive: true });
    await fs.writeFile(
      XUANXIAO_INDEX_CACHE_PATH,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), entries }, null, 2)}\n`,
      "utf8",
    );

    return {
      entries,
      bySlug,
      byNormalizedText,
      tokenToEntryIndexes,
    };
  })();

  return xuanxiaoIndexPromise;
}

function scoreXuanxiaoEntry(entry, school) {
  const schoolText = normalizeText(school.name);
  let score = 0;

  if (entry.slug === slugify(school.name)) score += 150;
  if (entry.normalizedText === schoolText) score += 140;
  if (entry.normalizedText.includes(schoolText) || schoolText.includes(entry.normalizedText)) {
    score += 55;
  }

  const schoolTokens = schoolText
    .split(" ")
    .filter((token) => token.length >= 3 && !XUANXIAO_STOPWORDS.has(token));
  const overlap = schoolTokens.filter((token) => entry.tokens.includes(token));
  score += overlap.length * 12;

  const aliases = Array.isArray(school.searchAliases) ? school.searchAliases.slice(0, 10) : [];
  for (const alias of aliases) {
    const aliasSlug = slugify(alias);
    const aliasText = normalizeText(alias);
    if (!aliasSlug && !aliasText) continue;
    if (entry.slug === aliasSlug) score += 40;
    if (entry.normalizedText === aliasText) score += 38;
  }

  return score;
}

function findXuanxiaoEntryForSchool(school, index) {
  if (xuanxiaoSchoolMatchCache.has(school.id)) {
    return xuanxiaoSchoolMatchCache.get(school.id);
  }

  const candidateSlugs = dedupeText([
    slugify(school.name),
    slugify(school.shortName),
    ...(Array.isArray(school.searchAliases) ? school.searchAliases.slice(0, 12).map(slugify) : []),
  ]);

  for (const candidateSlug of candidateSlugs) {
    if (!candidateSlug) continue;
    if (index.bySlug.has(candidateSlug)) {
      const hit = index.bySlug.get(candidateSlug);
      xuanxiaoSchoolMatchCache.set(school.id, hit);
      return hit;
    }
  }

  const schoolText = normalizeText(school.name);
  if (index.byNormalizedText.has(schoolText)) {
    const hit = index.byNormalizedText.get(schoolText);
    xuanxiaoSchoolMatchCache.set(school.id, hit);
    return hit;
  }

  const candidateIndexes = new Set();
  const schoolTokens = schoolText
    .split(" ")
    .filter((token) => token.length >= 3 && !XUANXIAO_STOPWORDS.has(token));
  for (const token of schoolTokens) {
    const indexes = index.tokenToEntryIndexes.get(token) ?? [];
    indexes.forEach((entryIndex) => candidateIndexes.add(entryIndex));
    if (candidateIndexes.size >= 500) break;
  }

  let best = null;
  for (const candidateIndex of candidateIndexes) {
    const entry = index.entries[candidateIndex];
    const score = scoreXuanxiaoEntry(entry, school);
    if (!best || score > best.score) {
      best = { entry, score };
    }
  }

  const hit = best && best.score >= 45 ? best.entry : null;
  xuanxiaoSchoolMatchCache.set(school.id, hit);
  return hit;
}

function titleCaseFromSlug(slug) {
  return String(slug ?? "")
    .split("-")
    .map((part) => {
      if (!part) return part;
      if (part.length <= 2) return part.toUpperCase();
      return part[0].toUpperCase() + part.slice(1);
    })
    .join(" ");
}

function extractTopSubjectsFromJsonLdPayload(payload) {
  const queue = Array.isArray(payload) ? [...payload] : [payload];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== "object") continue;
    if (
      current["@type"] === "Question" &&
      /top subjects/i.test(String(current.name ?? "")) &&
      current.acceptedAnswer?.text
    ) {
      const answer = String(current.acceptedAnswer.text);
      const match = /include(?:s)?:\s*(.+?)(?:\.|$)/i.exec(answer);
      const listText = match?.[1] ?? answer;
      const subjects = dedupeText(
        listText
          .split(/,\s*|\s+and\s+/)
          .map((item) => item.trim())
          .filter(Boolean),
      );
      if (subjects.length > 0) return subjects.slice(0, 5);
    }

    for (const value of Object.values(current)) {
      if (Array.isArray(value)) queue.push(...value);
      else if (value && typeof value === "object") queue.push(value);
    }
  }
  return [];
}

function extractXuanxiaoTopSubjects(html) {
  const scripts = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1]);
  for (const scriptText of scripts) {
    try {
      const payload = JSON.parse(scriptText);
      const subjects = extractTopSubjectsFromJsonLdPayload(payload);
      if (subjects.length > 0) return subjects;
    } catch {
      // Keep going and try the next block.
    }
  }

  const slugSubjects = dedupeText(
    [...html.matchAll(/wire:key="top-subj-([^"]+)"/g)].map((match) => titleCaseFromSlug(match[1])),
  );
  return slugSubjects.slice(0, 5);
}

async function fetchXuanxiaoTopSubjectsForSchool(school, index) {
  const entry = findXuanxiaoEntryForSchool(school, index);
  if (!entry?.url) return [];
  if (xuanxiaoPageCache.has(entry.url)) return xuanxiaoPageCache.get(entry.url);
  try {
    const html = await fetchText(entry.url, 4);
    const subjects = extractXuanxiaoTopSubjects(html);
    xuanxiaoPageCache.set(entry.url, subjects);
    return subjects;
  } catch {
    xuanxiaoPageCache.set(entry.url, []);
    return [];
  }
}

async function fetchWeatherProfile(lat, lon) {
  const url =
    "https://archive-api.open-meteo.com/v1/archive?" +
    `latitude=${lat}&longitude=${lon}&start_date=${WEATHER_START_DATE}` +
    `&end_date=${WEATHER_END_DATE}` +
    "&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,relative_humidity_2m_mean,shortwave_radiation_sum" +
    "&timezone=auto";

  const data = await fetchJson(url, 4);
  const daily = data.daily ?? {};
  const time = daily.time ?? [];
  const tempMax = (daily.temperature_2m_max ?? []).filter((value) => Number.isFinite(value));
  const tempMin = (daily.temperature_2m_min ?? []).filter((value) => Number.isFinite(value));
  const tempMean = daily.temperature_2m_mean ?? [];
  const precip = daily.precipitation_sum ?? [];
  const humidityRaw = daily.relative_humidity_2m_mean ?? [];
  const humidity = humidityRaw.filter((value) => Number.isFinite(value));
  const radiation = daily.shortwave_radiation_sum ?? [];

  if (time.length === 0 || tempMax.length === 0 || tempMin.length === 0) {
    throw new Error("daily weather payload is empty");
  }

  const seasonalScores = [0, 0, 0, 0];
  const comfortScores = [];

  for (let i = 0; i < time.length; i += 1) {
    const mean = Number(tempMean[i]);
    const rain = Number(precip[i] ?? 0);
    const rad = Number(radiation[i] ?? 0);
    const hum = Number(humidityRaw[i] ?? 0);
    if (!Number.isFinite(mean)) continue;
    const season = seasonIndexFromTemperature(mean);
    const comfort = clamp(
      100 -
        Math.abs(mean - 20) * 2.2 -
        rain * 0.85 +
        Math.min(rad, 24) * 0.75 -
        Math.abs(hum - 58) * 0.16,
      5,
      120,
    );
    seasonalScores[season] += 1;
    comfortScores.push(comfort);
  }

  const annualMeanTemp = average(tempMean.filter((value) => Number.isFinite(value)));
  return {
    climate: climateBucketFromAnnualTemp(annualMeanTemp),
    weatherScore: clamp(Math.round(average(comfortScores)), 50, 96),
    highC: Math.round(percentile(tempMax, 0.92)),
    lowC: Math.round(percentile(tempMin, 0.08)),
    humidity: clamp(Math.round(average(humidity)), 35, 93),
    seasons: normalizePercentages(seasonalScores),
  };
}

async function getWeatherProfileForCoordinates(lat, lon) {
  const key = `${lat.toFixed(2)}_${lon.toFixed(2)}`;
  if (weatherCache.has(key)) return weatherCache.get(key);
  try {
    const profile = await fetchWeatherProfile(lat, lon);
    weatherCache.set(key, profile);
    return profile;
  } catch {
    const fallback =
      Math.abs(lat) >= 52
        ? {
            climate: "cold",
            weatherScore: 62,
            highC: 11,
            lowC: -6,
            humidity: 70,
            seasons: { spring: 23, summer: 28, autumn: 22, winter: 27 },
          }
        : Math.abs(lat) >= 37
          ? {
              climate: "mild",
              weatherScore: 74,
              highC: 24,
              lowC: 2,
              humidity: 64,
              seasons: { spring: 27, summer: 27, autumn: 25, winter: 21 },
            }
          : Math.abs(lat) >= 23
            ? {
                climate: "warm",
                weatherScore: 79,
                highC: 31,
                lowC: 12,
                humidity: 62,
                seasons: { spring: 30, summer: 32, autumn: 23, winter: 15 },
              }
            : {
                climate: "hot",
                weatherScore: 70,
                highC: 34,
                lowC: 20,
                humidity: 74,
                seasons: { spring: 25, summer: 41, autumn: 22, winter: 12 },
              };
    weatherCache.set(key, fallback);
    return fallback;
  }
}

function buildProfileSourceLabel(parts) {
  return dedupeText(parts).join("+");
}

async function main() {
  const [coreRaw, metadataRaw, usnewsRaw, qsRaw, academicRaw, weatherRaw] = await Promise.all([
    fs.readFile(CORE_PATH, "utf8"),
    fs.readFile(METADATA_PATH, "utf8"),
    fs.readFile(USNEWS_PATH, "utf8"),
    fs.readFile(QS_PATH, "utf8"),
    fs.readFile(ACADEMIC_PATH, "utf8"),
    fs.readFile(WEATHER_PATH, "utf8"),
  ]);

  const coreSchools = JSON.parse(coreRaw);
  const metadata = JSON.parse(metadataRaw);
  const usnewsPayload = JSON.parse(usnewsRaw);
  const qsPayload = JSON.parse(qsRaw);
  const academicPayload = JSON.parse(academicRaw);
  const weatherPayload = JSON.parse(weatherRaw);

  const limitedSchools =
    Number.isFinite(REFRESH_LIMIT) && REFRESH_LIMIT > 0
      ? coreSchools.slice(0, REFRESH_LIMIT)
      : coreSchools;
  const workingSchools = ONLY_COUNTRY
    ? limitedSchools.filter((school) => school.countryCode === ONLY_COUNTRY)
    : limitedSchools;

  console.log(
    `Target schools: ${workingSchools.length}/${coreSchools.length}` +
      (ONLY_COUNTRY ? ` (country=${ONLY_COUNTRY})` : ""),
  );

  const usnewsRankings = usnewsPayload?.rankings ?? {};
  const qsRankings = qsPayload?.rankings ?? {};
  const weatherScores = { ...(weatherPayload?.scores ?? {}) };

  console.log("Fetching USNews National Universities data...");
  const needsXuanxiao = workingSchools.some((school) => school.countryCode !== "USA");
  const usnewsFacts = await fetchUsNewsNationalRows();
  const xuanxiaoIndex = needsXuanxiao
    ? await buildXuanxiaoIndex()
    : {
        entries: [],
        bySlug: new Map(),
        byNormalizedText: new Map(),
        tokenToEntryIndexes: new Map(),
      };
  console.log(`USNews rows fetched: ${usnewsFacts.totalRows}`);
  if (needsXuanxiao) {
    console.log(`XuanXiao school pages indexed: ${xuanxiaoIndex.entries.length}`);
  }

  await loadSchoolQidCache();

  const countryCodes = [...new Set(workingSchools.map((school) => school.countryCode))];
  for (const code of countryCodes) {
    await fetchGdpPerCapitaUsdByIso3(code);
    await sleep(45);
  }

  const schoolWikidataMap = new Map();
  if (ENABLE_SCHOOL_WIKIDATA) {
    console.log("Resolving school entities from Wikidata...");
    let schoolProgress = 0;
    const resolvedSchools = await processWithConcurrency(workingSchools, 3, async (school) => {
      try {
        const resolved = await resolveSchoolWikidata(school);
        schoolProgress += 1;
        if (schoolProgress % 5 === 0) {
          console.log(`Wikidata school progress: ${schoolProgress}/${workingSchools.length}`);
        }
        return resolved ? [school.id, resolved] : null;
      } catch {
        schoolProgress += 1;
        if (schoolProgress % 5 === 0) {
          console.log(`Wikidata school progress: ${schoolProgress}/${workingSchools.length}`);
        }
        return null;
      }
    });
    for (const entry of resolvedSchools) {
      if (!entry) continue;
      const [schoolId, resolved] = entry;
      schoolWikidataMap.set(schoolId, resolved);
    }
  }
  console.log(`Wikidata school entities matched: ${schoolWikidataMap.size}/${workingSchools.length}`);

  let nobelCountByQid = new Map();
  const shouldResolveSchoolQidsForNobel = workingSchools.some(
    (school) => school.countryCode === "USA",
  );
  if (shouldResolveSchoolQidsForNobel) {
    console.log("Resolving school QIDs for Nobel counts...");
    let qidProgress = 0;
    const resolvedQids = await processWithConcurrency(
      workingSchools.filter((school) => school.countryCode === "USA"),
      2,
      async (school) => {
        try {
          const qid = await resolveSchoolQid(school);
          qidProgress += 1;
          if (qidProgress % 10 === 0) {
            console.log(`School QID progress: ${qidProgress}`);
          }
          return qid ? [school.id, qid] : null;
        } catch {
          qidProgress += 1;
          if (qidProgress % 10 === 0) {
            console.log(`School QID progress: ${qidProgress}`);
          }
          return null;
        }
      },
    );
    for (const entry of resolvedQids) {
      if (!entry) continue;
      const [schoolId, qid] = entry;
      schoolQidCache.set(schoolId, qid);
    }
    await saveSchoolQidCache();

    const matchedSchoolQids = [...new Set(resolvedQids.filter(Boolean).map((entry) => entry[1]))];
    console.log("Fetching Nobel laureate counts from Wikidata SPARQL...");
    nobelCountByQid = await fetchNobelCountsByInstitutionQid(matchedSchoolQids);
    console.log(`Nobel counts resolved: ${nobelCountByQid.size}`);
  }

  const stats = {
    wikidataMatched: schoolWikidataMap.size,
    usnewsFactHits: 0,
    xuanxiaoMajorHits: 0,
    wikipediaHits: 0,
    cityPopulationHits: 0,
    schoolPopulationHits: 0,
    tuitionHits: 0,
    admissionHits: 0,
    ratioHits: 0,
    nobelHits: 0,
    companyHits: 0,
    weatherHits: 0,
  };

  let profileProgress = 0;
  await processWithConcurrency(workingSchools, 2, async (school) => {
    const rankInfo = discoverRankingEntry(school, usnewsRankings, qsRankings);
    const schoolWikidata = schoolWikidataMap.get(school.id) ?? null;
    const schoolEntity = schoolWikidata?.entity ?? null;
    const schoolQid = schoolWikidata?.qid ?? null;
    const schoolSourceParts = [];

    school.countryZh = COUNTRY_ZH_MAP[school.countryCode] ?? school.countryZh ?? school.country;

    if (schoolEntity) {
      const maybeSchoolNameZh = extractChineseLabel(schoolEntity);
      const maybeSchoolZhAliases = extractChineseAliases(schoolEntity);
      if (maybeSchoolNameZh) {
        school.nameZh = maybeSchoolNameZh;
      }
      if (maybeSchoolZhAliases.length > 0) {
        school.searchAliases = mergeSearchAliases(school.searchAliases, maybeSchoolZhAliases);
      }

      const maybeCoordinate = extractCoordinate(schoolEntity);
      if (maybeCoordinate) {
        school.coordinates = maybeCoordinate;
      }
      schoolSourceParts.push("wikidata");
    }

    let cityInfo = null;
    const schoolCityQids = extractSchoolCityQids(schoolEntity);
    for (const cityQid of schoolCityQids) {
      const cityEntity = await getWikidataEntity(cityQid);
      if (!cityEntity) continue;
      const population = latestQuantityFromClaims(cityEntity?.claims?.P1082 ?? null);
      const cityZh = extractChineseLabel(cityEntity);
      if ((population && population.value > 0) || cityZh) {
        cityInfo = {
          cityZh,
          population: population ? Math.round(population.value) : null,
          qid: cityQid,
        };
        break;
      }
    }
    if (!cityInfo) {
      cityInfo = await resolveCityInfo({
        city: school.city,
        country: school.country,
      });
    }

    if (cityInfo?.population && cityInfo.population > 0) {
      school.cityPopulation = cityInfo.population;
      stats.cityPopulationHits += 1;
    } else {
      school.cityPopulation = -1;
    }
    if (cityInfo?.cityZh) {
      school.cityZh = cityInfo.cityZh;
    }

    const companyFacts = cityInfo?.qid ? await fetchCityCompanyFacts(cityInfo.qid) : null;
    school.cityIndustries = companyFacts?.cityIndustries ?? [];
    school.localCompanies = companyFacts?.localCompanies ?? [];
    if ((school.cityIndustries.length > 0 || school.localCompanies.length > 0) && cityInfo?.qid) {
      stats.companyHits += 1;
    }

    const gdp = await fetchGdpPerCapitaUsdByIso3(school.countryCode);
    if (gdp?.value && gdp.value > 0) {
      school.gdpPerCapitaUsd = gdp.value;
      school.cityDevelopment = gdpToDevelopmentScore(gdp.value);
      schoolSourceParts.push("worldbank");
    }

    if (
      Number.isFinite(school.coordinates?.lat) &&
      Number.isFinite(school.coordinates?.lon)
    ) {
      const weatherProfile = await getWeatherProfileForCoordinates(
        school.coordinates.lat,
        school.coordinates.lon,
      );
      school.climate = weatherProfile.climate;
      school.weather = {
        type: weatherProfile.climate,
        highC: weatherProfile.highC,
        lowC: weatherProfile.lowC,
        humidity: weatherProfile.humidity,
      };
      school.seasons = weatherProfile.seasons;
      weatherScores[school.id] = weatherProfile.weatherScore;
      stats.weatherHits += 1;
      schoolSourceParts.push("openmeteo");
    }

    if (schoolEntity) {
      const studentsClaim = latestQuantityFromClaims(schoolEntity?.claims?.P2196 ?? null);
      if (studentsClaim?.value && studentsClaim.value > 0) {
        school.schoolPopulation = Math.round(studentsClaim.value);
        stats.schoolPopulationHits += 1;
      }

      const entityTuitionRange = extractTuitionRangeFromEntity(schoolEntity);
      if (entityTuitionRange && entityTuitionRange.length === 2) {
        school.tuitionUsd = entityTuitionRange;
        stats.tuitionHits += 1;
      }

      const admissionClaim = latestQuantityFromClaims(schoolEntity?.claims?.P5822 ?? null);
      const acceptanceRatePercent = normalizeAcceptanceRatePercent(admissionClaim?.value ?? null);
      const difficulty = acceptanceRateToDifficulty(acceptanceRatePercent);
      if (difficulty !== null) {
        school.admissionDifficulty = difficulty;
        stats.admissionHits += 1;
      }

    }

    const resolvedSchoolQid = schoolQid ?? schoolQidCache.get(school.id) ?? null;
    const nobelCount =
      resolvedSchoolQid && nobelCountByQid.has(resolvedSchoolQid)
        ? nobelCountByQid.get(resolvedSchoolQid)
        : null;
    if (Number.isFinite(nobelCount)) {
      school.nobelLaureates = nobelCount;
      stats.nobelHits += 1;
    } else {
      school.nobelLaureates = -1;
    }

    const wikipediaTitle = extractEnwikiTitle(schoolEntity) ?? school.name;
    const wikipediaRows = await fetchWikipediaInfoboxRows(wikipediaTitle);
    const wikipediaProfile = extractWikipediaProfile(wikipediaRows);
    if (wikipediaProfile) {
      schoolSourceParts.push("wikipedia");
      let wikiUsed = false;
      if (
        (!Number.isFinite(school.schoolPopulation) || school.schoolPopulation <= 0) &&
        Number.isFinite(wikipediaProfile.students) &&
        wikipediaProfile.students > 0
      ) {
        school.schoolPopulation = Math.round(wikipediaProfile.students);
        stats.schoolPopulationHits += 1;
        wikiUsed = true;
      } else if (
        (!Number.isFinite(school.schoolPopulation) || school.schoolPopulation <= 0) &&
        Number.isFinite(wikipediaProfile.undergrad) &&
        Number.isFinite(wikipediaProfile.postgrad)
      ) {
        school.schoolPopulation = Math.round(wikipediaProfile.undergrad + wikipediaProfile.postgrad);
        stats.schoolPopulationHits += 1;
        wikiUsed = true;
      }

      if (
        school.countryCode !== "USA" &&
        (!Number.isFinite(school.studentFacultyRatio) || school.studentFacultyRatio <= 0)
      ) {
        if (Number.isFinite(wikipediaProfile.explicitRatio) && wikipediaProfile.explicitRatio > 0) {
          school.studentFacultyRatio = wikipediaProfile.explicitRatio;
          stats.ratioHits += 1;
          wikiUsed = true;
        } else if (
          Number.isFinite(wikipediaProfile.students) &&
          Number.isFinite(wikipediaProfile.academicStaff) &&
          wikipediaProfile.students > 0 &&
          wikipediaProfile.academicStaff > 0
        ) {
          const derivedRatio = Math.round(wikipediaProfile.students / wikipediaProfile.academicStaff);
          if (derivedRatio >= 6 && derivedRatio <= 30) {
            school.studentFacultyRatio = derivedRatio;
            stats.ratioHits += 1;
            wikiUsed = true;
          }
        }
      }

      if (
        school.countryCode !== "USA" &&
        (!Number.isFinite(school.admissionDifficulty) || school.admissionDifficulty <= 0) &&
        Number.isFinite(wikipediaProfile.acceptanceRatePercent)
      ) {
        const difficulty = acceptanceRateToDifficulty(wikipediaProfile.acceptanceRatePercent);
        if (difficulty !== null) {
          school.admissionDifficulty = difficulty;
          stats.admissionHits += 1;
          wikiUsed = true;
        }
      }

      if (wikiUsed) stats.wikipediaHits += 1;
    }

    school.chineseStudentShare = -1;
    school.chineseFriendly = -1;

    if (school.countryCode === "USA") {
      const schoolIdSuffix = parseUsNewsSchoolId(school.id);
      const bySuffix = schoolIdSuffix ? usnewsFacts.byXwalkId.get(schoolIdSuffix) : null;
      const byName = usnewsFacts.byName.get(normalizeText(school.name));
      const usnewsDetail = bySuffix ?? byName ?? null;
      if (usnewsDetail) {
        stats.usnewsFactHits += 1;
        schoolSourceParts.push("usnews");

        if (Number.isFinite(usnewsDetail.tuition) && usnewsDetail.tuition > 0) {
          school.tuitionUsd = computeTuitionRangeFromPoint(usnewsDetail.tuition, school.tuitionUsd);
          stats.tuitionHits += 1;
        }
        if (Number.isFinite(usnewsDetail.enrollment) && usnewsDetail.enrollment > 0) {
          school.schoolPopulation = usnewsDetail.enrollment;
          stats.schoolPopulationHits += 1;
        }
        const difficulty = acceptanceRateToDifficulty(usnewsDetail.acceptanceRate);
        if (difficulty !== null) {
          school.admissionDifficulty = difficulty;
          stats.admissionHits += 1;
        }
        const ratio = parseRatioFromText(usnewsDetail.blurb);
        if (ratio !== null) {
          school.studentFacultyRatio = ratio;
          stats.ratioHits += 1;
        } else if (!Number.isFinite(school.studentFacultyRatio) || school.studentFacultyRatio <= 0) {
          school.studentFacultyRatio = -1;
        }
        school.strongMajors = buildUsNewsMajorList(usnewsDetail.searchData, school.strongMajors);
      } else if (!Number.isFinite(school.admissionDifficulty) || school.admissionDifficulty <= 0) {
        school.admissionDifficulty = rankToDifficulty(rankInfo.rank);
      }
    } else if (!Number.isFinite(school.admissionDifficulty) || school.admissionDifficulty <= 0) {
      school.admissionDifficulty = rankToDifficulty(rankInfo.rank);
    }

    if (school.countryCode !== "USA") {
      const xuanxiaoSubjects = await fetchXuanxiaoTopSubjectsForSchool(school, xuanxiaoIndex);
      if (xuanxiaoSubjects.length > 0) {
        school.strongMajors = xuanxiaoSubjects.slice(0, 5);
        stats.xuanxiaoMajorHits += 1;
        schoolSourceParts.push("xuanxiao");
      }
    }

    if (!Array.isArray(school.strongMajors) || school.strongMajors.length === 0) {
      school.strongMajors = ["Computer Science", "Engineering", "Economics", "Mathematics"];
    }

    school.searchAliases = mergeSearchAliases(school.searchAliases, [
      school.name,
      school.shortName,
      school.nameZh,
      school.city,
      school.cityZh,
      school.country,
      school.countryZh,
    ]);

    school.dataQuality = {
      ...(school.dataQuality ?? {}),
      generatedAt: new Date().toISOString(),
      ranking:
        school.countryCode === "USA"
          ? "usnews:national-universities-2025-2026"
          : "qs:world-university-rankings-2026",
      coordinates:
        schoolEntity && extractCoordinate(schoolEntity)
          ? "wikidata:P625"
          : school.dataQuality?.coordinates ?? "existing",
      profiles: buildProfileSourceLabel(schoolSourceParts),
    };

    profileProgress += 1;
    if (profileProgress % 25 === 0) {
      console.log(`Profile refresh progress: ${profileProgress}/${workingSchools.length}`);
    }
  });

  const refreshedAcademic = applyRankingToAcademicMetric(
    coreSchools,
    usnewsRankings,
    qsRankings,
    academicPayload,
  );
  const refreshedWeather = {
    ...(weatherPayload ?? {}),
    metric: "weather",
    updatedAt: new Date().toISOString(),
    scores: weatherScores,
  };

  metadata.generatedAt = new Date().toISOString();
  metadata.count = coreSchools.length;
  metadata.sources = [
    "US News Best Colleges National Universities API (2025-2026)",
    "QS World University Rankings 2026 dataset",
    "Open-Meteo archive API (2025 daily weather)",
    "World Bank indicator NY.GDP.PCAP.CD",
    "Wikidata entities and query service",
    "English Wikipedia infobox pages",
    "XuanXiao university pages (top subjects)",
  ];
  metadata.notes = [
    "US universities use USNews National Universities profile fields for tuition, enrollment, admission difficulty, student-faculty ratio, and strong majors whenever available.",
    "Non-US universities use QS World University Rankings 2026 for ranking-driven scoring and supplement school facts from Wikidata, Wikipedia infoboxes, and XuanXiao top-subject pages.",
    "Fields without stable public 2026 school-level data are kept unchanged or marked unavailable instead of being regenerated from synthetic templates.",
  ];

  const summaryPayload = {
    generatedAt: new Date().toISOString(),
    dryRun: DRY_RUN,
    processedSchools: workingSchools.length,
    totalSchools: coreSchools.length,
    stats,
    usnews: {
      source: "USNews National Universities (Undergraduate)",
      totalRows: usnewsFacts.totalRows,
      matchedRows: stats.usnewsFactHits,
      missingRows: workingSchools
        .filter((school) => {
          if (school.countryCode !== "USA") return false;
          const suffix = parseUsNewsSchoolId(school.id);
          return !(
            (suffix && usnewsFacts.byXwalkId.has(suffix)) ||
            usnewsFacts.byName.has(normalizeText(school.name))
          );
        })
        .map((school) => ({ id: school.id, name: school.name })),
    },
    notes: [
      "This summary reflects coverage for the latest profile refresh only.",
      "Chinese student share and Chinese-friendly score were intentionally left unavailable unless a stable school-level source exists.",
    ],
  };

  if (DRY_RUN) {
    console.log("Dry run complete. No files written.");
    console.log(JSON.stringify(summaryPayload, null, 2));
    return;
  }

  await Promise.all([
    fs.writeFile(CORE_PATH, `${JSON.stringify(coreSchools, null, 2)}\n`, "utf8"),
    fs.writeFile(METADATA_PATH, `${JSON.stringify(metadata, null, 2)}\n`, "utf8"),
    fs.writeFile(ACADEMIC_PATH, `${JSON.stringify(refreshedAcademic, null, 2)}\n`, "utf8"),
    fs.writeFile(WEATHER_PATH, `${JSON.stringify(refreshedWeather, null, 2)}\n`, "utf8"),
    fs.writeFile(
      PROFILE_REFRESH_SUMMARY_PATH,
      `${JSON.stringify(summaryPayload, null, 2)}\n`,
      "utf8",
    ),
  ]);

  console.log("Authoritative profile refresh complete.");
  console.log(JSON.stringify(stats, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
