import overallScoreConfig from "./algorithms/overall-score.json" with { type: "json" };

type LegacyCompatibleOverallConfig = {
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
};

const config = overallScoreConfig as LegacyCompatibleOverallConfig;

export const SCORE_WEIGHTS = config.weights;

export function rankToScore(rank: number | null): number {
  if (!rank || rank <= 0) {
    return config.rankToScore.defaultWhenMissing;
  }
  const converted =
    config.rankToScore.logBaseOffset -
    Math.log(rank + 1) * config.rankToScore.logMultiplier;
  return Math.round(
    Math.max(
      config.rankToScore.minimum,
      Math.min(config.rankToScore.maximum, converted),
    ),
  );
}
