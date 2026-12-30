import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildMatchBundle,
  computeStudentScore,
  evaluateUniversityMatch,
} from "../src/lib/matching.ts";
import { DEFAULT_STUDENT_PROFILE } from "../src/types/profile.ts";

function profile(overrides = {}) {
  return {
    ...structuredClone(DEFAULT_STUDENT_PROFILE),
    gpa: 3.9,
    gpaScale: 4.0,
    englishExam: "toefl",
    englishScore: 105,
    sat: 1500,
    intendedMajor: "Computer Science",
    ...overrides,
  };
}

function fakeUniversity(overrides = {}) {
  return {
    id: "test-uni",
    countryCode: "USA",
    climate: "temperate",
    tuitionUsd: [40000, 50000],
    strongMajors: ["Computer Science", "Mathematics"],
    admissionDifficulty: 80,
    ranking: { value: 50 },
    metrics: { safety: 85, value: 80, employment: 85, internship: 85 },
    ...overrides,
  };
}

test("computeStudentScore: empty profile is not ready and explains why", () => {
  const result = computeStudentScore(structuredClone(DEFAULT_STUDENT_PROFILE));
  assert.equal(result.isReady, false);
  assert.equal(result.finalScore, null);
  assert.ok(result.missingInputs.length >= 2);
});

test("computeStudentScore: strong profile scores high and in range", () => {
  const result = computeStudentScore(profile());
  assert.equal(result.isReady, true);
  assert.ok(result.finalScore >= 70 && result.finalScore <= 100);
});

test("computeStudentScore: stronger academics beat weaker academics", () => {
  const strong = computeStudentScore(profile());
  const weak = computeStudentScore(
    profile({ gpa: 3.0, englishScore: 80, sat: 1200 }),
  );
  assert.ok(strong.finalScore > weak.finalScore);
});

test("evaluateUniversityMatch: budget overrun creates a budget penalty", () => {
  const p = profile({ annualBudgetUsd: 20000 });
  const baseline = computeStudentScore(p);
  const result = evaluateUniversityMatch(fakeUniversity(), p, baseline, new Set());
  assert.ok(result.penalties.budget > 0);
  assert.ok(result.matchScore >= 0 && result.matchScore <= 100);
  assert.ok(["reach", "match", "safety", "risky"].includes(result.band));
});

test("evaluateUniversityMatch: no budget set means no budget penalty", () => {
  const p = profile();
  const baseline = computeStudentScore(p);
  const result = evaluateUniversityMatch(fakeUniversity(), p, baseline, new Set());
  assert.equal(result.penalties.budget, 0);
  assert.equal(result.penalties.country, 0);
});

test("buildMatchBundle: unready profile returns no results", () => {
  const bundle = buildMatchBundle(
    [fakeUniversity()],
    structuredClone(DEFAULT_STUDENT_PROFILE),
  );
  assert.equal(bundle.results.length, 0);
});

test("buildMatchBundle: results are sorted by match score descending", () => {
  const unis = [
    fakeUniversity({ id: "hard", admissionDifficulty: 105, ranking: { value: 3 } }),
    fakeUniversity({ id: "mid", admissionDifficulty: 80, ranking: { value: 50 } }),
    fakeUniversity({ id: "easy", admissionDifficulty: 40, ranking: { value: 400 } }),
  ];
  const bundle = buildMatchBundle(unis, profile());
  assert.equal(bundle.results.length, 3);
  const scores = bundle.results.map((r) => r.matchScore);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
});
