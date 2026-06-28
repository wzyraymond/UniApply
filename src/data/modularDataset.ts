import metadataJson from "./modular/metadata.json";
import coreJson from "./modular/schools/core.json";
import qsRankingJson from "./modular/rankings/qs.json";
import usnewsRankingJson from "./modular/rankings/usnews.json";
import academicMetricJson from "./modular/metrics/academic.json";
import safetyMetricJson from "./modular/metrics/safety.json";
import valueMetricJson from "./modular/metrics/value.json";
import employmentMetricJson from "./modular/metrics/employment.json";
import internshipMetricJson from "./modular/metrics/internship.json";
import weatherMetricJson from "./modular/metrics/weather.json";
import type { MetricSet, RankingInfo, UniversityDataset, UniversityRecord } from "../types/university";

type RankingEntry = {
  rank: number | null;
  year: string | null;
};

type RankingFile = {
  meta?: {
    source?: string;
    updatedAt?: string;
  };
  rankings?: Record<string, RankingEntry>;
};

type MetricFile = {
  metric?: string;
  updatedAt?: string;
  scores?: Record<string, number>;
};

type SchoolCoreRecord = Omit<UniversityRecord, "ranking" | "metrics">;

type DatasetMetadata = {
  generatedAt: string;
  count: number;
  sources: string[];
  notes: string[];
};

const DEFAULT_RANKING: RankingInfo = {
  source: "Unknown",
  year: "",
  value: null,
};

const DEFAULT_METRICS: MetricSet = {
  academic: 60,
  safety: 60,
  value: 60,
  employment: 60,
  internship: 60,
  weather: 60,
};

const metadata = metadataJson as DatasetMetadata;
const schoolCoreRecords = coreJson as SchoolCoreRecord[];
const usnewsRankings = usnewsRankingJson as RankingFile;
const qsRankings = qsRankingJson as RankingFile;
const academicMetric = academicMetricJson as MetricFile;
const safetyMetric = safetyMetricJson as MetricFile;
const valueMetric = valueMetricJson as MetricFile;
const employmentMetric = employmentMetricJson as MetricFile;
const internshipMetric = internshipMetricJson as MetricFile;
const weatherMetric = weatherMetricJson as MetricFile;

const metricFiles = {
  academic: academicMetric,
  safety: safetyMetric,
  value: valueMetric,
  employment: employmentMetric,
  internship: internshipMetric,
  weather: weatherMetric,
} as const;

function pickRanking(universityId: string, countryCode: string): RankingInfo {
  const preferred = countryCode === "USA" ? usnewsRankings : qsRankings;
  const selected = preferred.rankings?.[universityId] ?? null;

  if (!selected || selected.rank === null) return DEFAULT_RANKING;

  const source = preferred.meta?.source ?? DEFAULT_RANKING.source;

  return {
    source,
    year: selected.year ?? "",
    value: selected.rank,
  };
}

function metricValue(metricFile: MetricFile, universityId: string, fallback: number): number {
  const value = metricFile.scores?.[universityId];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return fallback;
}

function buildMetrics(universityId: string): MetricSet {
  return {
    academic: metricValue(metricFiles.academic, universityId, DEFAULT_METRICS.academic),
    safety: metricValue(metricFiles.safety, universityId, DEFAULT_METRICS.safety),
    value: metricValue(metricFiles.value, universityId, DEFAULT_METRICS.value),
    employment: metricValue(metricFiles.employment, universityId, DEFAULT_METRICS.employment),
    internship: metricValue(metricFiles.internship, universityId, DEFAULT_METRICS.internship),
    weather: metricValue(metricFiles.weather, universityId, DEFAULT_METRICS.weather),
  };
}

function buildUniversityRecord(core: SchoolCoreRecord): UniversityRecord {
  return {
    ...core,
    ranking: pickRanking(core.id, core.countryCode),
    metrics: buildMetrics(core.id),
  };
}

const universities = schoolCoreRecords.map(buildUniversityRecord);

export const universityDataset: UniversityDataset = {
  metadata: {
    generatedAt: metadata.generatedAt,
    count: universities.length,
    sources: metadata.sources,
    notes: metadata.notes,
  },
  universities,
};
