import dayjs from "dayjs";
import type { ApplicationSchoolRecord } from "../types/application";
import type {
  AiAssessmentResult,
  AiCalendarResult,
  AiSchoolFitResult,
  AiSettings,
  AiTaskRequest,
} from "../types/ai";
import type { StudentProfile } from "../types/profile";
import type { UniversityRecord } from "../types/university";
import type { StudentScoreBreakdown, UniversityMatchResult } from "./matching";

const AI_SETTINGS_STORAGE_KEY = "wua.ai.settings.v1";

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: false,
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  analysisModel: "gpt-4.1-mini",
  researchModel: "gpt-4.1-mini",
  localAssistantEnabled: true,
  networkResearchEnabled: true,
  externalWebAccess: true,
  requestTimeoutMs: 45000,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

export function sanitizeAiSettings(raw: unknown): AiSettings {
  const source = raw && typeof raw === "object" ? (raw as Partial<AiSettings>) : {};
  return {
    enabled: Boolean(source.enabled),
    baseUrl: sanitizeString(source.baseUrl, DEFAULT_AI_SETTINGS.baseUrl) || DEFAULT_AI_SETTINGS.baseUrl,
    apiKey: typeof source.apiKey === "string" ? source.apiKey : "",
    analysisModel:
      sanitizeString(source.analysisModel, DEFAULT_AI_SETTINGS.analysisModel) ||
      DEFAULT_AI_SETTINGS.analysisModel,
    researchModel:
      sanitizeString(source.researchModel, DEFAULT_AI_SETTINGS.researchModel) ||
      DEFAULT_AI_SETTINGS.researchModel,
    localAssistantEnabled:
      source.localAssistantEnabled === undefined
        ? DEFAULT_AI_SETTINGS.localAssistantEnabled
        : Boolean(source.localAssistantEnabled),
    networkResearchEnabled:
      source.networkResearchEnabled === undefined
        ? DEFAULT_AI_SETTINGS.networkResearchEnabled
        : Boolean(source.networkResearchEnabled),
    externalWebAccess:
      source.externalWebAccess === undefined
        ? DEFAULT_AI_SETTINGS.externalWebAccess
        : Boolean(source.externalWebAccess),
    requestTimeoutMs: clamp(
      Number.isFinite(source.requestTimeoutMs)
        ? Number(source.requestTimeoutMs)
        : DEFAULT_AI_SETTINGS.requestTimeoutMs,
      10000,
      180000,
    ),
  };
}

export function readBrowserAiSettings(): AiSettings {
  if (typeof window === "undefined") return { ...DEFAULT_AI_SETTINGS };
  try {
    const raw = window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    return sanitizeAiSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function writeBrowserAiSettings(settings: AiSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeAiSettings(settings)));
}

function compactLines(values: Array<string | null | undefined>, fallback = "未填写"): string {
  const lines = values
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  return lines.length > 0 ? lines.join(" | ") : fallback;
}

function summarizeProfile(profile: StudentProfile): string {
  const activities = profile.activities
    .slice(0, 6)
    .map(
      (item) =>
        `${item.name}(${item.type}, 职位${item.roleLevel}/4, 影响${item.impactLevel}/4, ${item.hours ?? 0}h)`,
    );
  const awards = profile.awards
    .slice(0, 6)
    .map((item) => `${item.name}(${item.subject || "未填学科"}, 级别${item.level}/4, 含金量${item.weight}/4)`);
  const research = profile.researchItems
    .slice(0, 6)
    .map((item) => `${item.name}(${item.type}, 强度${item.level}/4)`);

  return [
    `GPA: ${profile.gpa ?? "--"} / ${profile.gpaScale ?? "--"}`,
    `语言: ${profile.englishExam} ${profile.englishScore ?? "--"} | SAT ${profile.sat ?? "--"} | ACT ${profile.act ?? "--"}`,
    `专业方向: ${profile.intendedMajor || "未填"}`,
    `目标国家: ${profile.intendedCountries.join(", ") || "不限"}`,
    `预算: ${profile.annualBudgetUsd ?? "--"} USD/年`,
    `气候偏好: ${profile.climatePreference}`,
    `就业目标: ${profile.employmentGoal} | 城市偏好: ${profile.cityPreference}`,
    `课程: Honors ${profile.honorsCount ?? "--"} | AP ${profile.apCount ?? "--"} | IB ${profile.ibCount ?? "--"} | A-Level ${profile.aLevelCount ?? "--"} | 课程难度 ${profile.courseRigor ?? "--"}`,
    `排名百分位: 年级 ${profile.gradeRankPercent ?? "--"} | 班级 ${profile.classRankPercent ?? "--"}`,
    `活动: ${compactLines(activities)}`,
    `奖项: ${compactLines(awards)}`,
    `科研/实习/夏校: ${compactLines(research)}`,
  ].join("\n");
}

function summarizeBreakdown(breakdown: StudentScoreBreakdown): string {
  return [
    `综合竞争力S: ${breakdown.finalScore ?? "--"}`,
    `学术分: ${breakdown.academic ?? "--"} | 背景分: ${breakdown.background ?? "--"} | 专业基线: ${breakdown.majorFit ?? "--"}`,
    `GPA ${breakdown.components.gpa ?? "--"} | 语言 ${breakdown.components.english ?? "--"} | 标化 ${breakdown.components.standardized ?? "--"} | 课程难度 ${breakdown.components.courseRigor ?? "--"} | 排名 ${breakdown.components.rankPercentile ?? "--"}`,
    `活动 ${breakdown.components.activity ?? "--"} | 奖项 ${breakdown.components.award ?? "--"} | 科研 ${breakdown.components.research ?? "--"}`,
    `是否满足计算条件: ${breakdown.isReady ? "是" : "否"}`,
  ].join("\n");
}

function summarizeSchool(university: UniversityRecord, match: UniversityMatchResult | null): string {
  return [
    `学校: ${university.nameZh ?? university.name}`,
    `国家城市: ${university.countryZh ?? university.country} / ${university.cityZh ?? university.city}`,
    `排名: ${university.ranking.value ?? "暂无"} (${university.ranking.source || "未知来源"})`,
    `综合维度: 学术 ${university.metrics.academic} | 安全 ${university.metrics.safety} | 性价比 ${university.metrics.value} | 就业 ${university.metrics.employment} | 实习 ${university.metrics.internship} | 天气 ${university.metrics.weather}`,
    `录取难度: ${university.admissionDifficulty} | 学费: ${university.tuitionUsd[0]}-${university.tuitionUsd[1]} USD`,
    `优势专业: ${university.strongMajors.join(", ") || "未填"}`,
    `城市产业: ${university.cityIndustries.join(", ") || "未填"}`,
    `本地就业企业: ${university.localCompanies.join(", ") || "未填"}`,
    `本地建议: ${university.fitAdvice}`,
    `学校简介: ${university.intro}`,
    match
      ? `本地匹配结果: 匹配度 ${match.matchScore} | 分层 ${match.band} | 学生分 ${match.studentScore} | 分层难度 ${match.bandDifficulty} | 难度差 ${match.difficultyDelta}`
      : "本地匹配结果: 暂无",
  ].join("\n");
}

function summarizeRecommendations(
  schools: Array<{ university: UniversityRecord; match: UniversityMatchResult }>,
): string {
  if (schools.length === 0) return "暂无推荐学校。";
  return schools
    .slice(0, 12)
    .map(
      ({ university, match }, index) =>
        `${index + 1}. ${university.nameZh ?? university.name} | ${match.band} | 匹配度 ${match.matchScore} | 难度 ${match.bandDifficulty} | 理由 ${match.reasons.slice(0, 2).join(" / ")}`,
    )
    .join("\n");
}

function summarizeApplications(
  applications: ApplicationSchoolRecord[],
  byId: Map<string, UniversityRecord>,
): string {
  if (applications.length === 0) return "暂无申请学校。";
  return applications
    .map((item, index) => {
      const university = byId.get(item.schoolId);
      const schoolName = university ? university.nameZh ?? university.name : item.schoolId;
      return `${index + 1}. ${schoolName} | ${item.channel} | 截止 ${item.deadlineDate ?? "未填"} | 放榜 ${item.decisionDate ?? "未填"} | 状态 ${item.status}`;
    })
    .join("\n");
}

const mapFilterSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    query: { type: "string" },
    countryCode: { type: "string" },
    climate: {
      type: "string",
      enum: ["all", "cold", "mild", "warm", "hot"],
    },
    minScore: {
      type: ["integer", "null"],
      minimum: 45,
      maximum: 95,
    },
    reasons: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: ["summary", "query", "countryCode", "climate", "minScore", "reasons"],
} as const;

const schoolFitSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    verdict: {
      type: "string",
      enum: ["strong_fit", "conditional_fit", "stretch", "not_ideal"],
    },
    summary: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    concerns: { type: "array", items: { type: "string" } },
    budgetNote: { type: "string" },
    majorNote: { type: "string" },
    employmentNote: { type: "string" },
    nextStep: { type: "string" },
  },
  required: [
    "verdict",
    "summary",
    "strengths",
    "concerns",
    "budgetNote",
    "majorNote",
    "employmentNote",
    "nextStep",
  ],
} as const;

const assessmentSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    majorInterpretation: { type: "string" },
    shortlistStrategy: { type: "string" },
    weaknesses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          area: { type: "string" },
          impact: { type: "string", enum: ["high", "medium", "low"] },
          diagnosis: { type: "string" },
          next90Days: { type: "string" },
        },
        required: ["area", "impact", "diagnosis", "next90Days"],
      },
    },
    schoolPicks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          schoolId: { type: "string" },
          schoolName: { type: "string" },
          band: { type: "string", enum: ["reach", "match", "safety"] },
          reason: { type: "string" },
        },
        required: ["schoolId", "schoolName", "band", "reason"],
      },
    },
    nextActions: { type: "array", items: { type: "string" } },
    riskNotes: { type: "array", items: { type: "string" } },
  },
  required: [
    "summary",
    "majorInterpretation",
    "shortlistStrategy",
    "weaknesses",
    "schoolPicks",
    "nextActions",
    "riskNotes",
  ],
} as const;

const calendarSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    deadlineFindings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          applicationId: { type: "string" },
          schoolId: { type: "string" },
          schoolName: { type: "string" },
          channel: { type: "string" },
          deadlineDate: { type: ["string", "null"] },
          decisionDate: { type: ["string", "null"] },
          confidence: {
            type: "string",
            enum: ["official", "strong", "estimated", "not_found"],
          },
          note: { type: "string" },
          sourceTitle: { type: "string" },
          sourceUrl: { type: "string" },
          verifiedAt: { type: ["string", "null"] },
        },
        required: [
          "applicationId",
          "schoolId",
          "schoolName",
          "channel",
          "deadlineDate",
          "decisionDate",
          "confidence",
          "note",
          "sourceTitle",
          "sourceUrl",
          "verifiedAt",
        ],
      },
    },
    weeklyPlan: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          weekOf: { type: "string" },
          priority: { type: "string", enum: ["high", "medium", "low"] },
          title: { type: "string" },
          detail: { type: "string" },
          schoolIds: { type: "array", items: { type: "string" } },
        },
        required: ["weekOf", "priority", "title", "detail", "schoolIds"],
      },
    },
    nextActions: { type: "array", items: { type: "string" } },
    riskNotes: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "deadlineFindings", "weeklyPlan", "nextActions", "riskNotes"],
} as const;

export function buildMapFilterTask(params: {
  request: string;
  countries: Array<{ code: string; label: string }>;
}): AiTaskRequest {
  const countryText = params.countries.map((item) => `${item.code}:${item.label}`).join(", ");
  return {
    kind: "map-filters",
    schemaName: "uniapply_map_filters",
    schema: mapFilterSchema,
    useWebSearch: false,
    instructions: [
      "你是 UniApply 的地图选校助手。",
      "你只能把用户自然语言需求转成当前软件已有的筛选条件，不要发明不存在的字段。",
      "countryCode 只能从给定国家列表里选；如果用户没有明确写国家，就返回 all。climate 只能返回 all/cold/mild/warm/hot。",
      "query 用于保留用户最核心的专业或偏好短语，minScore 只有在用户明显表达排名/质量要求时再提高。",
      "reasons 用简洁中文解释为什么这样映射。",
    ].join("\n"),
    input: [
      `用户需求：${params.request}`,
      `可用国家：${countryText}`,
      "输出必须是 JSON。",
    ].join("\n"),
  };
}

export function buildSchoolFitTask(params: {
  profile: StudentProfile;
  university: UniversityRecord;
  match: UniversityMatchResult | null;
}): AiTaskRequest {
  return {
    kind: "school-fit",
    schemaName: "uniapply_school_fit",
    schema: schoolFitSchema,
    useWebSearch: false,
    instructions: [
      "你是 UniApply 的学校适配解读助手。",
      "只能使用输入里的本地数据，不要补充联网事实，不要臆测学校官网信息。",
      "输出要把分数、预算、地理、就业、专业匹配翻译成用户能直接读懂的话。",
      "如果信息不足，要明确写成条件性判断。",
    ].join("\n"),
    input: [`学生画像：\n${summarizeProfile(params.profile)}`, `学校数据：\n${summarizeSchool(params.university, params.match)}`].join("\n\n"),
  };
}

export function buildAssessmentTask(params: {
  profile: StudentProfile;
  breakdown: StudentScoreBreakdown;
  recommendations: Array<{ university: UniversityRecord; match: UniversityMatchResult }>;
}): AiTaskRequest {
  return {
    kind: "assessment",
    schemaName: "uniapply_assessment",
    schema: assessmentSchema,
    useWebSearch: false,
    instructions: [
      "你是 UniApply 的背景评估与选校策略助手。",
      "只能根据输入中的本地成绩、背景、偏好和本地算法结果给建议，不要联网，也不要虚构院校事实。",
      "你要完成四件事：",
      "1. 用用户能看懂的话解释当前画像。",
      "2. 诊断未来 3 个月最影响选校结果的短板，并给优先级。",
      "3. 给出冲刺/匹配/保底的组合建议。",
      "4. 从给定推荐池里挑出最值得先看的学校。",
      "schoolPicks 里的 schoolId 必须来自输入推荐池。",
    ].join("\n"),
    input: [
      `今天日期：${dayjs().format("YYYY-MM-DD")}`,
      `学生画像：\n${summarizeProfile(params.profile)}`,
      `本地算法拆解：\n${summarizeBreakdown(params.breakdown)}`,
      `本地推荐池（最多前12所）：\n${summarizeRecommendations(params.recommendations)}`,
    ].join("\n\n"),
  };
}

export function buildCalendarTask(params: {
  applications: ApplicationSchoolRecord[];
  byId: Map<string, UniversityRecord>;
}): AiTaskRequest {
  return {
    kind: "calendar",
    schemaName: "uniapply_calendar_research",
    schema: calendarSchema,
    useWebSearch: true,
    userLocation: {
      type: "approximate",
      city: "Shanghai",
      region: "Shanghai",
      country: "CN",
      timezone: "Asia/Shanghai",
    },
    instructions: [
      "你是 UniApply 的联网研究型申请日历助手。",
      "任务分两部分：",
      "1. 优先搜索学校官方 admissions / application 页面或 UCAS 官方页面，补全各校当前申请通道对应的 deadline 和可能的 decision 时间。",
      "2. 基于这些日期生成一个可执行的周计划，覆盖文书、推荐信、提交和跟进。",
      "输出要求：",
      "- deadlineDate / decisionDate / verifiedAt 必须使用 YYYY-MM-DD；查不到就返回 null。",
      "- confidence 只有 official / strong / estimated / not_found。",
      "- sourceTitle 和 sourceUrl 必须尽量来自你真正参考的页面；如果没有可靠来源，不要伪造。",
      "- note 要简短说明判断依据，例如 official admissions page / UCAS page / source unclear。",
      "- weeklyPlan 只给最关键、最可执行的任务。",
    ].join("\n"),
    input: [
      `今天日期：${dayjs().format("YYYY-MM-DD")}`,
      `当前申请清单：\n${summarizeApplications(params.applications, params.byId)}`,
    ].join("\n\n"),
  };
}

export function verdictLabel(value: AiSchoolFitResult["verdict"]): string {
  if (value === "strong_fit") return "很适合";
  if (value === "conditional_fit") return "有条件适合";
  if (value === "stretch") return "偏冲刺";
  return "暂不理想";
}

export function impactLabel(value: AiAssessmentResult["weaknesses"][number]["impact"]): string {
  if (value === "high") return "高影响";
  if (value === "medium") return "中影响";
  return "低影响";
}

export function confidenceLabel(value: AiCalendarResult["deadlineFindings"][number]["confidence"]): string {
  if (value === "official") return "官方";
  if (value === "strong") return "较强";
  if (value === "estimated") return "估计";
  return "未确认";
}

export function validateIsoDateOrNull(value: string | null): string | null {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).isValid() ? value : null;
}
