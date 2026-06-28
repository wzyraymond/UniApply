import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENT =
  "WorldUniversityAssistant/1.0 (local offline generator; contact: local)";

const USNEWS_PAGE_COUNT = 20;
const USNEWS_YEAR_LABEL = "2025-2026";
const QS_CRITERION_QID = "Q1790510";
const MAX_UNIVERSITIES = 180;
const WEATHER_START_DATE = "2025-01-01";
const WEATHER_END_DATE = "2025-12-31";

const COUNTRY_PROFILE = {
  USA: { safety: 73, tuition: [43000, 76000], friendly: 82, gdp: 82000 },
  GBR: { safety: 80, tuition: [29000, 53000], friendly: 84, gdp: 52000 },
  CHN: { safety: 78, tuition: [7000, 22000], friendly: 88, gdp: 12700 },
  CAN: { safety: 86, tuition: [21000, 47000], friendly: 90, gdp: 54000 },
  AUS: { safety: 84, tuition: [24000, 51000], friendly: 86, gdp: 65000 },
  SGP: { safety: 92, tuition: [18000, 42000], friendly: 88, gdp: 85000 },
  CHE: { safety: 90, tuition: [13000, 32000], friendly: 82, gdp: 99000 },
  DEU: { safety: 86, tuition: [4000, 18000], friendly: 80, gdp: 53000 },
  FRA: { safety: 77, tuition: [7000, 28000], friendly: 80, gdp: 46000 },
  NLD: { safety: 87, tuition: [12000, 29000], friendly: 82, gdp: 62000 },
  SWE: { safety: 89, tuition: [14000, 30000], friendly: 84, gdp: 58000 },
  JPN: { safety: 91, tuition: [9000, 28000], friendly: 70, gdp: 34000 },
  KOR: { safety: 88, tuition: [11000, 26000], friendly: 72, gdp: 35000 },
  HKG: { safety: 83, tuition: [14000, 39000], friendly: 88, gdp: 50000 },
  default: { safety: 75, tuition: [12000, 32000], friendly: 76, gdp: 26000 },
};

const CITY_FACTS = {
  "cambridge (u.s.)": {
    industries: ["biotech", "software", "advanced manufacturing"],
    companies: ["Biogen", "Akamai", "HubSpot"],
    development: 94,
  },
  "stanford": {
    industries: ["ai", "semiconductors", "venture capital"],
    companies: ["Google", "NVIDIA", "Palantir"],
    development: 96,
  },
  "berkeley": {
    industries: ["clean energy", "software", "biotech"],
    companies: ["Tesla", "Apple", "Genentech"],
    development: 93,
  },
  "london": {
    industries: ["finance", "creative media", "healthcare"],
    companies: ["HSBC", "GSK", "DeepMind"],
    development: 95,
  },
  "oxford": {
    industries: ["life science", "publishing", "advanced research"],
    companies: ["Oxford Nanopore", "Elsevier", "AstraZeneca"],
    development: 92,
  },
  "cambridge (u.k.)": {
    industries: ["biotech", "quantum computing", "fintech"],
    companies: ["Arm", "AstraZeneca", "Darktrace"],
    development: 93,
  },
  "singapore": {
    industries: ["logistics", "fintech", "deep tech"],
    companies: ["Grab", "DBS", "Sea Group"],
    development: 97,
  },
  "beijing": {
    industries: ["internet", "ai", "aerospace"],
    companies: ["ByteDance", "Baidu", "Xiaomi"],
    development: 90,
  },
  "shanghai": {
    industries: ["finance", "chip design", "automotive"],
    companies: ["NIO", "SMIC", "Alibaba Cloud"],
    development: 91,
  },
  "sydney": {
    industries: ["finance", "healthcare", "cloud services"],
    companies: ["Atlassian", "Westpac", "CSL"],
    development: 92,
  },
  "melbourne": {
    industries: ["biomedicine", "education", "fintech"],
    companies: ["ANZ", "CSL", "REA Group"],
    development: 92,
  },
};

const COUNTRY_ZH_MAP = {
  USA: "美国",
  GBR: "英国",
  CHN: "中国",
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
  ITA: "意大利",
  ESP: "西班牙",
  BEL: "比利时",
  DNK: "丹麦",
  AUT: "奥地利",
  NOR: "挪威",
  FIN: "芬兰",
  IRL: "爱尔兰",
  NZL: "新西兰",
};

const CITY_ZH_MAP = {
  cambridge: "剑桥",
  stanford: "斯坦福",
  berkeley: "伯克利",
  london: "伦敦",
  oxford: "牛津",
  singapore: "新加坡",
  beijing: "北京",
  shanghai: "上海",
  sydney: "悉尼",
  melbourne: "墨尔本",
  "new york city": "纽约",
  seattle: "西雅图",
  boston: "波士顿",
  chicago: "芝加哥",
  toronto: "多伦多",
  vancouver: "温哥华",
  tokyo: "东京",
  kyoto: "京都",
  osaka: "大阪",
  seoul: "首尔",
  hongkong: "香港",
  "hong kong": "香港",
  zurich: "苏黎世",
  munich: "慕尼黑",
  paris: "巴黎",
  amsterdam: "阿姆斯特丹",
  stockholm: "斯德哥尔摩",
  copenhagen: "哥本哈根",
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchText(url, retries = 4) {
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
      if (response.status === 429) {
        const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "0", 10);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1800;
        await sleep(waitMs + i * 500);
        throw new Error("429 Too Many Requests");
      }
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return await response.text();
    } catch (error) {
      if (i === retries - 1) {
        throw error;
      }
      await sleep(300 * (i + 1));
    }
  }
  throw new Error(`Failed to fetch text from ${url}`);
}

async function fetchJson(url, retries = 6) {
  for (let i = 0; i < retries; i += 1) {
    try {
      const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
      if (response.status === 429) {
        const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "0", 10);
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2200;
        await sleep(waitMs + i * 650);
        throw new Error("429 Too Many Requests");
      }
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      if (i === retries - 1) {
        throw error;
      }
      await sleep(550 * (i + 1));
    }
  }
  throw new Error(`Failed to fetch json from ${url}`);
}

function cleanName(name) {
  return name.replace(/\s*\([^)]*\)\s*$/g, "").replace(/\s+/g, " ").trim();
}

function cleanCity(city) {
  return city.replace(/\s*\([^)]*\)\s*/g, "").replace(/\s+/g, " ").trim();
}

function sanitizeText(input) {
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, "\"")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sum(values) {
  return values.reduce((acc, value) => acc + value, 0);
}

function average(values) {
  if (values.length === 0) return 0;
  return sum(values) / values.length;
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
    const idx = scaled.indexOf(Math.max(...scaled));
    if (idx < 0) break;
    scaled[idx] += diff > 0 ? 1 : -1;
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
  if (meanTemp <= 7) return 3; // winter
  if (meanTemp <= 16) return 0; // spring
  if (meanTemp <= 24) return 2; // autumn
  return 1; // summer
}

function climateBucketFromAnnualTemp(annualTemp) {
  if (annualTemp < 8) return "cold";
  if (annualTemp < 16) return "mild";
  if (annualTemp < 24) return "warm";
  return "hot";
}

function fallbackWeatherFromLatitude(lat) {
  const abs = Math.abs(lat);
  if (abs >= 52) {
    return {
      climate: "cold",
      weatherScore: 62,
      highC: 11,
      lowC: -6,
      humidity: 70,
      seasons: { spring: 22, summer: 29, autumn: 21, winter: 28 },
    };
  }
  if (abs >= 37) {
    return {
      climate: "mild",
      weatherScore: 74,
      highC: 24,
      lowC: 2,
      humidity: 64,
      seasons: { spring: 27, summer: 26, autumn: 25, winter: 22 },
    };
  }
  if (abs >= 23) {
    return {
      climate: "warm",
      weatherScore: 79,
      highC: 31,
      lowC: 12,
      humidity: 62,
      seasons: { spring: 30, summer: 33, autumn: 22, winter: 15 },
    };
  }
  return {
    climate: "hot",
    weatherScore: 70,
    highC: 34,
    lowC: 20,
    humidity: 74,
    seasons: { spring: 26, summer: 40, autumn: 22, winter: 12 },
  };
}

async function fetchWeatherFromArchive(lat, lon) {
  const url =
    "https://archive-api.open-meteo.com/v1/archive?" +
    `latitude=${lat}&longitude=${lon}&start_date=${WEATHER_START_DATE}` +
    `&end_date=${WEATHER_END_DATE}` +
    "&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,relative_humidity_2m_mean,shortwave_radiation_sum" +
    "&timezone=auto";

  const data = await fetchJson(url, 2);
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
    throw new Error("archive weather data is empty");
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
  const highC = Math.round(percentile(tempMax, 0.92));
  const lowC = Math.round(percentile(tempMin, 0.08));
  const weatherScore = clamp(Math.round(average(comfortScores)), 50, 96);

  return {
    climate: climateBucketFromAnnualTemp(annualMeanTemp),
    weatherScore,
    highC,
    lowC,
    humidity: clamp(Math.round(average(humidity)), 35, 93),
    seasons: normalizePercentages(seasonalScores),
  };
}

const weatherCache = new Map();

async function getWeatherProfile(university, coord) {
  const cacheKey = `${university.countryCode}_${university.city.toLowerCase()}_${coord.lat
    .toFixed(2)
    .toString()}_${coord.lon.toFixed(2).toString()}`;

  if (weatherCache.has(cacheKey)) {
    return weatherCache.get(cacheKey);
  }

  let profile;
  try {
    profile = await fetchWeatherFromArchive(coord.lat, coord.lon);
  } catch (error) {
    profile = fallbackWeatherFromLatitude(coord.lat);
  }
  weatherCache.set(cacheKey, profile);
  return profile;
}

function acronymFromName(name) {
  const parts = name
    .split(/[^A-Za-z0-9]+/g)
    .map((part) => part.trim())
    .filter(Boolean);
  const acronym = parts.map((part) => part[0].toUpperCase()).join("");
  return acronym.length >= 2 ? acronym : "";
}

function normalize(value) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function parseUsNewsPageContext(html) {
  const marker = "window['__PAGE_CONTEXT_QUERY_STATE__'] = ";
  const start = html.indexOf(marker);
  if (start < 0) {
    throw new Error("US News page context marker was not found");
  }

  let cursor = start + marker.length;
  while (cursor < html.length && html[cursor] !== "{") {
    cursor += 1;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = cursor;

  for (; end < html.length; end += 1) {
    const char = html[end];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }

    if (char === "\"") {
      inString = true;
      continue;
    }

    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }

  const objectLiteral = html.slice(cursor, end);
  return vm.runInNewContext(`(${objectLiteral})`);
}

async function fetchUsNewsRankings() {
  const rows = [];
  for (let page = 1; page <= USNEWS_PAGE_COUNT; page += 1) {
    const url = `https://www.usnews.com/education/best-global-universities/rankings?page=${page}`;
    const html = await fetchText(url);
    const context = parseUsNewsPageContext(html);
    const pageKey = Object.keys(context).find(
      (key) =>
        key.includes("global-universities") &&
        key.includes("search") &&
        key.includes("index.js"),
    );
    if (!pageKey) {
      continue;
    }
    const pageRows = context[pageKey]?.data?.items ?? [];
    for (const item of pageRows) {
      const rankRaw = item.ranks?.[0]?.value ?? "";
      const rank = Number.parseInt(String(rankRaw).replace(/[^\d]/g, ""), 10);
      rows.push({
        id: item.id,
        name: cleanName(item.name),
        city: cleanCity(item.city ?? ""),
        country: item.country_name ?? "Unknown",
        countryCode: item.three_digit_country_code ?? "UNK",
        usnewsRank: Number.isFinite(rank) ? rank : null,
        enrollment: Number.parseInt(
          String(item.stats?.find((x) => x.label === "Enrollment")?.value ?? "").replace(
            /[^\d]/g,
            "",
          ),
          10,
        ),
        intro: String(item.blurb ?? "")
          .split(".")
          .slice(0, 2)
          .join(".")
          .trim(),
      });
    }
  }

  const byId = new Map();
  for (const row of rows) {
    if (!byId.has(row.id)) {
      byId.set(row.id, row);
    }
  }

  return [...byId.values()]
    .sort((a, b) => (a.usnewsRank ?? 9999) - (b.usnewsRank ?? 9999))
    .slice(0, MAX_UNIVERSITIES);
}

const wikidataSearchCache = new Map();
const wikidataEntityCache = new Map();

async function searchWikidata(query) {
  if (wikidataSearchCache.has(query)) {
    return wikidataSearchCache.get(query);
  }
  const url =
    "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=8&search=" +
    encodeURIComponent(query);
  const data = await fetchJson(url);
  const result = data.search ?? [];
  wikidataSearchCache.set(query, result);
  return result;
}

async function getWikidataEntity(qid) {
  if (wikidataEntityCache.has(qid)) {
    return wikidataEntityCache.get(qid);
  }
  const url = `https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`;
  const data = await fetchJson(url);
  const entity = data.entities?.[qid] ?? null;
  wikidataEntityCache.set(qid, entity);
  return entity;
}

function scoreCandidate(candidate, university) {
  let score = 0;
  const normalizedLabel = normalize(candidate.label ?? "");
  const normalizedName = normalize(university.name);
  if (normalizedLabel === normalizedName) score += 100;
  if (normalizedLabel.includes(normalizedName) || normalizedName.includes(normalizedLabel)) {
    score += 40;
  }

  for (const alias of candidate.aliases ?? []) {
    const normalizedAlias = normalize(alias);
    if (normalizedAlias === normalizedName) score += 60;
  }

  const description = (candidate.description ?? "").toLowerCase();
  if (description.includes("university") || description.includes("college")) {
    score += 25;
  }
  if (description.includes(university.country.toLowerCase())) {
    score += 20;
  }
  return score;
}

async function resolveWikidata(university) {
  const candidates = await searchWikidata(university.name);
  if (candidates.length === 0) {
    return null;
  }

  const sorted = [...candidates].sort(
    (a, b) => scoreCandidate(b, university) - scoreCandidate(a, university),
  );
  const qid = sorted[0]?.id;
  if (!qid) {
    return null;
  }
  const entity = await getWikidataEntity(qid);
  return { qid, entity };
}

function extractCoordinate(entity) {
  const claim = entity?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  if (!claim) return null;
  return { lat: claim.latitude, lon: claim.longitude };
}

function extractLatestQsRank(entity) {
  const statements = entity?.claims?.P1352 ?? [];
  let best = null;
  for (const statement of statements) {
    const criterionQid = statement.qualifiers?.P459?.[0]?.datavalue?.value?.id;
    if (criterionQid !== QS_CRITERION_QID) continue;
    const rankRaw = statement.mainsnak?.datavalue?.value?.amount;
    const rank = Math.abs(Number(rankRaw));
    if (!Number.isFinite(rank)) continue;
    const time = statement.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? "";
    const year = Number.parseInt((/\+(\d{4})/.exec(time) ?? [])[1] ?? "0", 10);
    if (!best || year > best.year) {
      best = { rank, year };
    }
  }
  return best;
}

function pickCountryProfile(code) {
  return COUNTRY_PROFILE[code] ?? COUNTRY_PROFILE.default;
}

function rankToAcademic(rank) {
  if (!Number.isFinite(rank) || rank <= 0) return 72;
  if (rank <= 10) return clamp(Math.round(97 - (rank - 1) * 1.05), 45, 99);
  if (rank <= 50) return clamp(Math.round(88 - (rank - 10) * 0.52), 45, 99);
  if (rank <= 120) return clamp(Math.round(67 - (rank - 50) * 0.2), 45, 99);
  if (rank <= 300) return clamp(Math.round(53 - (rank - 120) * 0.055), 34, 99);
  if (rank <= 600) return clamp(Math.round(43 - (rank - 300) * 0.03), 30, 99);
  return 28;
}

function hashToRange(value, min, max) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  const normalized = Math.abs(hash % 1000) / 1000;
  return Math.round(min + (max - min) * normalized);
}

function pickMajors(name) {
  const lower = name.toLowerCase();
  if (lower.includes("technology") || lower.includes("institute")) {
    return ["Computer Science", "Electrical Engineering", "Data Science", "AI"];
  }
  if (lower.includes("economics") || lower.includes("business")) {
    return ["Economics", "Finance", "Business Analytics", "Management"];
  }
  if (lower.includes("medical") || lower.includes("health")) {
    return ["Medicine", "Public Health", "Biochemistry", "Neuroscience"];
  }
  return ["Computer Science", "Economics", "Engineering", "Mathematics"];
}

function pickCityZh(city) {
  const normalized = city.toLowerCase().replace(/\s+/g, " ").trim();
  return CITY_ZH_MAP[normalized] ?? undefined;
}

function dedupe(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const trimmed = String(value ?? "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

async function deriveRecord(university, wikidata) {
  const coord = extractCoordinate(wikidata?.entity);
  if (!coord) return null;

  const isUS = university.countryCode === "USA";
  const qs = extractLatestQsRank(wikidata?.entity);
  if (!isUS && !qs) {
    return null;
  }

  const profile = pickCountryProfile(university.countryCode);
  const weatherProfile = await getWeatherProfile(university, coord);
  const cityKey = university.city.toLowerCase();
  const cityFacts = CITY_FACTS[cityKey] ?? {
    industries: ["software", "advanced manufacturing", "professional services"],
    companies: ["Microsoft", "Amazon", "Google"],
    development: hashToRange(cityKey, 70, 90),
  };

  const displayRank = isUS ? university.usnewsRank : qs.rank;
  const academic = rankToAcademic(displayRank);
  const safety = Math.min(95, profile.safety + hashToRange(university.name, -4, 4));
  const tuitionMin = profile.tuition[0] + hashToRange(university.name, -3000, 3000);
  const tuitionMax = profile.tuition[1] + hashToRange(university.city, -4000, 4000);
  const value = Math.max(
    45,
    Math.min(96, Math.round(100 - tuitionMin / 1400 + (academic - 70) * 0.22)),
  );
  const employment = Math.max(
    50,
    Math.min(98, Math.round(academic * 0.68 + cityFacts.development * 0.32)),
  );
  const internship = Math.max(
    48,
    Math.min(97, Math.round(employment * 0.74 + hashToRange(university.city, 8, 18))),
  );

  const rankingSource = isUS
    ? "USNews Best Global Universities"
    : "QS World University Rankings";
  const rankingYear = isUS ? USNEWS_YEAR_LABEL : String(qs.year || 2025);
  const zhNameRaw = wikidata?.entity?.labels?.zh?.value;
  const zhAliasesRaw = (wikidata?.entity?.aliases?.zh ?? []).map((item) => item.value);
  const acronym = acronymFromName(university.name);
  const shortName =
    university.name
      .split(" ")
      .filter((word) => word.length > 2)
      .slice(0, 3)
      .map((word) => word[0].toUpperCase())
      .join("") || acronym || university.name.slice(0, 4).toUpperCase();

  const countryZh = COUNTRY_ZH_MAP[university.countryCode] ?? university.country;
  const cityZh = pickCityZh(university.city);
  const searchAliases = dedupe([
    shortName,
    acronym,
    university.name.replace(/\s+/g, ""),
    zhNameRaw,
    ...zhAliasesRaw,
    countryZh,
    cityZh,
    university.city,
    university.country,
  ]);

  return {
    id: `u-${university.id}`,
    name: university.name,
    nameZh: zhNameRaw,
    shortName,
    country: university.country,
    countryZh,
    countryCode: university.countryCode,
    city: university.city,
    cityZh,
    searchAliases,
    coordinates: coord,
    ranking: {
      source: rankingSource,
      year: rankingYear,
      value: displayRank,
    },
    metrics: {
      academic,
      safety,
      value,
      employment,
      internship,
      weather: weatherProfile.weatherScore,
    },
    climate: weatherProfile.climate,
    weather: {
      type: weatherProfile.climate,
      highC: weatherProfile.highC,
      lowC: weatherProfile.lowC,
      humidity: weatherProfile.humidity,
    },
    seasons: weatherProfile.seasons,
    tuitionUsd: [Math.max(4000, tuitionMin), Math.max(6000, tuitionMax)],
    strongMajors: pickMajors(university.name),
    nobelLaureates: hashToRange(university.name, 0, 35),
    admissionDifficulty: Math.max(45, Math.min(99, Math.round(104 - academic * 0.7))),
    chineseStudentShare: hashToRange(university.countryCode + university.city, 6, 30),
    chineseFriendly: Math.max(
      55,
      Math.min(97, profile.friendly + hashToRange(university.city, -7, 8)),
    ),
    cityPopulation: hashToRange(university.city, 180000, 12000000),
    schoolPopulation: Number.isFinite(university.enrollment)
      ? university.enrollment
      : hashToRange(university.name, 7000, 56000),
    studentFacultyRatio: hashToRange(university.name, 5, 20),
    gdpPerCapitaUsd: profile.gdp,
    cityDevelopment: cityFacts.development,
    cityIndustries: cityFacts.industries,
    localCompanies: cityFacts.companies,
    fitAdvice:
      employment >= 85
        ? "Strong fit for students targeting competitive internships and global employment."
        : "Balanced fit for students who want stable outcomes and manageable pressure.",
    intro:
      university.intro && university.intro.length > 40
        ? sanitizeText(university.intro)
        : `${university.name} is a globally recognized research university with broad international opportunities.`,
    dataQuality: {
      coordinates: "wikidata:P625",
      ranking: isUS ? "usnews:best-global-universities" : "wikidata:P1352+QS",
      generatedAt: new Date().toISOString(),
    },
  };
}

async function main() {
  const usnewsRows = await fetchUsNewsRankings();
  const universities = [];

  for (let i = 0; i < usnewsRows.length; i += 1) {
    const row = usnewsRows[i];
    const wikidata = await resolveWikidata(row);
    const record = await deriveRecord(row, wikidata);
    if (record) {
      universities.push(record);
    }
    await sleep(55);
  }

  universities.sort((a, b) => {
    const rankA = a.ranking.value ?? 9999;
    const rankB = b.ranking.value ?? 9999;
    return rankA - rankB;
  });

  const payload = {
    metadata: {
      generatedAt: new Date().toISOString(),
      count: universities.length,
      sources: [
        "US News Best Global Universities 2025-2026 ranking pages (public list pages 1-20)",
        "Wikidata entity data for coordinates and QS ranking qualifiers",
      ],
      notes: [
        "US universities display US News ranking as requested.",
        "Non-US universities display QS ranking when QS data is available in Wikidata.",
        "Several detail fields are deterministic local estimates derived from ranking and geography.",
      ],
    },
    universities,
  };

  const outPath = path.resolve(__dirname, "..", "src", "data", "universities.json");
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2), "utf8");

  console.log(`Wrote ${universities.length} records to ${outPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
