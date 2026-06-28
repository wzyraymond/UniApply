import type { StudentProfile } from "../types/profile";

const ACTIVITY_LABELS: Record<StudentProfile["activities"][number]["type"], string> = {
  research: "科研",
  competition: "竞赛",
  club: "社团",
  volunteer: "志愿服务",
  sports: "体育",
  arts: "艺术",
  entrepreneurship: "创业",
  other: "其他",
};

const RESEARCH_LABELS: Record<StudentProfile["researchItems"][number]["type"], string> = {
  research: "科研",
  internship: "实习",
  summer_school: "夏校",
  other: "其他",
};

function formatDateRange(startDate: string, endDate: string): string {
  const start = startDate || "未填";
  const end = endDate || "未填";
  return `${start} ~ ${end}`;
}

function scoreText(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return String(value);
}

function listOrNone(lines: string[], noneText: string): string[] {
  return lines.length > 0 ? lines : [noneText];
}

export function buildBgSummaryText(profile: StudentProfile): string {
  const activityLines = listOrNone(
    profile.activities.map(
      (item, index) =>
        `${index + 1}. ${item.name}（${ACTIVITY_LABELS[item.type]}）| ${formatDateRange(
          item.startDate,
          item.endDate,
        )} | ${item.hours ?? 0}h | 职位级别 ${item.roleLevel}/4 | 影响力 ${item.impactLevel}/4`,
    ),
    "暂无活动记录",
  );
  const awardLines = listOrNone(
    profile.awards.map(
      (item, index) =>
        `${index + 1}. ${item.name}（${item.subject || "未填学科"}）| ${
          item.date || "未填日期"
        } | 级别 ${item.level}/4 | 含金量 ${item.weight}/4`,
    ),
    "暂无奖项记录",
  );
  const researchLines = listOrNone(
    profile.researchItems.map(
      (item, index) =>
        `${index + 1}. ${item.name}（${RESEARCH_LABELS[item.type]}）| ${formatDateRange(
          item.startDate,
          item.endDate,
        )} | 强度 ${item.level}/4`,
    ),
    "暂无科研/实习/夏校记录",
  );

  return [
    "【学术与标化】",
    `GPA: ${scoreText(profile.gpa)}/${scoreText(profile.gpaScale)} | 英语: ${profile.englishExam} ${scoreText(
      profile.englishScore,
    )} | SAT: ${scoreText(profile.sat)} | ACT: ${scoreText(profile.act)}`,
    `排名百分位: 年级 ${scoreText(profile.gradeRankPercent)} | 班级 ${scoreText(
      profile.classRankPercent,
    )}（数值越小越好）`,
    `课程背景: Honors ${scoreText(profile.honorsCount)} | AP ${scoreText(
      profile.apCount,
    )} | IB ${scoreText(profile.ibCount)} | A-Level ${scoreText(
      profile.aLevelCount,
    )} | 课程难度 ${scoreText(profile.courseRigor)}`,
    "",
    "【申请偏好】",
    `意向专业: ${profile.intendedMajor || "未填"} | 意向国家: ${
      profile.intendedCountries.length > 0 ? profile.intendedCountries.join(", ") : "不限"
    }`,
    `预算: ${scoreText(profile.annualBudgetUsd)} USD/年 | 就业倾向: ${
      profile.employmentGoal
    } | 城市偏好: ${profile.cityPreference} | 气候偏好: ${profile.climatePreference}`,
    "",
    "【活动列表】",
    ...activityLines,
    "",
    "【奖项列表】",
    ...awardLines,
    "",
    "【科研/实习/夏校列表】",
    ...researchLines,
  ].join("\n");
}

export function buildResumeMarkdown(profile: StudentProfile): string {
  const activitySection = listOrNone(
    profile.activities.map(
      (item) =>
        `- **${item.name}** (${ACTIVITY_LABELS[item.type]}) | ${formatDateRange(
          item.startDate,
          item.endDate,
        )} | ${item.hours ?? 0}h | 职位级别 ${item.roleLevel}/4 | 影响力 ${item.impactLevel}/4`,
    ),
    "- 暂无活动记录",
  );
  const awardSection = listOrNone(
    profile.awards.map(
      (item) =>
        `- **${item.name}** | ${item.subject || "未填学科"} | ${item.date || "未填日期"} | 级别 ${
          item.level
        }/4 | 含金量 ${item.weight}/4`,
    ),
    "- 暂无奖项记录",
  );
  const researchSection = listOrNone(
    profile.researchItems.map(
      (item) =>
        `- **${item.name}** (${RESEARCH_LABELS[item.type]}) | ${formatDateRange(
          item.startDate,
          item.endDate,
        )} | 强度 ${item.level}/4`,
    ),
    "- 暂无科研/实习/夏校记录",
  );
  const courseSection = listOrNone(
    profile.courses.map(
      (item) => `- ${item.curriculum} ${item.subject}: ${item.score}`,
    ),
    "- 暂无课程科目记录",
  );

  return [
    "# 申请者简历（自动草稿）",
    "",
    "## Academic Snapshot",
    `- GPA: ${scoreText(profile.gpa)}/${scoreText(profile.gpaScale)}`,
    `- English: ${profile.englishExam} ${scoreText(profile.englishScore)}`,
    `- SAT/ACT: ${scoreText(profile.sat)} / ${scoreText(profile.act)}`,
    `- Grade & School System: ${scoreText(profile.gradeLevel)} / ${profile.schoolSystem}`,
    `- Rank Percentile: grade ${scoreText(profile.gradeRankPercent)} / class ${scoreText(
      profile.classRankPercent,
    )}`,
    "",
    "## Coursework",
    ...courseSection,
    "",
    "## Activities",
    ...activitySection,
    "",
    "## Awards",
    ...awardSection,
    "",
    "## Research / Internship / Summer School",
    ...researchSection,
    "",
    "## Application Direction",
    `- Intended Major: ${profile.intendedMajor || "未填"}`,
    `- Intended Countries: ${
      profile.intendedCountries.length > 0 ? profile.intendedCountries.join(", ") : "不限"
    }`,
    `- Budget (USD/year): ${scoreText(profile.annualBudgetUsd)}`,
  ].join("\n");
}
