import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveProjectRoot() {
  const candidates = [
    path.resolve(__dirname, ".."),
    path.resolve(__dirname, "..", ".."),
    path.resolve(path.dirname(process.execPath), ".."),
    path.resolve(path.dirname(process.execPath), "..", ".."),
  ];

  const seen = new Set();
  for (const initial of candidates) {
    let current = initial;
    while (current && !seen.has(current)) {
      seen.add(current);
      const datasetPath = path.join(current, "src", "data", "universities.json");
      const overallPath = path.join(current, "src", "config", "algorithms", "overall-score.json");
      if ((await pathExists(datasetPath)) && (await pathExists(overallPath))) {
        return current;
      }
      const parent = path.dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  throw new Error("未能定位项目根目录，无法找到 src/data/universities.json。");
}

const ROOT = await resolveProjectRoot();
const LEGACY_DATASET_PATH = path.join(ROOT, "src", "data", "universities.json");
const MODULAR_ROOT = path.join(ROOT, "src", "data", "modular");
const METADATA_PATH = path.join(MODULAR_ROOT, "metadata.json");
const CORE_PATH = path.join(MODULAR_ROOT, "schools", "core.json");
const USNEWS_PATH = path.join(MODULAR_ROOT, "rankings", "usnews.json");
const QS_PATH = path.join(MODULAR_ROOT, "rankings", "qs.json");
const METRIC_DIR = path.join(MODULAR_ROOT, "metrics");
const OVERALL_CONFIG_PATH = path.join(ROOT, "src", "config", "algorithms", "overall-score.json");
const MATCHING_CONFIG_PATH = path.join(ROOT, "src", "config", "algorithms", "matching.json");
const METRIC_CONFIG_PATH = path.join(ROOT, "src", "config", "algorithms", "metric-scores.json");
const RELEASE_DIST_TARGETS = [
  path.join(ROOT, "release", "manual-win", "resources", "app", "dist"),
  path.join(ROOT, "release", "win-unpacked", "resources", "app", "dist"),
];
const DIST_DIR = path.join(ROOT, "dist");

const METRIC_KEYS = ["academic", "safety", "value", "employment", "internship", "weather"];

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

function asNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function getValueByPath(source, fieldPath) {
  return String(fieldPath ?? "")
    .split(".")
    .filter(Boolean)
    .reduce((current, part) => (current && typeof current === "object" ? current[part] : undefined), source);
}

function rankToScore(rank, params) {
  if (!rank || rank <= 0) return params.defaultWhenMissing ?? 60;
  const converted = params.logBaseOffset - Math.log(rank + 1) * params.logMultiplier;
  return Math.round(clamp(converted, params.minimum, params.maximum));
}

function weatherComfortScore(university) {
  const high = asNumber(university?.weather?.highC);
  const low = asNumber(university?.weather?.lowC);
  const humidity = asNumber(university?.weather?.humidity);
  if (high === null || low === null || humidity === null) return 60;
  const mean = (high + low) / 2;
  let score = 100;
  score -= Math.abs(mean - 19) * 2;
  score -= Math.max(0, high - 33) * 1.2;
  score -= Math.max(0, -low - 8) * 1.1;
  score -= Math.abs(humidity - 60) * 0.25;
  return Math.round(clamp(score, 45, 95));
}

function derivedFields(university, overallConfig) {
  const tuition = ensureArray(university.tuitionUsd).map((item) =>
    typeof item === "number" && Number.isFinite(item) ? item : 0,
  );
  const tuitionMidUsd =
    tuition.length >= 2 ? Math.round((Math.max(0, tuition[0]) + Math.max(0, tuition[1])) / 2) : 0;
  return {
    tuitionMidUsd,
    companiesCount: ensureArray(university.localCompanies).length,
    industriesCount: ensureArray(university.cityIndustries).length,
    majorCount: ensureArray(university.strongMajors).length,
    weatherComfort: weatherComfortScore(university),
    rankScore: rankToScore(asNumber(university?.ranking?.value), overallConfig.rankToScore),
  };
}

function applyTransform(transform, rawValue, params, university, overallConfig) {
  const fallback = params?.defaultWhenMissing ?? 60;
  switch (transform) {
    case "pass_through": {
      const numeric = asNumber(rawValue);
      return numeric === null ? fallback : clamp(numeric, 0, 100);
    }
    case "linear": {
      const numeric = asNumber(rawValue);
      if (numeric === null) return fallback;
      const inputMin = params.min ?? 0;
      const inputMax = params.max ?? 100;
      const outputMin = params.minimum ?? 0;
      const outputMax = params.maximum ?? 100;
      if (inputMax === inputMin) return clamp(outputMax, 0, 100);
      const ratio = clamp((numeric - inputMin) / (inputMax - inputMin), 0, 1);
      return outputMin + (outputMax - outputMin) * ratio;
    }
    case "inverse_linear": {
      const numeric = asNumber(rawValue);
      if (numeric === null) return fallback;
      const best = params.best ?? 0;
      const worst = params.worst ?? 100;
      const outputMin = params.minimum ?? 0;
      const outputMax = params.maximum ?? 100;
      if (worst === best) return clamp(outputMax, 0, 100);
      const ratio = clamp((numeric - best) / (worst - best), 0, 1);
      return outputMax - (outputMax - outputMin) * ratio;
    }
    case "log_scale": {
      const numeric = asNumber(rawValue);
      if (numeric === null || numeric <= 0) return fallback;
      const max = params.max ?? 100;
      const outputMin = params.minimum ?? 0;
      const outputMax = params.maximum ?? 100;
      const normalized =
        Math.log(numeric + 1) / Math.log(Math.max(max, numeric, 1) + 1);
      return outputMin + (outputMax - outputMin) * clamp(normalized, 0, 1);
    }
    case "rank_score": {
      const numeric = asNumber(rawValue);
      return rankToScore(numeric, {
        defaultWhenMissing: params.defaultWhenMissing ?? 60,
        logBaseOffset: params.logBaseOffset ?? overallConfig.rankToScore.logBaseOffset,
        logMultiplier: params.logMultiplier ?? overallConfig.rankToScore.logMultiplier,
        minimum: params.minimum ?? overallConfig.rankToScore.minimum,
        maximum: params.maximum ?? overallConfig.rankToScore.maximum,
      });
    }
    default:
      return fallback;
  }
}

function computeMetricScore(university, metricDefinition, overallConfig) {
  const components = ensureArray(metricDefinition?.components);
  if (components.length === 0) return 60;
  const derived = derivedFields(university, overallConfig);
  let weightedTotal = 0;
  let totalWeight = 0;

  components.forEach((component) => {
    const weight = typeof component.weight === "number" ? component.weight : 0;
    if (!Number.isFinite(weight) || weight <= 0) return;
    const valueSource = component.field?.startsWith("derived.")
      ? derived
      : university;
    const fieldPath = component.field?.startsWith("derived.")
      ? component.field.slice("derived.".length)
      : component.field;
    const rawValue = getValueByPath(valueSource, fieldPath);
    const score = applyTransform(
      component.transform,
      rawValue,
      component.params ?? {},
      university,
      overallConfig,
    );
    weightedTotal += score * weight;
    totalWeight += weight;
  });

  if (totalWeight <= 0) return 60;
  const score = weightedTotal / totalWeight;
  return Math.round(
    clamp(score, metricDefinition.minimum ?? 0, metricDefinition.maximum ?? 100),
  );
}

function computeMetricsForUniversity(university, metricConfig, overallConfig) {
  const output = {};
  for (const key of METRIC_KEYS) {
    output[key] = computeMetricScore(
      university,
      metricConfig.metrics?.[key] ?? null,
      overallConfig,
    );
  }
  return output;
}

function computeOverallScore(university, overallConfig) {
  const rankComponent =
    rankToScore(asNumber(university?.ranking?.value), overallConfig.rankToScore) *
    overallConfig.weights.rank;
  const safetyComponent = (asNumber(university?.metrics?.safety) ?? 60) * overallConfig.weights.safety;
  const valueComponent = (asNumber(university?.metrics?.value) ?? 60) * overallConfig.weights.value;
  const employmentComponent =
    (asNumber(university?.metrics?.employment) ?? 60) * overallConfig.weights.employment;
  const internshipComponent =
    (asNumber(university?.metrics?.internship) ?? 60) * overallConfig.weights.internship;
  const rawScore =
    rankComponent +
    safetyComponent +
    valueComponent +
    employmentComponent +
    internshipComponent;
  const calibrated =
    overallConfig.calibration.baseOffset +
    (rawScore - overallConfig.calibration.neutralScore) * overallConfig.calibration.stretch;
  return Math.round(
    clamp(calibrated, overallConfig.calibration.minimum, overallConfig.calibration.maximum),
  );
}

async function loadJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function writeJson(filePath, payload) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function pickRankingBucket(university) {
  const source = String(university.ranking?.source ?? "").toLowerCase();
  if (source.includes("usnews") || source.includes("us news")) return "usnews";
  if (source.includes("qs")) return "qs";
  return university.countryCode === "USA" ? "usnews" : "qs";
}

async function splitLegacyDataset(dataset) {
  const universities = Array.isArray(dataset.universities) ? dataset.universities : [];
  const generatedAt = dataset.metadata?.generatedAt ?? new Date().toISOString();
  const core = [];
  const rankingStores = {
    usnews: {},
    qs: {},
  };
  const metricStores = Object.fromEntries(METRIC_KEYS.map((key) => [key, {}]));

  for (const university of universities) {
    const { ranking, metrics, ...corePart } = university;
    core.push(corePart);
    const rankingBucket = pickRankingBucket(university);
    rankingStores[rankingBucket][university.id] = {
      rank:
        typeof ranking?.value === "number" && Number.isFinite(ranking.value)
          ? ranking.value
          : null,
      year: typeof ranking?.year === "string" && ranking.year.trim() ? ranking.year.trim() : null,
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
    sources: Array.isArray(dataset.metadata?.sources) ? dataset.metadata.sources : [],
    notes: [
      ...(Array.isArray(dataset.metadata?.notes) ? dataset.metadata.notes : []),
      "Data has been normalized into modular files for easier maintenance.",
    ],
  };

  await writeJson(METADATA_PATH, metadataPayload);
  await writeJson(CORE_PATH, core);
  await writeJson(USNEWS_PATH, {
    meta: {
      source: "USNews National Universities (Undergraduate)",
      updatedAt: generatedAt,
    },
    rankings: rankingStores.usnews,
  });
  await writeJson(QS_PATH, {
    meta: {
      source: "QS World University Rankings",
      updatedAt: generatedAt,
    },
    rankings: rankingStores.qs,
  });
  for (const metricKey of METRIC_KEYS) {
    await writeJson(path.join(METRIC_DIR, `${metricKey}.json`), {
      metric: metricKey,
      updatedAt: generatedAt,
      scores: metricStores[metricKey],
    });
  }
}

async function readAlgorithmTexts() {
  const [metricScores, overallScore, matching] = await Promise.all([
    fs.readFile(METRIC_CONFIG_PATH, "utf8"),
    fs.readFile(OVERALL_CONFIG_PATH, "utf8"),
    fs.readFile(MATCHING_CONFIG_PATH, "utf8"),
  ]);
  return {
    metricScores,
    overallScore,
    matching,
  };
}

function parseConfigText(text, label) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} 不是合法 JSON：${error instanceof Error ? error.message : "未知错误"}`);
  }
}

async function buildInfo() {
  const info = {
    distAsset: null,
    distBuiltAt: null,
  };
  try {
    const files = await fs.readdir(path.join(DIST_DIR, "assets"));
    const asset = files.find((file) => /^index-.*\.js$/.test(file)) ?? null;
    if (asset) {
      const stat = await fs.stat(path.join(DIST_DIR, "assets", asset));
      info.distAsset = asset;
      info.distBuiltAt = stat.mtime.toISOString();
    }
  } catch {
    // ignore
  }
  return info;
}

async function loadEditorState() {
  const [dataset, algorithmTexts, info] = await Promise.all([
    loadJson(LEGACY_DATASET_PATH),
    readAlgorithmTexts(),
    buildInfo(),
  ]);
  return {
    metadata: dataset.metadata ?? {},
    universities: dataset.universities ?? [],
    algorithmTexts,
    buildInfo: info,
  };
}

async function previewSchoolMetrics(payload) {
  const algorithmTexts = await readAlgorithmTexts();
  const metricConfig = payload?.metricScoresText
    ? parseConfigText(payload.metricScoresText, "六维评分算法")
    : parseConfigText(algorithmTexts.metricScores, "六维评分算法");
  const overallConfig = payload?.overallScoreText
    ? parseConfigText(payload.overallScoreText, "综合评分算法")
    : parseConfigText(algorithmTexts.overallScore, "综合评分算法");
  const school = payload?.school;
  if (!school || typeof school !== "object") {
    throw new Error("预览失败：缺少学校草稿数据。");
  }
  const metrics = computeMetricsForUniversity(school, metricConfig, overallConfig);
  const overall = computeOverallScore({ ...school, metrics }, overallConfig);
  return { metrics, overall };
}

function updateDatasetNote(dataset, note) {
  const metadata = dataset.metadata ?? {};
  const notes = Array.isArray(metadata.notes) ? metadata.notes : [];
  metadata.notes = [...notes.filter((item) => item !== note), note];
  metadata.generatedAt = new Date().toISOString();
  dataset.metadata = metadata;
}

async function runBundledBuild() {
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
  };
  const logs = [];
  const run = (args) =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, {
        cwd: ROOT,
        env,
        windowsHide: true,
      });
      child.stdout.on("data", (chunk) => logs.push(String(chunk)));
      child.stderr.on("data", (chunk) => logs.push(String(chunk)));
      child.on("error", reject);
      child.on("exit", (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(new Error(`构建失败：exit code ${code}`));
      });
    });

  await run([path.join("node_modules", "vite", "bin", "vite.js"), "build"]);
  return logs.join("");
}

async function syncReleaseDist() {
  const results = [];
  for (const target of RELEASE_DIST_TARGETS) {
    try {
      await fs.rm(target, { recursive: true, force: true });
      await fs.cp(DIST_DIR, target, { recursive: true, force: true });
      results.push(target);
    } catch {
      // ignore missing release targets
    }
  }
  return results;
}

async function recomputeAndPersist({
  updatedUniversities = null,
  updatedAlgorithmTexts = null,
  writeAlgorithms = false,
}) {
  const dataset = await loadJson(LEGACY_DATASET_PATH);
  const universities = updatedUniversities ?? dataset.universities ?? [];
  const currentTexts = await readAlgorithmTexts();
  const mergedTexts = {
    ...currentTexts,
    ...(updatedAlgorithmTexts ?? {}),
  };
  const metricConfig = parseConfigText(mergedTexts.metricScores, "六维评分算法");
  const overallConfig = parseConfigText(mergedTexts.overallScore, "综合评分算法");

  const recomputedUniversities = universities.map((school) => {
    const metrics = computeMetricsForUniversity(school, metricConfig, overallConfig);
    return {
      ...school,
      metrics,
      dataQuality: {
        ...(school.dataQuality ?? {}),
        generatedAt: new Date().toISOString(),
        metrics: "editor-recompute",
      },
    };
  });

  dataset.universities = recomputedUniversities;
  updateDatasetNote(
    dataset,
    "Data editor recompute applied: school edits or algorithm edits trigger automatic metric regeneration.",
  );

  if (writeAlgorithms && updatedAlgorithmTexts) {
    await Promise.all([
      fs.writeFile(METRIC_CONFIG_PATH, mergedTexts.metricScores, "utf8"),
      fs.writeFile(OVERALL_CONFIG_PATH, mergedTexts.overallScore, "utf8"),
      fs.writeFile(MATCHING_CONFIG_PATH, mergedTexts.matching, "utf8"),
    ]);
  }

  await writeJson(LEGACY_DATASET_PATH, dataset);
  await splitLegacyDataset(dataset);
  const buildLog = await runBundledBuild();
  const syncedTargets = await syncReleaseDist();
  return {
    dataset,
    syncedTargets,
    buildLog,
  };
}

async function saveSchoolDraft(payload) {
  const school = payload?.school;
  if (!school || typeof school !== "object" || typeof school.id !== "string" || !school.id.trim()) {
    throw new Error("保存失败：学校草稿缺少有效 id。");
  }
  const dataset = await loadJson(LEGACY_DATASET_PATH);
  const universities = Array.isArray(dataset.universities) ? [...dataset.universities] : [];
  const index = universities.findIndex((item) => item.id === school.id);
  if (index < 0) {
    throw new Error(`保存失败：未找到学校 ${school.id}`);
  }
  universities[index] = school;
  const result = await recomputeAndPersist({ updatedUniversities: universities });
  return {
    savedSchoolId: school.id,
    syncedTargets: result.syncedTargets,
    buildLog: result.buildLog,
    state: await loadEditorState(),
  };
}

async function saveAlgorithmTexts(payload) {
  const metricScoresText = String(payload?.metricScoresText ?? "");
  const overallScoreText = String(payload?.overallScoreText ?? "");
  const matchingText = String(payload?.matchingText ?? "");
  parseConfigText(metricScoresText, "六维评分算法");
  parseConfigText(overallScoreText, "综合评分算法");
  parseConfigText(matchingText, "匹配算法");
  const result = await recomputeAndPersist({
    updatedAlgorithmTexts: {
      metricScores: metricScoresText,
      overallScore: overallScoreText,
      matching: matchingText,
    },
    writeAlgorithms: true,
  });
  return {
    syncedTargets: result.syncedTargets,
    buildLog: result.buildLog,
    state: await loadEditorState(),
  };
}

async function saveMetadataText(payload) {
  const metadataText = String(payload?.metadataText ?? "");
  const parsed = parseConfigText(metadataText, "数据集 metadata");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("数据集 metadata 必须是一个 JSON 对象。");
  }
  const dataset = await loadJson(LEGACY_DATASET_PATH);
  dataset.metadata = {
    ...parsed,
    count: Array.isArray(dataset.universities) ? dataset.universities.length : 0,
  };
  await writeJson(LEGACY_DATASET_PATH, dataset);
  await splitLegacyDataset(dataset);
  const buildLog = await runBundledBuild();
  const syncedTargets = await syncReleaseDist();
  return {
    syncedTargets,
    buildLog,
    state: await loadEditorState(),
  };
}

async function recomputeAllData() {
  const result = await recomputeAndPersist({});
  return {
    syncedTargets: result.syncedTargets,
    buildLog: result.buildLog,
    state: await loadEditorState(),
  };
}

export function registerEditorIpc(ipcMain) {
  ipcMain.handle("editor:load-state", async () => loadEditorState());
  ipcMain.handle("editor:preview-school", async (_event, payload) => previewSchoolMetrics(payload));
  ipcMain.handle("editor:save-school", async (_event, payload) => saveSchoolDraft(payload));
  ipcMain.handle("editor:save-metadata", async (_event, payload) => saveMetadataText(payload));
  ipcMain.handle("editor:save-algorithms", async (_event, payload) => saveAlgorithmTexts(payload));
  ipcMain.handle("editor:recompute-all", async () => recomputeAllData());
}
