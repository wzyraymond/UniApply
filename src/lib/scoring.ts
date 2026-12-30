import overallScoreConfig from "../config/algorithms/overall-score.json" with { type: "json" };
import type { ScoreDimension, UniversityRecord } from "../types/university";

type OverallScoreConfig = {
  rankToScore: {
    defaultWhenMissing: number;
    logBaseOffset: number;
    logMultiplier: number;
    minimum: number;
    maximum: number;
  };
  weights: {
    rank: number;
    safety: number;
    value: number;
    employment: number;
    internship: number;
  };
  calibration: {
    baseOffset: number;
    neutralScore: number;
    stretch: number;
    minimum: number;
    maximum: number;
  };
};

const config = overallScoreConfig as OverallScoreConfig;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function rankToScore(rank: number | null): number {
  if (!rank || rank <= 0) {
    return config.rankToScore.defaultWhenMissing;
  }

  const converted =
    config.rankToScore.logBaseOffset -
    Math.log(rank + 1) * config.rankToScore.logMultiplier;

  return Math.round(
    clamp(converted, config.rankToScore.minimum, config.rankToScore.maximum),
  );
}

export function computeOverallScore(university: UniversityRecord): number {
  const rankComponent = rankToScore(university.ranking.value) * config.weights.rank;
  const safetyComponent = university.metrics.safety * config.weights.safety;
  const valueComponent = university.metrics.value * config.weights.value;
  const employmentComponent = university.metrics.employment * config.weights.employment;
  const internshipComponent = university.metrics.internship * config.weights.internship;

  const rawScore =
    rankComponent +
    safetyComponent +
    valueComponent +
    employmentComponent +
    internshipComponent;

  const calibrated =
    config.calibration.baseOffset +
    (rawScore - config.calibration.neutralScore) * config.calibration.stretch;

  return Math.round(
    clamp(calibrated, config.calibration.minimum, config.calibration.maximum),
  );
}

export function scoreOfDimension(
  university: UniversityRecord,
  dimension: ScoreDimension,
): number {
  if (dimension === "overall") {
    return computeOverallScore(university);
  }
  return university.metrics[dimension];
}

export function scoreToColor(score: number): string {
  if (score >= 90) return "#0f7f43";
  if (score >= 80) return "#d7b72a";
  if (score >= 70) return "#d67f26";
  if (score >= 60) return "#c84a3f";
  return "#315a8f";
}

export function scoreToLabel(score: number): string {
  if (score >= 90) return "极强推荐";
  if (score >= 80) return "推荐";
  if (score >= 70) return "中等";
  if (score >= 60) return "一般";
  return "谨慎选择";
}

