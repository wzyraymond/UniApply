import matchingConfigJson from "../config/algorithms/matching.json" with { type: "json" };
import type { StudentProfile } from "../types/profile";
import type { ClimateBucket, UniversityRecord } from "../types/university";

export type MatchBand = "reach" | "match" | "safety" | "risky";

export type StudentScoreBreakdown = {
  academic: number | null;
  background: number | null;
  majorFit: number | null;
  finalScore: number | null;
  isReady: boolean;
  missingInputs: string[];
  components: {
    gpa: number | null;
    english: number | null;
    standardized: number | null;
    courseRigor: number | null;
    rankPercentile: number | null;
    activity: number | null;
    award: number | null;
    research: number | null;
  };
};

export type MatchPenalties = {
  country: number;
  climate: number;
  budget: number;
  safety: number;
};

export type UniversityMatchResult = {
  universityId: string;
  matchScore: number;
  band: MatchBand;
  studentScore: number;
  schoolDifficulty: number;
  bandDifficulty: number;
  difficultyDelta: number;
  penalties: MatchPenalties;
  reasons: string[];
};

export type MatchBundle = {
  breakdown: StudentScoreBreakdown;
  results: UniversityMatchResult[];
};

type MatchingConfig = {
  levelScores: number[];
  studentScoreWeights: {
    academic: number;
    background: number;
    majorFit: number;
  };
  academicComponentWeights: {
    gpa: number;
    english: number;
    standardized: number;
    courseRigor: number;
  };
  backgroundComponentWeights: {
    activity: number;
    award: number;
    research: number;
  };
  penaltyMultipliers: {
    difficultyGap: number;
    country: number;
    climate: number;
    budget: number;
    safety: number;
  };
  penaltyScales: {
    climateDistanceStep: number;
    budgetOverRatioToPenalty: number;
    budgetPenaltyMax: number;
    countryPenaltyGlobal: number;
    countryPenaltyLocal: number;
    safetyBaseTarget: number;
    safetyPriorityFactor: number;
    safetyGapDivisor: number;
    safetyPenaltyMax: number;
  };
  bandDifficultyOffsets: {
    safetyMax: number;
    matchMax: number;
    reachMax: number;
  };
  bandRankingLift: {
    top10: number;
    top30: number;
    top50: number;
    top100: number;
  };
  bandThresholds: {
    safetyMin: number;
    matchMin: number;
    reachMin: number;
  };
};

const MATCHING_CONFIG = matchingConfigJson as MatchingConfig;
const LEVEL_SCORES = MATCHING_CONFIG.levelScores;
const CLIMATE_ORDER: ClimateBucket[] = ["cold", "mild", "warm", "hot"];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function weightedAverage(
  entries: Array<{ value: number | null; weight: number }>,
  fallback: number,
): number {
  let weighted = 0;
  let weightSum = 0;
  entries.forEach((entry) => {
    if (entry.value === null) return;
    weighted += entry.value * entry.weight;
    weightSum += entry.weight;
  });
  if (weightSum <= 0) return fallback;
  return weighted / weightSum;
}

function weightedAverageOrNull(
  entries: Array<{ value: number | null; weight: number }>,
): number | null {
  let weighted = 0;
  let weightSum = 0;
  entries.forEach((entry) => {
    if (entry.value === null) return;
    weighted += entry.value * entry.weight;
    weightSum += entry.weight;
  });
  if (weightSum <= 0) return null;
  return weighted / weightSum;
}

function normalizeGpa(profile: StudentProfile): number | null {
  if (profile.gpa === null || profile.gpaScale === null || profile.gpaScale <= 0) return null;
  return clamp((profile.gpa / profile.gpaScale) * 100, 0, 100);
}

function normalizeRankPercent(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  // Percentile is "smaller is better", convert to score where larger is better.
  return clamp(100 - value, 0, 100);
}

function normalizeEnglish(profile: StudentProfile): number | null {
  if (profile.englishExam === "none" || profile.englishScore === null) return null;
  if (profile.englishExam === "toefl") return clamp((profile.englishScore / 120) * 100, 0, 100);
  if (profile.englishExam === "ielts") return clamp((profile.englishScore / 9) * 100, 0, 100);
  return clamp((profile.englishScore / 160) * 100, 0, 100);
}

function normalizeEnglishSubscores(profile: StudentProfile): number | null {
  const values = [
    profile.englishSubscores.listening,
    profile.englishSubscores.reading,
    profile.englishSubscores.speaking,
    profile.englishSubscores.writing,
  ].filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  if (values.length === 0) return null;
  return clamp(values.reduce((sum, value) => sum + value, 0) / values.length, 0, 100);
}

function normalizeStandardized(profile: StudentProfile): number | null {
  if (profile.sat !== null) return clamp(((profile.sat - 400) / 1200) * 100, 0, 100);
  if (profile.act !== null) return clamp((profile.act / 36) * 100, 0, 100);
  return null;
}

function courseSignal(profile: StudentProfile): number | null {
  const parts = [
    profile.courseRigor,
    profile.honorsCount,
    profile.apCount,
    profile.ibCount,
    profile.aLevelCount,
  ].filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  if (parts.length === 0) return null;

  const normalizedByCount = clamp(
    ((profile.apCount ?? 0) * 1.2 +
      (profile.ibCount ?? 0) * 1.5 +
      (profile.aLevelCount ?? 0) * 1.4 +
      (profile.honorsCount ?? 0) * 0.8) *
      3.1,
    0,
    100,
  );
  const normalizedByManual =
    profile.courseRigor !== null ? clamp((profile.courseRigor / 20) * 100, 0, 100) : null;

  return weightedAverage(
    [
      { value: normalizedByManual, weight: 0.65 },
      { value: normalizedByCount, weight: 0.35 },
    ],
    normalizedByCount,
  );
}

function levelToScore(level: number): number {
  const safe = clamp(Math.round(level), 0, LEVEL_SCORES.length - 1);
  return LEVEL_SCORES[safe];
}

function activityFromItems(profile: StudentProfile): number | null {
  if (profile.activities.length === 0) return null;
  const scored = profile.activities.map((item) => {
    const role = clamp(item.roleLevel, 0, 4) / 4;
    const impact = clamp(item.impactLevel, 0, 4) / 4;
    const hours = item.hours === null ? 0.4 : clamp(item.hours / 220, 0, 1);
    return clamp(42 + role * 24 + impact * 25 + hours * 9, 0, 100);
  });
  const top = scored.sort((a, b) => b - a).slice(0, 6);
  return top.reduce((sum, score) => sum + score, 0) / top.length;
}

function awardFromItems(profile: StudentProfile): number | null {
  if (profile.awards.length === 0) return null;
  const scored = profile.awards.map((item) => {
    const level = clamp(item.level, 0, 4) / 4;
    const weight = clamp(item.weight, 0, 4) / 4;
    return clamp(38 + level * 34 + weight * 28, 0, 100);
  });
  const top = scored.sort((a, b) => b - a).slice(0, 6);
  return top.reduce((sum, score) => sum + score, 0) / top.length;
}

function researchFromItems(profile: StudentProfile): number | null {
  if (profile.researchItems.length === 0) return null;
  const scored = profile.researchItems.map((item) => {
    const level = clamp(item.level, 0, 4) / 4;
    return clamp(45 + level * 45, 0, 100);
  });
  const top = scored.sort((a, b) => b - a).slice(0, 6);
  return top.reduce((sum, score) => sum + score, 0) / top.length;
}

function deriveMajorKeywords(input: string): string[] {
  const normalized = input.toLowerCase().trim();
  if (!normalized) return [];

  const keywords = new Set<string>();
  normalized
    .split(/[\s,，。;；/]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .forEach((token) => keywords.add(token));

  const synonymMap: Array<{ needle: string; additions: string[] }> = [
    { needle: "计算机", additions: ["computer", "cs", "software", "ai", "data"] },
    { needle: "computer", additions: ["computer", "cs", "software", "ai", "data"] },
    { needle: "商", additions: ["business", "finance", "economics", "management"] },
    { needle: "finance", additions: ["business", "finance", "economics"] },
    { needle: "经济", additions: ["economics", "finance", "business"] },
    { needle: "engineering", additions: ["engineering", "mechanical", "electrical"] },
    { needle: "工程", additions: ["engineering", "mechanical", "electrical"] },
    { needle: "数学", additions: ["math", "mathematics", "statistics"] },
    { needle: "math", additions: ["math", "mathematics", "statistics"] },
    { needle: "医学", additions: ["medicine", "health", "biomedical"] },
    { needle: "medicine", additions: ["medicine", "health", "biomedical"] },
    { needle: "law", additions: ["law", "legal"] },
    { needle: "法", additions: ["law", "legal"] },
  ];

  synonymMap.forEach((item) => {
    if (normalized.includes(item.needle)) {
      item.additions.forEach((addition) => keywords.add(addition));
    }
  });

  return [...keywords];
}

function majorAwardAlignmentBonus(profile: StudentProfile, keywords: string[]): number {
  if (profile.awards.length === 0) return 0;
  const corpus = profile.awards.map((award) => `${award.subject} ${award.name}`.toLowerCase()).join(" ");
  const hit = keywords.some((keyword) => corpus.includes(keyword));
  if (!hit) return 0;
  return 6 + clamp(profile.awards.length, 0, 5) * 1.2;
}

function majorResearchAlignmentBonus(profile: StudentProfile, keywords: string[]): number {
  if (profile.researchItems.length === 0) return 0;
  const corpus = profile.researchItems
    .map((item) => `${item.type} ${item.name}`.toLowerCase())
    .join(" ");
  const hit = keywords.some((keyword) => corpus.includes(keyword));
  if (!hit) return 0;
  return 5 + clamp(profile.researchItems.length, 0, 5) * 1.0;
}

function computeMajorFit(profile: StudentProfile, university: UniversityRecord): number {
  const desired = profile.intendedMajor.trim();
  if (!desired) return 66;

  const keywords = deriveMajorKeywords(desired);
  const majorCorpus = university.strongMajors.join(" ").toLowerCase();
  const exactHit = keywords.some((keyword) => majorCorpus.includes(keyword));
  const fuzzyHit = university.strongMajors.some((major) => {
    const normalizedMajor = major.toLowerCase();
    return (
      desired.toLowerCase().includes(normalizedMajor) ||
      normalizedMajor.includes(desired.toLowerCase())
    );
  });

  let base = 52;
  if (exactHit) base = 88;
  else if (fuzzyHit) base = 76;

  const bonus =
    majorAwardAlignmentBonus(profile, keywords) +
    majorResearchAlignmentBonus(profile, keywords);
  return clamp(Math.round(base + bonus), 35, 98);
}

function climateMismatchPenalty(
  preference: StudentProfile["climatePreference"],
  actual: ClimateBucket,
): number {
  if (preference === "any" || preference === actual) return 0;
  const preferenceIndex = CLIMATE_ORDER.indexOf(preference);
  const actualIndex = CLIMATE_ORDER.indexOf(actual);
  const distance = Math.abs(preferenceIndex - actualIndex);
  return distance * MATCHING_CONFIG.penaltyScales.climateDistanceStep;
}

function budgetPenalty(profile: StudentProfile, university: UniversityRecord): number {
  if (profile.annualBudgetUsd === null || profile.annualBudgetUsd <= 0) return 0;
  const tuitionMid = (university.tuitionUsd[0] + university.tuitionUsd[1]) / 2;
  if (tuitionMid <= profile.annualBudgetUsd) return 0;
  const overRatio = (tuitionMid - profile.annualBudgetUsd) / profile.annualBudgetUsd;
  return clamp(
    overRatio * MATCHING_CONFIG.penaltyScales.budgetOverRatioToPenalty,
    0,
    MATCHING_CONFIG.penaltyScales.budgetPenaltyMax,
  );
}

function safetyPenalty(profile: StudentProfile, university: UniversityRecord): number {
  const targetSafety =
    MATCHING_CONFIG.penaltyScales.safetyBaseTarget +
    profile.safetyPriority * MATCHING_CONFIG.penaltyScales.safetyPriorityFactor;
  const gap = Math.max(0, targetSafety - university.metrics.safety);
  return clamp(
    gap / MATCHING_CONFIG.penaltyScales.safetyGapDivisor,
    0,
    MATCHING_CONFIG.penaltyScales.safetyPenaltyMax,
  );
}

function normalizeCountryToken(value: string): string {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "");
}

function resolvePreferredCountryCodes(
  intendedCountries: string[],
  universities: UniversityRecord[],
): Set<string> {
  const aliases = new Map<string, string>();
  universities.forEach((university) => {
    const code = String(university.countryCode ?? "").toUpperCase().trim();
    if (!code) return;
    aliases.set(code, code);
    const country = normalizeCountryToken(university.country);
    const countryZh = normalizeCountryToken(university.countryZh ?? "");
    if (country) aliases.set(country, code);
    if (countryZh) aliases.set(countryZh, code);
  });

  const resolved = new Set<string>();
  intendedCountries.forEach((item) => {
    const raw = String(item ?? "").trim();
    if (!raw) return;
    const directCode = raw.toUpperCase();
    if (aliases.has(directCode)) {
      resolved.add(aliases.get(directCode) as string);
      return;
    }
    const normalized = normalizeCountryToken(raw);
    if (aliases.has(normalized)) {
      resolved.add(aliases.get(normalized) as string);
    }
  });
  return resolved;
}

function classifyBand(studentScore: number, bandDifficulty: number): MatchBand {
  const delta = bandDifficulty - studentScore;
  if (delta <= MATCHING_CONFIG.bandDifficultyOffsets.safetyMax) return "safety";
  if (delta <= MATCHING_CONFIG.bandDifficultyOffsets.matchMax) return "match";
  if (delta <= MATCHING_CONFIG.bandDifficultyOffsets.reachMax) return "reach";
  return "risky";
}

export function buildReasons(
  university: UniversityRecord,
  breakdown: StudentScoreBreakdown,
  penalties: MatchPenalties,
  matchScore: number,
  band: MatchBand,
): string[] {
  const reasons: string[] = [];
  const baseScore = breakdown.finalScore ?? 0;

  if (breakdown.components.gpa !== null) {
    const diff = Math.abs(baseScore - university.admissionDifficulty);
    if (diff <= 10) {
      reasons.push(
        `你的学术基础与 ${university.shortName} 的录取难度接近，匹配度较高。`,
      );
    } else if (breakdown.components.gpa < 70) {
      reasons.push("当前 GPA 标准化分偏低，建议优先提升学术竞争力。");
    }
  }

  if (breakdown.components.english !== null && breakdown.components.english < 70) {
    reasons.push("语言成绩在竞争中偏弱，建议优先提升语言分数。");
  }

  if ((breakdown.majorFit ?? 0) >= 82) {
    reasons.push(`你的意向专业与该校强势专业契合度较高（${breakdown.majorFit}分）。`);
  } else if ((breakdown.majorFit ?? 100) <= 60) {
    reasons.push("该校强势专业与当前意向专业存在一定偏差。");
  }

  if (penalties.country > 0) reasons.push("该校不在你的意向国家中，国家偏好产生了扣分。");
  if (penalties.climate > 0) reasons.push("气候偏好与该校所在地区不一致，已产生扣分。");
  if (penalties.budget > 0) reasons.push("学费超过预算区间，匹配度已进行预算惩罚。");
  if (penalties.safety > 0) reasons.push("你的安全优先级高于该校安全表现，已产生扣分。");

  if (reasons.length === 0) {
    reasons.push(
      `综合算法判定为${
        band === "safety" ? "保底" : band === "match" ? "匹配" : band === "reach" ? "冲刺" : "高风险"
      }，当前匹配度 ${matchScore}。`,
    );
  }

  return reasons.slice(0, 6);
}

function rankingLift(rank: number | null): number {
  if (rank === null || !Number.isFinite(rank) || rank <= 0) return 0;
  if (rank <= 10) return MATCHING_CONFIG.bandRankingLift.top10;
  if (rank <= 30) return MATCHING_CONFIG.bandRankingLift.top30;
  if (rank <= 50) return MATCHING_CONFIG.bandRankingLift.top50;
  if (rank <= 100) return MATCHING_CONFIG.bandRankingLift.top100;
  return 0;
}

function usaRankingDifficulty(rank: number | null): number | null {
  if (rank === null || !Number.isFinite(rank) || rank <= 0) return null;
  if (rank <= 5) return 99;
  if (rank <= 10) return 97;
  if (rank <= 20) return 95;
  if (rank <= 30) return 93;
  if (rank <= 50) return 90;
  if (rank <= 80) return 86;
  if (rank <= 120) return 82;
  if (rank <= 180) return 78;
  if (rank <= 220) return 74;
  return 70;
}

function effectiveBandDifficulty(university: UniversityRecord): number {
  if (university.countryCode === "USA") {
    const rankingDifficulty = usaRankingDifficulty(university.ranking.value);
    return clamp(
      Math.max(university.admissionDifficulty, rankingDifficulty ?? university.admissionDifficulty),
      0,
      110,
    );
  }
  return clamp(university.admissionDifficulty + rankingLift(university.ranking.value), 0, 110);
}

function buildBandReasons(
  breakdown: StudentScoreBreakdown,
  penalties: MatchPenalties,
  matchScore: number,
  band: MatchBand,
  difficultyDelta: number,
): string[] {
  const reasons: string[] = [];
  const { safetyMax, matchMax, reachMax } = MATCHING_CONFIG.bandDifficultyOffsets;

  if (difficultyDelta <= safetyMax) {
    reasons.push("该校录取难度明显低于你当前画像，适合作为保底校。");
  } else if (difficultyDelta <= matchMax) {
    reasons.push("该校录取难度与当前画像接近，属于相对稳妥的匹配校。");
  } else if (difficultyDelta <= reachMax) {
    reasons.push("该校录取难度高于你当前画像一档，适合作为冲刺目标。");
  } else {
    reasons.push("该校录取难度显著高于你当前画像，属于高风险目标。");
  }

  if (breakdown.components.gpa !== null && breakdown.components.gpa < 70) {
    reasons.push("当前 GPA 标准化分偏低，建议优先补强学术竞争力。");
  }

  if (breakdown.components.english !== null && breakdown.components.english < 70) {
    reasons.push("语言成绩在竞争中偏弱，建议优先提高语言分数。");
  }

  if ((breakdown.majorFit ?? 0) >= 82) {
    reasons.push(`你的意向专业与该校强势专业契合度较高（${breakdown.majorFit} 分）。`);
  } else if ((breakdown.majorFit ?? 100) <= 60) {
    reasons.push("该校强势专业与当前意向专业存在一定偏差。");
  }

  if (penalties.country > 0) reasons.push("该校不在你的意向国家中，国家偏好产生了扣分。");
  if (penalties.climate > 0) reasons.push("气候偏好与该校所在地不一致，已产生扣分。");
  if (penalties.budget > 0) reasons.push("学费超过预算区间，匹配度已进行预算惩罚。");
  if (penalties.safety > 0) reasons.push("你的安全优先级高于该校安全表现，已产生扣分。");

  if (reasons.length === 0) {
    reasons.push(
      `综合算法判定为${
        band === "safety" ? "保底" : band === "match" ? "匹配" : band === "reach" ? "冲刺" : "高风险"
      }，当前匹配度 ${matchScore}。`,
    );
  }

  return reasons.slice(0, 6);
}

function profileReadiness(profile: StudentProfile): { ready: boolean; missing: string[] } {
  const missing: string[] = [];
  const hasMajor = profile.intendedMajor.trim().length > 0;
  const hasAcademicEvidence =
    normalizeGpa(profile) !== null ||
    normalizeEnglish(profile) !== null ||
    normalizeEnglishSubscores(profile) !== null ||
    normalizeStandardized(profile) !== null;

  if (!hasAcademicEvidence) missing.push("至少填写 GPA/语言/标化 中的一项");
  if (!hasMajor) missing.push("填写意向专业");

  return {
    ready: hasAcademicEvidence && hasMajor,
    missing,
  };
}

export function computeStudentScore(profile: StudentProfile): StudentScoreBreakdown {
  const readiness = profileReadiness(profile);

  const gpa = normalizeGpa(profile);
  const englishMain = normalizeEnglish(profile);
  const englishSubs = normalizeEnglishSubscores(profile);
  const english = weightedAverageOrNull([
    { value: englishMain, weight: 0.75 },
    { value: englishSubs, weight: 0.25 },
  ]);
  const standardized = normalizeStandardized(profile);
  const rigor = courseSignal(profile);
  const gradeRank = normalizeRankPercent(profile.gradeRankPercent);
  const classRank = normalizeRankPercent(profile.classRankPercent);
  const rankPercentile = weightedAverageOrNull([
    { value: gradeRank, weight: 0.55 },
    { value: classRank, weight: 0.45 },
  ]);

  const activityFromList = activityFromItems(profile);
  const awardFromList = awardFromItems(profile);
  const researchFromList = researchFromItems(profile);

  const activity =
    activityFromList ??
    (profile.activityLevel > 0 ? levelToScore(profile.activityLevel) : null);
  const award =
    awardFromList ??
    (profile.awardLevel > 0 ? levelToScore(profile.awardLevel) : null);
  const research =
    researchFromList ??
    (profile.researchLevel > 0 ? levelToScore(profile.researchLevel) : null);

  const academic = weightedAverageOrNull([
    { value: gpa, weight: MATCHING_CONFIG.academicComponentWeights.gpa },
    { value: english, weight: MATCHING_CONFIG.academicComponentWeights.english },
    { value: standardized, weight: MATCHING_CONFIG.academicComponentWeights.standardized },
    { value: rigor, weight: MATCHING_CONFIG.academicComponentWeights.courseRigor },
    { value: rankPercentile, weight: 0.18 },
  ]);

  const background = weightedAverageOrNull([
    { value: activity, weight: MATCHING_CONFIG.backgroundComponentWeights.activity },
    { value: award, weight: MATCHING_CONFIG.backgroundComponentWeights.award },
    { value: research, weight: MATCHING_CONFIG.backgroundComponentWeights.research },
  ]);

  const baselineMajorFit = profile.intendedMajor.trim() ? 66 : null;
  const academicForScore = academic ?? 60;
  const backgroundForScore = background ?? 60;
  const majorForScore = baselineMajorFit ?? 60;

  const finalScore = readiness.ready
    ? clamp(
        Math.round(
          academicForScore * MATCHING_CONFIG.studentScoreWeights.academic +
            backgroundForScore * MATCHING_CONFIG.studentScoreWeights.background +
            majorForScore * MATCHING_CONFIG.studentScoreWeights.majorFit,
        ),
        0,
        100,
      )
    : null;

  return {
    academic: academic === null ? null : Math.round(academic),
    background: background === null ? null : Math.round(background),
    majorFit: baselineMajorFit,
    finalScore,
    isReady: readiness.ready,
    missingInputs: readiness.missing,
    components: {
      gpa: gpa === null ? null : Math.round(gpa),
      english: english === null ? null : Math.round(english),
      standardized: standardized === null ? null : Math.round(standardized),
      courseRigor: rigor === null ? null : Math.round(rigor),
      rankPercentile: rankPercentile === null ? null : Math.round(rankPercentile),
      activity: activity === null ? null : Math.round(activity),
      award: award === null ? null : Math.round(award),
      research: research === null ? null : Math.round(research),
    },
  };
}

export function evaluateUniversityMatch(
  university: UniversityRecord,
  profile: StudentProfile,
  baseline: StudentScoreBreakdown,
  preferredCountryCodes: Set<string>,
): UniversityMatchResult {
  const majorFit = computeMajorFit(profile, university);
  const baseAcademic = baseline.academic ?? 60;
  const baseBackground = baseline.background ?? 60;

  const studentScore = clamp(
    Math.round(
      baseAcademic * MATCHING_CONFIG.studentScoreWeights.academic +
        baseBackground * MATCHING_CONFIG.studentScoreWeights.background +
        majorFit * MATCHING_CONFIG.studentScoreWeights.majorFit,
    ),
    0,
    100,
  );

  const penalties: MatchPenalties = {
    country:
      preferredCountryCodes.size === 0 || preferredCountryCodes.has(university.countryCode)
        ? 0
        : profile.employmentGoal === "local"
          ? MATCHING_CONFIG.penaltyScales.countryPenaltyLocal
          : MATCHING_CONFIG.penaltyScales.countryPenaltyGlobal,
    climate: climateMismatchPenalty(profile.climatePreference, university.climate),
    budget: budgetPenalty(profile, university),
    safety: safetyPenalty(profile, university),
  };

  const bandDifficulty = effectiveBandDifficulty(university);
  const difficultyDelta = Math.round(bandDifficulty - studentScore);
  const gap = Math.abs(studentScore - bandDifficulty);
  const linearGapPenalty = Math.min(gap, 12) * MATCHING_CONFIG.penaltyMultipliers.difficultyGap;
  const extraGapPenalty =
    gap > 12
      ? Math.pow(gap - 12, 1.15) * MATCHING_CONFIG.penaltyMultipliers.difficultyGap * 1.35
      : 0;
  const raw =
    100 -
    linearGapPenalty -
    extraGapPenalty -
    penalties.country * MATCHING_CONFIG.penaltyMultipliers.country -
    penalties.climate * MATCHING_CONFIG.penaltyMultipliers.climate -
    penalties.budget * MATCHING_CONFIG.penaltyMultipliers.budget -
    penalties.safety * MATCHING_CONFIG.penaltyMultipliers.safety;

  const matchScore = Math.round(clamp(raw, 0, 100));
  const band = classifyBand(studentScore, bandDifficulty);
  const reasons = buildBandReasons(
    { ...baseline, majorFit, finalScore: studentScore },
    penalties,
    matchScore,
    band,
    difficultyDelta,
  );

  return {
    universityId: university.id,
    matchScore,
    band,
    studentScore,
    schoolDifficulty: university.admissionDifficulty,
    bandDifficulty,
    difficultyDelta,
    penalties,
    reasons,
  };
}

export function buildMatchBundle(
  universities: UniversityRecord[],
  profile: StudentProfile,
): MatchBundle {
  const baseline = computeStudentScore(profile);
  if (!baseline.isReady) {
    return { breakdown: baseline, results: [] };
  }

  const preferredCountryCodes = resolvePreferredCountryCodes(
    profile.intendedCountries,
    universities,
  );
  const scopedUniversities =
    preferredCountryCodes.size > 0
      ? universities.filter((university) => preferredCountryCodes.has(university.countryCode))
      : universities;

  const results = scopedUniversities
    .map((university) =>
      evaluateUniversityMatch(university, profile, baseline, preferredCountryCodes),
    )
    .sort((a, b) => b.matchScore - a.matchScore);

  return { breakdown: baseline, results };
}
