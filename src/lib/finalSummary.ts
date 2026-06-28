import dayjs from "dayjs";
import type { ApplicationSchoolRecord, TimelineTask } from "../types/application";
import type { StudentProfile } from "../types/profile";
import type { AdmissionResultRecord } from "../types/results";
import type { UniversityRecord } from "../types/university";
import type { UniversityMatchResult } from "./matching";
import {
  buildGroupedResultSections,
  computeResultCounts,
  formatGroupedResultLine,
  RESULT_STATUS_LEGEND_TEXT,
} from "./results";

export type FinalSummarySection = {
  title: string;
  lines: string[];
};

export type FinalSummaryBundle = {
  sections: FinalSummarySection[];
  text: string;
  html: string;
};

export type FinalSummaryParams = {
  seasonLabel: string;
  studentName: string;
  profile: StudentProfile;
  applications: ApplicationSchoolRecord[];
  results: AdmissionResultRecord[];
  matchBySchoolId: Map<string, UniversityMatchResult>;
  universityById: Map<string, UniversityRecord>;
  submissionCount: number;
  timelineTasks: TimelineTask[];
  essayCount: number;
  reflection: string;
};

type SummaryChoice = {
  label: string;
  schoolName: string;
  reason: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function scoreOrDash(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return `${Math.round(value)}`;
}

function rankingBand(rank: number | null): "top30" | "top50" | "other" {
  if (typeof rank !== "number" || !Number.isFinite(rank) || rank <= 0) return "other";
  if (rank <= 30) return "top30";
  if (rank <= 50) return "top50";
  return "other";
}

function formatDateRange(start: string, end: string): string {
  return `${start || "未填"} ~ ${end || "未填"}`;
}

function uniqueCount(values: string[]): number {
  return new Set(values.filter(Boolean)).size;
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
      reason: `综合排名与匹配度最优（匹配分 ${scoreOrDash(best.matchScore)}，国家 ${best.country}）。`,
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
      reason: `性价比更高（性价比分 ${safety.valueScore}）。`,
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

function buildBgDetailLines(profile: StudentProfile): string[] {
  const lines: string[] = [];
  lines.push("活动列表：");
  if (profile.activities.length === 0) {
    lines.push("- 暂无活动");
  } else {
    profile.activities.forEach((item, index) => {
      lines.push(
        `- ${index + 1}. ${item.name} | ${formatDateRange(item.startDate, item.endDate)} | ${
          item.hours ?? 0
        }h | 职位 ${item.roleLevel}/4 | 影响力 ${item.impactLevel}/4`,
      );
    });
  }

  lines.push("奖项列表：");
  if (profile.awards.length === 0) {
    lines.push("- 暂无奖项");
  } else {
    profile.awards.forEach((item, index) => {
      lines.push(
        `- ${index + 1}. ${item.name} | ${item.subject || "未填学科"} | ${
          item.date || "未填日期"
        } | 级别 ${item.level}/4 | 含金量 ${item.weight}/4`,
      );
    });
  }

  lines.push("科研 / 实习 / 夏校列表：");
  if (profile.researchItems.length === 0) {
    lines.push("- 暂无科研 / 实习 / 夏校");
  } else {
    profile.researchItems.forEach((item, index) => {
      lines.push(
        `- ${index + 1}. ${item.name} (${item.type}) | ${formatDateRange(
          item.startDate,
          item.endDate,
        )} | 强度 ${item.level}/4`,
      );
    });
  }

  return lines;
}

function buildTimelineLines(
  applications: ApplicationSchoolRecord[],
  timelineTasks: TimelineTask[],
  universityById: Map<string, UniversityRecord>,
): string[] {
  type TimelinePoint = { date: string; label: string };
  const points: TimelinePoint[] = [];

  applications.forEach((item) => {
    const schoolName =
      universityById.get(item.schoolId)?.nameZh ??
      universityById.get(item.schoolId)?.name ??
      item.schoolId;

    if (item.deadlineDate) {
      points.push({
        date: item.deadlineDate,
        label: `${schoolName} ${item.channel} 截止`,
      });
    }
    if (item.decisionDate) {
      points.push({
        date: item.decisionDate,
        label: `${schoolName} ${item.channel} 放榜`,
      });
    }
    if (item.waitlistFollowDate) {
      points.push({
        date: item.waitlistFollowDate,
        label: `${schoolName} WL 跟进`,
      });
    }
    if (item.deferFollowDate) {
      points.push({
        date: item.deferFollowDate,
        label: `${schoolName} Defer 跟进`,
      });
    }
  });

  timelineTasks.forEach((task) => {
    const schoolName = task.schoolId
      ? universityById.get(task.schoolId)?.nameZh ?? universityById.get(task.schoolId)?.name
      : null;
    points.push({
      date: task.date,
      label: schoolName ? `${schoolName} | ${task.title} | ${task.detail}` : `${task.title} | ${task.detail}`,
    });
  });

  return points
    .filter((item) => Boolean(item.date))
    .sort((a, b) => dayjs(a.date).valueOf() - dayjs(b.date).valueOf())
    .map((item) => `${item.date} | ${item.label}`);
}

export function buildFinalSummaryBundle(params: FinalSummaryParams): FinalSummaryBundle {
  const counts = computeResultCounts(params.results);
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
  const countrySpread = uniqueCount(
    params.applications.map((item) => params.universityById.get(item.schoolId)?.countryCode ?? ""),
  );
  const latestResultDate =
    params.results.length > 0
      ? params.results
          .slice()
          .sort((a, b) => dayjs(b.updatedAt).valueOf() - dayjs(a.updatedAt).valueOf())[0].updatedAt
      : null;

  const picks = chooseFinalOptions(offerResults, params.universityById, params.matchBySchoolId);
  const bgDetailLines = buildBgDetailLines(params.profile);
  const timelineLines = buildTimelineLines(
    params.applications,
    params.timelineTasks,
    params.universityById,
  );
  const groupedResults = buildGroupedResultSections(
    params.results,
    params.universityById,
    params.applications,
  );
  const groupedResultLines =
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

  const sections: FinalSummarySection[] = [
    {
      title: "1) 申请总览与 BG 概览",
      lines: [
        `申请季：${params.seasonLabel || "本申请季"}`,
        `申请人：${params.studentName || "未填写"}`,
        `意向专业：${params.profile.intendedMajor || "未填写"} | 意向国家数量：${params.profile.intendedCountries.length}`,
        `总申请学校：${params.applications.length} 所 | 国家分布：${countrySpread} 个`,
        `学术卡片：GPA ${scoreOrDash(params.profile.gpa)}/${scoreOrDash(
          params.profile.gpaScale,
        )} | 英语 ${scoreOrDash(params.profile.englishScore)} | SAT ${scoreOrDash(
          params.profile.sat,
        )} | ACT ${scoreOrDash(params.profile.act)}`,
        `背景总量：活动 ${params.profile.activities.length} 项 | 奖项 ${params.profile.awards.length} 项 | 科研/实习 ${params.profile.researchItems.length} 项`,
      ],
    },
    {
      title: "2) 背景明细（活动 / 奖项 / BG）",
      lines: bgDetailLines,
    },
    {
      title: "3) 申请时间线（阶段三）",
      lines:
        timelineLines.length > 0
          ? timelineLines
          : ["暂无时间线，请在阶段三补充申请学校、截止日期与任务。"],
    },
    {
      title: "4) 录取结果分析",
      lines: [
        `结果更新率：${counts.completionRate}%（${counts.updated}/${counts.total}）`,
        `Offer ${counts.offer} | Defer ${counts.defer} | Waitlist ${counts.waitlist} | Reject ${counts.reject}`,
        `录取排名分布：${offerBandText}`,
        `Offer 占比：${counts.total > 0 ? ((counts.offer / counts.total) * 100).toFixed(1) : "0.0"}%`,
        latestResultDate
          ? `最近一次结果更新时间：${dayjs(latestResultDate).format("YYYY-MM-DD HH:mm")}`
          : "最近一次结果更新时间：暂无",
      ],
    },
    {
      title: "5) 录取结果整理（按通道 / 地区分组）",
      lines: groupedResultLines,
    },
    {
      title: "6) 最终选校建议（算法推荐）",
      lines:
        picks.length > 0
          ? picks.map((item) => `${item.label}：${item.schoolName}。理由：${item.reason}`)
          : ["暂无 Offer，建议继续推进 Defer/WL 跟进并准备补充材料。"],
    },
    {
      title: "7) 后续行动建议",
      lines: [
        `过程数据：提交记录 ${params.submissionCount} 条 | 时间线任务 ${params.timelineTasks.length} 条 | 文书记录 ${params.essayCount} 篇`,
        counts.offer > 0
          ? "入学前优先处理签证、住宿、选课与行前准备，确保时间节点闭环。"
          : "短期优先更新学术和活动进展，针对 WL/Defer 准备 LOI 与补充材料。",
        "建议持续维护“课程 - 项目 - 实习”的连续产出路径，便于后续实习与就业申请。",
      ],
    },
  ];

  if (params.reflection.trim()) {
    sections.push({
      title: "8) 个人申请感悟",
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
  <title>申请季最终总结</title>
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
  <h1>申请季最终总结</h1>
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
