import assert from "node:assert/strict";
import { test } from "node:test";

import {
  computeOverallScore,
  rankToScore,
  scoreOfDimension,
  scoreToColor,
  scoreToLabel,
} from "../src/lib/scoring.ts";

function fakeUniversity({ rank = 50, metrics = {} } = {}) {
  return {
    ranking: { value: rank },
    metrics: {
      safety: 80,
      value: 80,
      employment: 80,
      internship: 80,
      ...metrics,
    },
  };
}

test("rankToScore: missing or invalid rank falls back to default", () => {
  assert.equal(rankToScore(null), 60);
  assert.equal(rankToScore(0), 60);
  assert.equal(rankToScore(-5), 60);
});

test("rankToScore: better rank scores higher, clamped to [0, 100]", () => {
  assert.ok(rankToScore(1) > rankToScore(50));
  assert.ok(rankToScore(50) > rankToScore(500));
  assert.ok(rankToScore(1) <= 100);
  assert.ok(rankToScore(100000) >= 0);
});

test("computeOverallScore: stays in [0, 100] and rewards stronger inputs", () => {
  const strong = computeOverallScore(fakeUniversity({ rank: 5 }));
  const weak = computeOverallScore(
    fakeUniversity({
      rank: 900,
      metrics: { safety: 30, value: 30, employment: 30, internship: 30 },
    }),
  );
  assert.ok(strong > weak);
  for (const score of [strong, weak]) {
    assert.ok(score >= 0 && score <= 100);
  }
});

test("scoreOfDimension: overall delegates, other dimensions read metrics", () => {
  const uni = fakeUniversity();
  assert.equal(scoreOfDimension(uni, "overall"), computeOverallScore(uni));
  assert.equal(scoreOfDimension(uni, "safety"), 80);
});

test("scoreToLabel / scoreToColor: thresholds are consistent", () => {
  assert.equal(scoreToLabel(95), "极强推荐");
  assert.equal(scoreToLabel(85), "推荐");
  assert.equal(scoreToLabel(50), "谨慎选择");
  assert.notEqual(scoreToColor(95), scoreToColor(50));
});
