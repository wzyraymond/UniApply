import dayjs from "dayjs";
import type {
  ApplicationCalendarEvent,
  ApplicationSchoolRecord,
  TimelineTask,
} from "../types/application";
import type { EssayRecord, EssayType, SubmissionLogRecord } from "../types/archive";
import type { StudentProfile } from "../types/profile";
import type { UniversityRecord } from "../types/university";

type UniversityMatch = {
  schoolId: string | null;
  schoolName: string;
  channel: ApplicationSchoolRecord["channel"] | null;
  confidence: number;
  mode: "structured" | "fuzzy" | "unknown";
  schoolToken?: string;
  channelToken?: string;
  typeToken?: string;
};

type Stage4Progress = {
  backgroundProgress: number;
  schoolSelectionProgress: number;
  essayCompletionRate: number;
  submissionRate: number;
  overallProgress: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toFileSafe(value: string): string {
  return String(value)
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function splitNameExt(fileName: string): { stem: string; ext: string } {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return { stem: fileName, ext: "" };
  }
  return {
    stem: fileName.slice(0, lastDot),
    ext: fileName.slice(lastDot),
  };
}

function normalizeToken(value: string): string {
  return normalizeForMatch(value).toUpperCase();
}

export const ESSAY_NAMING_GUIDE = {
  pattern: "学校简称_通道_文书类型_版本.后缀",
  examples: ["MIT_ED_Main_v1.docx", "UIUC_RD_Supp_v2.docx", "UCL_UCAS_PS_v1.pdf"],
};

export function inferEssayType(fileName: string): EssayType {
  const lower = fileName.toLowerCase();
  const mainZh = ["\u4e3b\u6587\u4e66", "\u4e2a\u4eba\u9648\u8ff0"];
  const suppZh = ["\u8865\u5145\u6587\u4e66", "\u9644\u52a0\u6587\u4e66"];
  if (
    lower.includes("commonapp") ||
    lower.includes("common app") ||
    lower.includes("personal statement") ||
    lower.includes("main essay") ||
    mainZh.some((token) => fileName.includes(token))
  ) {
    return "personal";
  }
  if (
    lower.includes("supplement") ||
    lower.includes("supp") ||
    lower.includes("why us") ||
    lower.includes("why school") ||
    suppZh.some((token) => fileName.includes(token))
  ) {
    return "supplemental";
  }
  return "other";
}

function universityKeywordScore(normalizedStem: string, university: UniversityRecord): number {
  const aliases = [
    university.name,
    university.nameZh ?? "",
    university.shortName,
    ...(university.searchAliases ?? []),
  ];
  let score = 0;
  const normalizedName = normalizeForMatch(university.name);
  const normalizedShort = normalizeForMatch(university.shortName);
  if (normalizedShort && normalizedStem.includes(normalizedShort)) {
    score += 9;
  }
  if (normalizedName && normalizedStem.includes(normalizedName)) {
    score += 12;
  }
  aliases.forEach((alias) => {
    const token = normalizeForMatch(alias);
    if (!token || token.length < 2) return;
    if (normalizedStem === token) {
      score += 16;
      return;
    }
    if (normalizedStem.includes(token)) {
      score += Math.min(10, Math.max(3, Math.floor(token.length / 2)));
    }
  });
  return score;
}

function parseChannelToken(token: string): ApplicationSchoolRecord["channel"] | null {
  const upper = token.toUpperCase();
  if (upper === "ED" || upper === "EA" || upper === "RD" || upper === "UCAS") {
    return upper;
  }
  return null;
}

export function parseTypeToken(token: string): EssayType | null {
  const lower = token.toLowerCase();
  if (["main", "ps", "personal", "personalstatement"].includes(lower)) return "personal";
  if (["supp", "supplement", "supplemental", "whyus", "whymajor"].includes(lower)) return "supplemental";
  if (["essay", "other"].includes(lower)) return "other";
  return null;
}

export function findUniversityByToken(
  token: string,
  universities: UniversityRecord[],
): UniversityRecord | null {
  const normalized = normalizeToken(token);
  if (!normalized) return null;

  for (const university of universities) {
    const candidates = [
      university.shortName,
      university.name,
      university.nameZh ?? "",
      ...(university.searchAliases ?? []),
    ];
    for (const candidate of candidates) {
      if (!candidate) continue;
      if (normalizeToken(candidate) === normalized) {
        return university;
      }
    }
  }
  return null;
}

export function parseStructuredEssayName(
  fileName: string,
  universities: UniversityRecord[],
): UniversityMatch | null {
  const { stem } = splitNameExt(fileName);
  const parts = stem.split(/[_\s-]+/).filter(Boolean);
  if (parts.length < 3) return null;

  const schoolToken = parts[0];
  const channelToken = parts[1];
  const typeToken = parts[2];
  const school = findUniversityByToken(schoolToken, universities);
  const channel = parseChannelToken(channelToken);
  const parsedType = parseTypeToken(typeToken);
  if (!school || !channel || !parsedType) return null;

  return {
    schoolId: school.id,
    schoolName: school.nameZh ?? school.name,
    channel,
    confidence: 100,
    mode: "structured",
    schoolToken,
    channelToken,
    typeToken,
  };
}

export function matchUniversityFromFileName(
  fileName: string,
  universities: UniversityRecord[],
  applications: ApplicationSchoolRecord[],
): UniversityMatch {
  const structured = parseStructuredEssayName(fileName, universities);
  if (structured) return structured;

  const { stem } = splitNameExt(fileName);
  const normalizedStem = normalizeForMatch(stem);
  const generalEssayLabel = "\u516c\u5171\u6587\u4e66";

  if (!normalizedStem) {
    return {
      schoolId: null,
      schoolName: generalEssayLabel,
      channel: null,
      confidence: 0,
      mode: "unknown",
    };
  }

  const ranked = universities
    .map((university) => ({
      university,
      score: universityKeywordScore(normalizedStem, university),
    }))
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];

  if (!best || best.score < 8) {
    return {
      schoolId: null,
      schoolName: generalEssayLabel,
      channel: null,
      confidence: best?.score ?? 0,
      mode: "unknown",
    };
  }

  const linkedApplication =
    applications.find((item) => item.schoolId === best.university.id) ?? null;
  return {
    schoolId: best.university.id,
    schoolName: best.university.nameZh ?? best.university.name,
    channel: linkedApplication?.channel ?? null,
    confidence: best.score,
    mode: "fuzzy",
  };
}

export function nextEssayVersion(
  essays: EssayRecord[],
  schoolId: string | null,
  essayType: EssayType,
): number {
  const maxVersion = essays
    .filter((item) => item.schoolId === schoolId && item.essayType === essayType)
    .reduce((acc, item) => Math.max(acc, item.version), 0);
  return maxVersion + 1;
}

export function buildEssayStoredFileName(params: {
  originalFileName: string;
  schoolName: string;
  channel: ApplicationSchoolRecord["channel"] | null;
  essayType: EssayType;
  version: number;
}): string {
  const { stem, ext } = splitNameExt(params.originalFileName);
  const cleanSchool = toFileSafe(params.schoolName || "\u516c\u5171\u6587\u4e66");
  const cleanChannel = toFileSafe(params.channel ?? "COMMON");
  const cleanType =
    params.essayType === "personal"
      ? "Main"
      : params.essayType === "supplemental"
        ? "Supp"
        : "Essay";
  const cleanStem = toFileSafe(stem) || "essay";
  return `${cleanSchool}_${cleanChannel}_${cleanType}_v${params.version}_${cleanStem}${ext || ".txt"}`;
}

export function calcBackgroundProgress(profile: StudentProfile): number {
  let done = 0;
  const total = 13;
  if (profile.gpa !== null) done += 1;
  if (profile.gpaScale !== null) done += 1;
  if (profile.englishExam !== "none" && profile.englishScore !== null) done += 1;
  if (profile.sat !== null || profile.act !== null) done += 1;
  if (profile.intendedMajor.trim()) done += 1;
  if (profile.intendedCountries.length > 0) done += 1;
  if (profile.annualBudgetUsd !== null) done += 1;
  if (profile.activities.length > 0) done += 1;
  if (profile.awards.length > 0) done += 1;
  if (profile.researchItems.length > 0) done += 1;
  if (profile.courses.length > 0 || profile.courseRigor !== null) done += 1;
  if (profile.gradeLevel !== null) done += 1;
  if (profile.schoolSystem !== "other") done += 1;
  return Math.round((done / total) * 100);
}

export function calcStage4Progress(
  profile: StudentProfile,
  applications: ApplicationSchoolRecord[],
  essays: EssayRecord[],
  submissions: SubmissionLogRecord[],
): Stage4Progress {
  const backgroundProgress = calcBackgroundProgress(profile);
  const applicationSchoolIds = [...new Set(applications.map((item) => item.schoolId))];
  const totalSchools = applicationSchoolIds.length;
  const schoolSelectionProgress = totalSchools > 0 ? 100 : 0;

  const essaySchools = new Set(
    essays
      .filter((item) => item.usedForApplication && item.schoolId)
      .map((item) => item.schoolId as string),
  );
  const essayCompletionRate =
    totalSchools > 0 ? Math.round((essaySchools.size / totalSchools) * 100) : 0;

  const submittedSchools = new Set(submissions.map((item) => item.schoolId));
  const submissionRate =
    totalSchools > 0 ? Math.round((submittedSchools.size / totalSchools) * 100) : 0;

  const overallProgress = Math.round(
    (backgroundProgress + schoolSelectionProgress + essayCompletionRate + submissionRate) / 4,
  );

  return {
    backgroundProgress,
    schoolSelectionProgress,
    essayCompletionRate,
    submissionRate,
    overallProgress: clamp(overallProgress, 0, 100),
  };
}

export function buildProfileOverviewText(profile: StudentProfile): string {
  return [
    `GPA: ${profile.gpa ?? "--"} / ${profile.gpaScale ?? "--"}`,
    `English: ${profile.englishExam} ${profile.englishScore ?? ""}`.trim(),
    `SAT/ACT: ${profile.sat ?? "--"} / ${profile.act ?? "--"}`,
    `Major: ${profile.intendedMajor || "--"}`,
    `Target countries: ${profile.intendedCountries.length}`,
    `Activities: ${profile.activities.length}`,
    `Awards: ${profile.awards.length}`,
    `Research/Internship/Summer: ${profile.researchItems.length}`,
    `Budget (USD/year): ${profile.annualBudgetUsd ?? "--"}`,
  ].join("\n");
}

export function buildApplicationsText(
  applications: ApplicationSchoolRecord[],
  universityById: Map<string, UniversityRecord>,
): string {
  if (applications.length === 0) return "No application schools yet.";
  return applications
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item, index) => {
      const school = universityById.get(item.schoolId);
      const schoolName = school ? school.nameZh ?? school.name : item.schoolId;
      return `${index + 1}. ${schoolName} | ${item.channel} | Deadline: ${item.deadlineDate ?? "--"} | Decision: ${item.decisionDate ?? "--"} | Status: ${item.status}`;
    })
    .join("\n");
}

export function buildEssayText(essays: EssayRecord[]): string {
  if (essays.length === 0) return "No essay records.";
  return essays
    .slice()
    .sort((a, b) => dayjs(b.updatedAt).valueOf() - dayjs(a.updatedAt).valueOf())
    .map(
      (item) =>
        `${item.schoolName} | ${item.essayType} | ${item.storedFileName} | v${item.version} | ${item.usedForApplication ? "used" : "not-used"} | ${item.updatedAt}`,
    )
    .join("\n");
}

export function buildSubmissionText(submissions: SubmissionLogRecord[]): string {
  if (submissions.length === 0) return "No submission logs.";
  return submissions
    .slice()
    .sort((a, b) => dayjs(b.submittedAt).valueOf() - dayjs(a.submittedAt).valueOf())
    .map(
      (item) =>
        `${item.submittedAt} | ${item.schoolName} ${item.channel} | Submitted${item.note ? ` | ${item.note}` : ""}`,
    )
    .join("\n");
}

export function buildCalendarTimelineText(
  events: ApplicationCalendarEvent[],
  tasks: TimelineTask[],
): string {
  const eventLines = events
    .slice(0, 80)
    .map((event) => `${event.date} | ${event.schoolName} | ${event.type} | ${event.urgency}`);
  const taskLines = tasks
    .slice(0, 80)
    .map((task) => `${task.date} | ${task.priority} | ${task.title} | ${task.detail}`);
  return [
    "=== Calendar Events ===",
    eventLines.length > 0 ? eventLines.join("\n") : "None",
    "",
    "=== Timeline Tasks ===",
    taskLines.length > 0 ? taskLines.join("\n") : "None",
  ].join("\n");
}

export function buildArchiveReportHtml(params: {
  profile: StudentProfile;
  applications: ApplicationSchoolRecord[];
  essays: EssayRecord[];
  submissions: SubmissionLogRecord[];
  favoritesCount: number;
  compareCount: number;
  progress: Stage4Progress;
  universityById: Map<string, UniversityRecord>;
  calendarEvents: ApplicationCalendarEvent[];
  timelineTasks: TimelineTask[];
}): string {
  const nowText = dayjs().format("YYYY-MM-DD HH:mm:ss");
  const apps = params.applications
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => {
      const school = params.universityById.get(item.schoolId);
      const schoolName = school ? school.nameZh ?? school.name : item.schoolId;
      return `<tr><td>${escapeHtml(schoolName)}</td><td>${escapeHtml(item.channel)}</td><td>${escapeHtml(item.deadlineDate ?? "--")}</td><td>${escapeHtml(item.status)}</td></tr>`;
    })
    .join("");

  const essays = params.essays
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.schoolName)}</td><td>${escapeHtml(item.essayType)}</td><td>${escapeHtml(item.storedFileName)}</td><td>${item.version}</td><td>${item.usedForApplication ? "Yes" : "No"}</td></tr>`,
    )
    .join("");

  const submissions = params.submissions
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.submittedAt)}</td><td>${escapeHtml(item.schoolName)}</td><td>${escapeHtml(item.channel)}</td><td>${escapeHtml(item.note || "-")}</td></tr>`,
    )
    .join("");

  const timeline = params.timelineTasks
    .slice(0, 20)
    .map((task) => `<li>${escapeHtml(task.date)} · ${escapeHtml(task.title)} · ${escapeHtml(task.detail)}</li>`)
    .join("");

  const nextEvents = params.calendarEvents
    .slice(0, 20)
    .map((event) => `<li>${escapeHtml(event.date)} · ${escapeHtml(event.schoolName)} · ${escapeHtml(event.type)}</li>`)
    .join("");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>Application Archive</title>
  <style>
    body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; color: #1f2430; padding: 24px; line-height: 1.5; }
    h1, h2 { margin: 0 0 10px; }
    h1 { font-size: 24px; color: #0f2348; }
    h2 { margin-top: 22px; font-size: 18px; color: #173768; border-bottom: 1px solid #d9e1ee; padding-bottom: 6px; }
    .meta { color: #5b6a82; margin-bottom: 12px; font-size: 12px; }
    .cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 8px; }
    .card { border: 1px solid #d5deea; border-radius: 8px; padding: 10px; background: #f8fbff; }
    .k { color: #4b5f7e; font-size: 12px; }
    .v { font-size: 22px; color: #12264c; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #d8e0eb; padding: 6px 8px; font-size: 12px; text-align: left; vertical-align: top; }
    th { background: #eef4fb; }
    ul { margin: 8px 0 0 18px; padding: 0; }
    li { margin: 4px 0; font-size: 12px; }
    .small { font-size: 12px; color: #4f5f78; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h1>Application Archive Overview</h1>
  <div class="meta">Generated at: ${escapeHtml(nowText)}</div>
  <div class="cards">
    <div class="card"><div class="k">Background progress</div><div class="v">${params.progress.backgroundProgress}%</div></div>
    <div class="card"><div class="k">School selection progress</div><div class="v">${params.progress.schoolSelectionProgress}%</div></div>
    <div class="card"><div class="k">Essay completion rate</div><div class="v">${params.progress.essayCompletionRate}%</div></div>
    <div class="card"><div class="k">Submission rate</div><div class="v">${params.progress.submissionRate}%</div></div>
  </div>

  <h2>Student Background</h2>
  <div class="small">${escapeHtml(buildProfileOverviewText(params.profile))}</div>

  <h2>School Overview</h2>
  <div class="small">Favorites: ${params.favoritesCount}; Compare list: ${params.compareCount}; Application list: ${params.applications.length}</div>
  <table>
    <thead><tr><th>School</th><th>Channel</th><th>Deadline</th><th>Status</th></tr></thead>
    <tbody>${apps || '<tr><td colspan="4">No data</td></tr>'}</tbody>
  </table>

  <h2>Essays</h2>
  <table>
    <thead><tr><th>School</th><th>Type</th><th>File</th><th>Version</th><th>Used</th></tr></thead>
    <tbody>${essays || '<tr><td colspan="5">No essays</td></tr>'}</tbody>
  </table>

  <h2>Submissions</h2>
  <table>
    <thead><tr><th>Date</th><th>School</th><th>Channel</th><th>Note</th></tr></thead>
    <tbody>${submissions || '<tr><td colspan="4">No submissions</td></tr>'}</tbody>
  </table>

  <h2>Upcoming Calendar Events</h2>
  <ul>${nextEvents || "<li>None</li>"}</ul>

  <h2>Timeline (Top 20)</h2>
  <ul>${timeline || "<li>None</li>"}</ul>
</body>
</html>`;
}

export type { Stage4Progress };

