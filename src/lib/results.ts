import dayjs from "dayjs";
import type {
  ApplicationSchoolRecord,
  ApplicationStatus,
} from "../types/application";
import type { StudentProfile } from "../types/profile";
import type {
  AdmissionResultRecord,
  AdmissionResultStatus,
  ResultCounts,
  ShareCardTemplate,
} from "../types/results";
import type { UniversityRecord } from "../types/university";
import type { UniversityMatchResult } from "./matching";
import { channelDisplay } from "./planning";

export const RESULT_STATUS_LABEL: Record<AdmissionResultStatus, string> = {
  unupdated: "待更新",
  offer: "Offer",
  defer: "Defer",
  waitlist: "Waitlist",
  reject: "Reject",
};

export const RESULT_STATUS_ICON: Record<AdmissionResultStatus, string> = {
  unupdated: "⚪",
  offer: "✅",
  defer: "⏳",
  waitlist: "🟡",
  reject: "❌",
};

export const RESULT_STATUS_LEGEND_TEXT =
  "状态说明：✅ Offer / ❌ Reject / ⏳ Defer / 🟡 Waitlist / ⚪ 待更新";

export const RESULT_STATUS_OPTIONS: Array<{ value: AdmissionResultStatus; label: string }> = [
  { value: "unupdated", label: RESULT_STATUS_LABEL.unupdated },
  { value: "offer", label: RESULT_STATUS_LABEL.offer },
  { value: "defer", label: RESULT_STATUS_LABEL.defer },
  { value: "waitlist", label: RESULT_STATUS_LABEL.waitlist },
  { value: "reject", label: RESULT_STATUS_LABEL.reject },
];

export const SHARE_TEMPLATE_OPTIONS: Array<{ value: ShareCardTemplate; label: string }> = [
  { value: "classic", label: "模板一：经典清爽" },
  { value: "vibrant", label: "模板二：高亮渐变" },
  { value: "dataviz", label: "模板三：数据可视化" },
];

const APP_STATUS_TO_RESULT_STATUS: Record<ApplicationStatus, AdmissionResultStatus> = {
  planning: "unupdated",
  submitted: "unupdated",
  offer: "offer",
  defer: "defer",
  waitlist: "waitlist",
  reject: "reject",
};

const RESULT_STATUS_TO_APP_STATUS: Partial<Record<AdmissionResultStatus, ApplicationStatus>> = {
  offer: "offer",
  defer: "defer",
  waitlist: "waitlist",
  reject: "reject",
};

type SummarySection = {
  title: string;
  lines: string[];
};

type SummaryChoice = {
  label: string;
  schoolName: string;
  reason: string;
};

type SummaryParams = {
  seasonLabel: string;
  studentName: string;
  profile: StudentProfile;
  applications: ApplicationSchoolRecord[];
  results: AdmissionResultRecord[];
  matchBySchoolId: Map<string, UniversityMatchResult>;
  universityById: Map<string, UniversityRecord>;
  submissionCount: number;
  timelineTaskCount: number;
  essayCount: number;
  reflection: string;
};

type SummaryBundle = {
  sections: SummarySection[];
  text: string;
  html: string;
};

type ShareCardGroup = {
  title: string;
  lines: string[];
};

type ShareCardData = {
  seasonLabel: string;
  studentName: string;
  intendedMajor: string;
  total: number;
  offer: number;
  defer: number;
  waitlist: number;
  reject: number;
  resultGroups: ShareCardGroup[];
  reflection: string;
};

export type ResultGroupKey =
  | "ED"
  | "EA"
  | "RD"
  | "UC"
  | "UK"
  | "HK"
  | "CA"
  | "OTHER";

export type GroupedResultEntry = {
  result: AdmissionResultRecord;
  application: ApplicationSchoolRecord | null;
  university: UniversityRecord | null;
  groupKey: ResultGroupKey;
};

export type GroupedResultSection = {
  key: ResultGroupKey;
  title: string;
  items: GroupedResultEntry[];
};

const RESULT_GROUP_LABEL: Record<ResultGroupKey, string> = {
  ED: "ED",
  EA: "EA",
  RD: "RD",
  UC: "UC",
  UK: "英国",
  HK: "香港",
  CA: "加拿大",
  OTHER: "其他",
};

const RESULT_GROUP_ORDER: ResultGroupKey[] = ["ED", "EA", "RD", "UC", "UK", "HK", "CA", "OTHER"];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toFixedPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function rankingBand(rank: number | null): "top30" | "top50" | "other" {
  if (typeof rank !== "number" || !Number.isFinite(rank) || rank <= 0) return "other";
  if (rank <= 30) return "top30";
  if (rank <= 50) return "top50";
  return "other";
}

function scoreOrDash(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return `${Math.round(value)}`;
}

function uniqueCount(values: string[]): number {
  return new Set(values.filter(Boolean)).size;
}

function normalizeChannelToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function isUkUniversity(university: UniversityRecord | null): boolean {
  if (!university) return false;
  return university.countryCode === "GBR" || /united kingdom|great britain|england/i.test(university.country);
}

function isHongKongUniversity(university: UniversityRecord | null): boolean {
  if (!university) return false;
  return university.countryCode === "HKG" || /hong kong/i.test(university.country);
}

function isCanadaUniversity(university: UniversityRecord | null): boolean {
  if (!university) return false;
  return university.countryCode === "CAN" || /canada/i.test(university.country);
}

function isUcUniversity(university: UniversityRecord | null): boolean {
  if (!university) return false;
  const haystacks = [
    university.name,
    university.nameZh ?? "",
    university.shortName,
    ...(university.searchAliases ?? []),
  ]
    .join(" ")
    .toLowerCase();
  return (
    haystacks.includes("university of california") ||
    /\buc berkeley\b/.test(haystacks) ||
    /\bucla\b/.test(haystacks) ||
    /\bucsd\b/.test(haystacks) ||
    /\buci\b/.test(haystacks) ||
    /\buc davis\b/.test(haystacks) ||
    /\buc santa barbara\b/.test(haystacks)
  );
}

function applicationLookup(applications: ApplicationSchoolRecord[]): Map<string, ApplicationSchoolRecord> {
  return new Map(applications.map((item) => [item.id, item]));
}

function inferResultGroupKey(
  result: AdmissionResultRecord,
  university: UniversityRecord | null,
  application: ApplicationSchoolRecord | null,
): ResultGroupKey {
  if (isUkUniversity(university) || result.channel === "UCAS") return "UK";
  if (isHongKongUniversity(university)) return "HK";
  if (isCanadaUniversity(university)) return "CA";

  const channelName = application
    ? channelDisplay(application.channel, application.customChannelName)
    : result.channel;
  const normalized = normalizeChannelToken(channelName);

  if (result.channel === "ED" || normalized === "ed") return "ED";
  if (
    result.channel === "EA" ||
    normalized === "ea" ||
    normalized === "rea" ||
    normalized === "scea" ||
    normalized === "sea"
  ) {
    return "EA";
  }
  if (result.channel === "UC" || normalized === "uc" || isUcUniversity(university)) return "UC";
  if (result.channel === "RD" || normalized === "rd") return "RD";
  return "OTHER";
}

function formatRankShort(university: UniversityRecord | null): string | null {
  if (!university || typeof university.ranking.value !== "number" || !Number.isFinite(university.ranking.value)) {
    return null;
  }
  const source = university.countryCode === "USA" ? "US News" : "QS";
  return `${source} #${university.ranking.value}`;
}

export function formatResultStatusBadge(status: AdmissionResultStatus): string {
  return `${RESULT_STATUS_ICON[status]} ${RESULT_STATUS_LABEL[status]}`;
}

export function buildGroupedResultSections(
  results: AdmissionResultRecord[],
  universityById: Map<string, UniversityRecord>,
  applications: ApplicationSchoolRecord[] = [],
): GroupedResultSection[] {
  const applicationById = applicationLookup(applications);
  const groups = new Map<ResultGroupKey, GroupedResultEntry[]>();

  results.forEach((result) => {
    const application = applicationById.get(result.applicationId) ?? null;
    const university = universityById.get(result.schoolId) ?? null;
    const key = inferResultGroupKey(result, university, application);
    const entry: GroupedResultEntry = {
      result,
      application,
      university,
      groupKey: key,
    };
    const existing = groups.get(key);
    if (existing) existing.push(entry);
    else groups.set(key, [entry]);
  });

  return RESULT_GROUP_ORDER.map((key) => {
    const items = groups.get(key) ?? [];
    return {
      key,
      title: RESULT_GROUP_LABEL[key],
      items: [...items].sort((a, b) => {
        const orderA = a.application?.sortOrder ?? Number.MAX_SAFE_INTEGER;
        const orderB = b.application?.sortOrder ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        const rankA =
          a.university && typeof a.university.ranking.value === "number"
            ? a.university.ranking.value
            : Number.POSITIVE_INFINITY;
        const rankB =
          b.university && typeof b.university.ranking.value === "number"
            ? b.university.ranking.value
            : Number.POSITIVE_INFINITY;
        if (rankA !== rankB) return rankA - rankB;
        return a.result.schoolName.localeCompare(b.result.schoolName, "zh-CN");
      }),
    };
  }).filter((section) => section.items.length > 0);
}

export function formatGroupedResultLine(
  entry: GroupedResultEntry,
  options: {
    includeRank?: boolean;
    includeFollowUp?: boolean;
    includeChannel?: boolean;
    includeScreenshot?: boolean;
  } = {},
): string {
  const {
    includeRank = true,
    includeFollowUp = true,
    includeChannel = false,
    includeScreenshot = false,
  } = options;
  const parts: string[] = [`${entry.result.schoolName} ${formatResultStatusBadge(entry.result.status)}`];

  if (includeChannel && entry.application) {
    parts.push(channelDisplay(entry.application.channel, entry.application.customChannelName));
  }

  if (includeRank) {
    const rank = formatRankShort(entry.university);
    if (rank) parts.push(rank);
  }

  if (includeFollowUp && entry.result.followUpDate) {
    parts.push(`新放榜 ${entry.result.followUpDate}`);
  }

  if (includeFollowUp && entry.result.followUpAction.trim()) {
    parts.push(`跟进 ${entry.result.followUpAction.trim()}`);
  }

  if (includeScreenshot && entry.result.screenshotFileName) {
    parts.push(`截图 ${entry.result.screenshotFileName}`);
  }

  return parts.join(" | ");
}

export function normalizeResultStatus(value: unknown): AdmissionResultStatus {
  if (
    value === "offer" ||
    value === "defer" ||
    value === "waitlist" ||
    value === "reject" ||
    value === "unupdated"
  ) {
    return value;
  }
  return "unupdated";
}

export function deriveResultStatusFromApplication(status: ApplicationStatus): AdmissionResultStatus {
  return APP_STATUS_TO_RESULT_STATUS[status] ?? "unupdated";
}

export function mapResultStatusToApplication(
  status: AdmissionResultStatus,
): ApplicationStatus | null {
  return RESULT_STATUS_TO_APP_STATUS[status] ?? null;
}

export function computeResultCounts(results: AdmissionResultRecord[]): ResultCounts {
  const total = results.length;
  const offer = results.filter((item) => item.status === "offer").length;
  const defer = results.filter((item) => item.status === "defer").length;
  const waitlist = results.filter((item) => item.status === "waitlist").length;
  const reject = results.filter((item) => item.status === "reject").length;
  const updated = offer + defer + waitlist + reject;
  const completionRate = total > 0 ? Math.round((updated / total) * 100) : 0;
  return {
    total,
    updated,
    offer,
    defer,
    waitlist,
    reject,
    completionRate,
  };
}

function chooseFinalOptions(
  offers: AdmissionResultRecord[],
  universityById: Map<string, UniversityRecord>,
  matchBySchoolId: Map<string, UniversityMatchResult>,
): SummaryChoice[] {
  const ranked = offers
    .map((item) => {
      const university = universityById.get(item.schoolId);
      const match = matchBySchoolId.get(item.schoolId);
      return {
        schoolName: item.schoolName,
        rank: university?.ranking.value ?? null,
        matchScore: match?.matchScore ?? null,
        valueScore: university?.metrics.value ?? 0,
        country: university?.countryZh ?? university?.country ?? "未知",
      };
    })
    .sort((a, b) => {
      const rankA = typeof a.rank === "number" ? a.rank : 9999;
      const rankB = typeof b.rank === "number" ? b.rank : 9999;
      if (rankA !== rankB) return rankA - rankB;
      const matchA = typeof a.matchScore === "number" ? a.matchScore : 0;
      const matchB = typeof b.matchScore === "number" ? b.matchScore : 0;
      if (matchA !== matchB) return matchB - matchA;
      return b.valueScore - a.valueScore;
    });

  if (ranked.length === 0) return [];
  const best = ranked[0];
  const alt = ranked[Math.min(1, ranked.length - 1)];
  const safety = [...ranked].sort((a, b) => b.valueScore - a.valueScore)[0];

  const picks: Array<SummaryChoice | null> = [
    {
      label: "第一选择",
      schoolName: best.schoolName,
      reason: `综合排名与匹配度表现最优（匹配分 ${scoreOrDash(best.matchScore)}，国家 ${best.country}）。`,
    },
    ranked.length > 1
      ? {
          label: "第二选择",
          schoolName: alt.schoolName,
          reason: `作为稳健备选，兼顾录取质量与选择灵活性（匹配分 ${scoreOrDash(
            alt.matchScore,
          )}）。`,
        }
      : null,
    {
      label: "保底选择",
      schoolName: safety.schoolName,
      reason: `性价比和可落地性更均衡（性价比分 ${safety.valueScore}）。`,
    },
  ];

  const unique = new Set<string>();
  return picks
    .filter((item): item is SummaryChoice => Boolean(item))
    .filter((item) => {
      if (unique.has(item.schoolName)) return false;
      unique.add(item.schoolName);
      return true;
    });
}

export function buildFinalSummary(params: SummaryParams): SummaryBundle {
  const counts = computeResultCounts(params.results);
  const channelCounter = new Map<string, number>();
  params.applications.forEach((item) => {
    const key = channelDisplay(item.channel, item.customChannelName);
    channelCounter.set(key, (channelCounter.get(key) ?? 0) + 1);
  });
  const channelText =
    [...channelCounter.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([channel, count]) => `${channel} ${count} 所`)
      .join(" | ") || "暂无";

  const offerResults = params.results.filter((item) => item.status === "offer");
  const offerBands = offerResults.reduce(
    (acc, item) => {
      const band = rankingBand(params.universityById.get(item.schoolId)?.ranking.value ?? null);
      acc[band] += 1;
      return acc;
    },
    { top30: 0, top50: 0, other: 0 },
  );
  const offerBandText = `Top30 ${offerBands.top30} 所 / Top50 ${offerBands.top50} 所 / 其他 ${offerBands.other} 所`;
  const latestResultDate =
    params.results.length > 0
      ? params.results
          .slice()
          .sort((a, b) => dayjs(b.updatedAt).valueOf() - dayjs(a.updatedAt).valueOf())[0].updatedAt
      : null;
  const countrySpread = uniqueCount(
    params.applications.map((item) => params.universityById.get(item.schoolId)?.countryCode ?? ""),
  );
  const groupedResults = buildGroupedResultSections(
    params.results,
    params.universityById,
    params.applications,
  );
  const groupedLines =
    groupedResults.length > 0
      ? [
          RESULT_STATUS_LEGEND_TEXT,
          ...groupedResults.flatMap((section) => [
            `【${section.title}】`,
            ...section.items.map((item) =>
              formatGroupedResultLine(item, { includeRank: true, includeFollowUp: true }),
            ),
          ]),
        ]
      : ["暂无录取结果记录。"];
  const picks = chooseFinalOptions(offerResults, params.universityById, params.matchBySchoolId);

  const sections: SummarySection[] = [
    {
      title: "1) 申请概况",
      lines: [
        `申请季：${params.seasonLabel || "本申请季"}`,
        `申请人：${params.studentName || "未填写"}`,
        `意向方向：${params.profile.intendedMajor || "未填写"} | 目标国家数量：${params.profile.intendedCountries.length}`,
        `总申请院校：${params.applications.length} 所 | 国家分布：${countrySpread} 个`,
        `申请通道分布：${channelText}`,
      ],
    },
    {
      title: "2) 录取结果分析",
      lines: [
        `结果更新率：${counts.completionRate}%（${counts.updated}/${counts.total}）`,
        `Offer ${counts.offer} | Defer ${counts.defer} | Waitlist ${counts.waitlist} | Reject ${counts.reject}`,
        `录取院校排名分布：${offerBandText}`,
        `Offer 占比：${counts.total > 0 ? toFixedPercent(counts.offer / counts.total) : "0.0%"}`,
        latestResultDate
          ? `最近一次结果更新：${dayjs(latestResultDate).format("YYYY-MM-DD HH:mm")}`
          : "最近一次结果更新：暂无",
      ],
    },
    {
      title: "3) 录取结果整理（按通道/地区分组）",
      lines: groupedLines,
    },
    {
      title: "4) 最终选校建议（算法推荐）",
      lines:
        picks.length > 0
          ? picks.map((item) => `${item.label}：${item.schoolName}。理由：${item.reason}`)
          : ["暂无 Offer，建议继续推进 Defer/WL 跟进并准备补充材料。"],
    },
    {
      title: "5) 申请过程复盘",
      lines: [
        `提交记录：${params.submissionCount} 条 | 时间线任务：${params.timelineTaskCount} 条 | 文书记录：${params.essayCount} 篇`,
        counts.defer + counts.waitlist > 0
          ? "当前仍有 WL/Defer 跟进任务，建议持续更新成绩、活动与 LOI 材料。"
          : "核心申请流程已闭环，后续可进入择校与入学准备阶段。",
      ],
    },
    {
      title: "6) 后续规划建议",
      lines: [
        counts.offer > 0
          ? "入学前优先处理签证、住宿、选课与行前准备，确保时间节点闭环。"
          : "短期优先更新学术和活动进展，针对 WL/Defer 准备 LOI 与补充材料。",
        "大学四年建议：围绕目标专业建立“课程 + 项目/科研 + 实习”的持续产出路径。",
        "职业方向建议：尽早规划暑期实习节点，确保每学年都有明确输出。",
      ],
    },
  ];

  if (params.reflection.trim()) {
    sections.push({
      title: "7) 个人申请感悟",
      lines: [params.reflection.trim()],
    });
  }

  const text = sections
    .map((section) => [section.title, ...section.lines.map((line) => `- ${line}`)].join("\n"))
    .join("\n\n");

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>录取结果与申请总结</title>
  <style>
    body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; background: #f7f9fc; color: #182235; padding: 24px; line-height: 1.55; }
    h1 { margin: 0 0 10px; font-size: 28px; color: #0f2a55; }
    .meta { color: #4a5a76; margin-bottom: 14px; font-size: 13px; }
    .grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin: 8px 0 18px; }
    .card { background: #ffffff; border: 1px solid #d7e1ef; border-radius: 10px; padding: 10px; }
    .k { color: #586a85; font-size: 12px; }
    .v { font-size: 22px; font-weight: 700; color: #13294f; }
    section { margin-top: 16px; background: #ffffff; border: 1px solid #d7e1ef; border-radius: 12px; padding: 12px; }
    h2 { margin: 0 0 8px; font-size: 17px; color: #173b72; }
    ul { margin: 0; padding-left: 18px; }
    li { margin: 4px 0; font-size: 13px; color: #26344d; }
  </style>
</head>
<body>
  <h1>录取结果与申请总结</h1>
  <div class="meta">生成时间：${escapeHtml(dayjs().format("YYYY-MM-DD HH:mm:ss"))}</div>
  <div class="grid">
    <div class="card"><div class="k">总申请</div><div class="v">${counts.total}</div></div>
    <div class="card"><div class="k">Offer</div><div class="v">${counts.offer}</div></div>
    <div class="card"><div class="k">Defer</div><div class="v">${counts.defer}</div></div>
    <div class="card"><div class="k">Waitlist</div><div class="v">${counts.waitlist}</div></div>
    <div class="card"><div class="k">Reject</div><div class="v">${counts.reject}</div></div>
  </div>
  ${sections
    .map(
      (section) => `<section>
    <h2>${escapeHtml(section.title)}</h2>
    <ul>${section.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
  </section>`,
    )
    .join("\n")}
</body>
</html>`;

  return { sections, text, html };
}

export function buildResultsText(
  results: AdmissionResultRecord[],
  universityById: Map<string, UniversityRecord>,
  applications: ApplicationSchoolRecord[] = [],
): string {
  if (results.length === 0) return "暂无录取结果记录。";

  const counts = computeResultCounts(results);
  const groupedResults = buildGroupedResultSections(results, universityById, applications);

  return [
    "录取结果总览",
    `总申请 ${counts.total} | 已更新 ${counts.updated} | Offer ${counts.offer} | Reject ${counts.reject} | Defer ${counts.defer} | Waitlist ${counts.waitlist}`,
    RESULT_STATUS_LEGEND_TEXT,
    ...groupedResults.flatMap((section) => [
      "",
      `【${section.title}】`,
      ...section.items.map((item) =>
        `- ${formatGroupedResultLine(item, {
          includeRank: true,
          includeFollowUp: true,
          includeChannel: false,
          includeScreenshot: true,
        })}`,
      ),
    ]),
  ].join("\n");
}

function buildShareCardGroups(
  results: AdmissionResultRecord[],
  universityById: Map<string, UniversityRecord>,
  applications: ApplicationSchoolRecord[],
): ShareCardGroup[] {
  return buildGroupedResultSections(results, universityById, applications).map((section) => ({
    title: section.title,
    lines: section.items.map((item) =>
      formatGroupedResultLine(item, {
        includeRank: false,
        includeFollowUp: true,
        includeChannel: false,
        includeScreenshot: false,
      }),
    ),
  }));
}

export function buildShareCardData(params: {
  seasonLabel: string;
  studentName: string;
  profile: StudentProfile;
  results: AdmissionResultRecord[];
  applications: ApplicationSchoolRecord[];
  universityById: Map<string, UniversityRecord>;
  reflection: string;
}): ShareCardData {
  const counts = computeResultCounts(params.results);
  return {
    seasonLabel: params.seasonLabel || "申请季总结",
    studentName: params.studentName || "申请人",
    intendedMajor: params.profile.intendedMajor || "未填写方向",
    total: counts.total,
    offer: counts.offer,
    defer: counts.defer,
    waitlist: counts.waitlist,
    reject: counts.reject,
    resultGroups: buildShareCardGroups(
      params.results,
      params.universityById,
      params.applications,
    ),
    reflection: params.reflection.trim(),
  };
}

function toSvgSafe(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function limitText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

export function buildShareCardSvg(
  template: ShareCardTemplate,
  data: ShareCardData,
): string {
  const width = 1080;
  const height = 1440;
  const summaryLine = `总申请 ${data.total} | Offer ${data.offer} | Reject ${data.reject} | Defer ${data.defer} | WL ${data.waitlist}`;
  const resultTextLines: Array<{ text: string; size: number; weight?: string; color: string }> = [];

  data.resultGroups.forEach((group) => {
    resultTextLines.push({
      text: group.title,
      size: 26,
      weight: "700",
      color: "#ffe9bf",
    });
    group.lines.forEach((line) => {
      resultTextLines.push({
        text: line,
        size: 22,
        color: "#f4f8ff",
      });
    });
  });

  const limitedResultLines = resultTextLines.slice(0, 15);
  const hiddenLineCount = resultTextLines.length - limitedResultLines.length;
  if (hiddenLineCount > 0) {
    limitedResultLines.push({
      text: `…其余 ${hiddenLineCount} 行请查看导出的总结文本/PDF`,
      size: 20,
      color: "#c5daf9",
    });
  }

  const resultLinesSvg = limitedResultLines
    .map((line, index) => {
      const y = 430 + index * 36;
      const weightAttr = line.weight ? ` font-weight="${line.weight}"` : "";
      return `<text x="92" y="${y}" font-size="${line.size}" fill="${line.color}"${weightAttr} font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">${toSvgSafe(
        limitText(line.text, 48),
      )}</text>`;
    })
    .join("\n");

  const reflection = limitText(data.reflection || "坚持与热爱终有回响，未来继续全力向前。", 52);
  const reflectionLines: string[] = [];
  for (let i = 0; i < reflection.length; i += 18) {
    reflectionLines.push(reflection.slice(i, i + 18));
  }
  const reflectionSvg = reflectionLines
    .slice(0, 3)
    .map(
      (line, index) =>
        `<text x="92" y="${1068 + index * 44}" font-size="32" fill="#f0f6ff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">${toSvgSafe(
          line,
        )}</text>`,
    )
    .join("\n");

  const header =
    template === "classic"
      ? `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#bgClassic)"/>`
      : template === "vibrant"
        ? `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#bgVibrant)"/>`
        : `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#bgData)"/>`;

  const dataChart =
    template === "dataviz"
      ? `<g transform="translate(760 206)">
  <rect x="0" y="0" width="220" height="16" rx="8" fill="#1d314f"/>
  <rect x="0" y="0" width="${clamp((220 * data.offer) / Math.max(1, data.total), 14, 220)}" height="16" rx="8" fill="#4fd596"/>
  <rect x="0" y="30" width="220" height="16" rx="8" fill="#1d314f"/>
  <rect x="0" y="30" width="${clamp((220 * data.defer) / Math.max(1, data.total), 0, 220)}" height="16" rx="8" fill="#ffbf69"/>
  <rect x="0" y="60" width="220" height="16" rx="8" fill="#1d314f"/>
  <rect x="0" y="60" width="${clamp((220 * data.waitlist) / Math.max(1, data.total), 0, 220)}" height="16" rx="8" fill="#ffd84d"/>
  <rect x="0" y="90" width="220" height="16" rx="8" fill="#1d314f"/>
  <rect x="0" y="90" width="${clamp((220 * data.reject) / Math.max(1, data.total), 0, 220)}" height="16" rx="8" fill="#f57a7a"/>
  <text x="0" y="-8" font-size="22" fill="#d5e7ff">结果占比</text>
  <text x="0" y="14" font-size="18" fill="#d8e9ff">Offer ${data.offer}</text>
  <text x="0" y="44" font-size="18" fill="#d8e9ff">Defer ${data.defer}</text>
  <text x="0" y="74" font-size="18" fill="#d8e9ff">WL ${data.waitlist}</text>
  <text x="0" y="104" font-size="18" fill="#d8e9ff">Reject ${data.reject}</text>
</g>`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bgClassic" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#123a7a"/>
      <stop offset="48%" stop-color="#1c5cb3"/>
      <stop offset="100%" stop-color="#27407d"/>
    </linearGradient>
    <linearGradient id="bgVibrant" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ff8d53"/>
      <stop offset="42%" stop-color="#f05474"/>
      <stop offset="100%" stop-color="#8246d8"/>
    </linearGradient>
    <linearGradient id="bgData" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f223e"/>
      <stop offset="55%" stop-color="#183b66"/>
      <stop offset="100%" stop-color="#0b1a34"/>
    </linearGradient>
  </defs>
  ${header}
  <rect x="56" y="56" width="968" height="1328" rx="34" fill="rgba(8,18,35,0.35)" stroke="rgba(207,230,255,0.25)" />
  <text x="90" y="148" font-size="58" font-weight="700" fill="#f6fbff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">${toSvgSafe(
    limitText(data.seasonLabel, 18),
  )}</text>
  <text x="92" y="204" font-size="30" fill="#d9e9ff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">${toSvgSafe(
    data.studentName,
  )} · ${toSvgSafe(data.intendedMajor)}</text>
  <text x="92" y="268" font-size="32" fill="#ffe9bf" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">${toSvgSafe(
    summaryLine,
  )}</text>
  <text x="92" y="324" font-size="22" fill="#d8e9ff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">${toSvgSafe(
    RESULT_STATUS_LEGEND_TEXT,
  )}</text>
  <text x="92" y="380" font-size="30" fill="#f2f8ff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">录取结果整理</text>
  ${resultLinesSvg}
  ${dataChart}
  <text x="92" y="1012" font-size="30" fill="#f2f8ff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">申请感悟</text>
  ${reflectionSvg}
  <text x="92" y="1330" font-size="24" fill="#c8dcff" font-family="Segoe UI Emoji, Microsoft YaHei, PingFang SC, sans-serif">#大学申请 #录取总结 #申请季复盘</text>
</svg>`;
}

export function svgToDataUrl(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/%0A/g, "")
    .replace(/%20/g, " ");
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

export async function exportSvgAsImage(
  svg: string,
  format: "png" | "jpg",
  fileName: string,
): Promise<void> {
  const dataUrl = svgToDataUrl(svg);
  const image = new Image();
  image.src = dataUrl;

  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("分享卡片渲染失败，无法导出图片。"));
  });

  const canvas = document.createElement("canvas");
  canvas.width = image.width || 1080;
  canvas.height = image.height || 1440;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前环境不支持 Canvas 导出。");

  if (format === "jpg") {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((value) => resolve(value), mime, 0.95),
  );
  if (!blob) throw new Error("导出图片失败，请重试。");

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
