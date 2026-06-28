import dayjs from "dayjs";
import type {
  ApplicationCalendarEvent,
  ApplicationChannel,
  ApplicationSchoolRecord,
  CalendarEventType,
  CalendarUrgency,
  TimelineTask,
} from "../types/application";
import type { UniversityRecord } from "../types/university";

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toIsoDate(year: number, month: number, day: number): string {
  return dayjs(new Date(year, month - 1, day)).format("YYYY-MM-DD");
}

function cycleYear(today = dayjs()): number {
  return today.year();
}

function channelDefaults(
  channel: ApplicationChannel,
  today = dayjs(),
): { deadlineDate: string | null; decisionDate: string | null } {
  const y = cycleYear(today);
  const deadlineYear = (month: number) => (month >= 7 ? y : y + 1);
  const decisionYear = (month: number) => (month >= 7 ? y : y + 1);

  if (channel === "ED") {
    return {
      deadlineDate: toIsoDate(deadlineYear(11), 11, 1),
      decisionDate: toIsoDate(decisionYear(12), 12, 15),
    };
  }
  if (channel === "EA") {
    return {
      deadlineDate: toIsoDate(deadlineYear(11), 11, 15),
      decisionDate: toIsoDate(decisionYear(1), 1, 30),
    };
  }
  if (channel === "UC") {
    return {
      deadlineDate: toIsoDate(deadlineYear(11), 11, 30),
      decisionDate: toIsoDate(decisionYear(3), 3, 25),
    };
  }
  if (channel === "UCAS") {
    return {
      deadlineDate: toIsoDate(deadlineYear(1), 1, 31),
      decisionDate: toIsoDate(decisionYear(3), 3, 31),
    };
  }
  if (channel === "CUSTOM") {
    return {
      deadlineDate: null,
      decisionDate: null,
    };
  }
  return {
    deadlineDate: toIsoDate(deadlineYear(1), 1, 5),
    decisionDate: toIsoDate(decisionYear(3), 3, 25),
  };
}

export function defaultDatesForChannel(
  channel: ApplicationChannel,
  today = dayjs(),
): { deadlineDate: string | null; decisionDate: string | null } {
  return channelDefaults(channel, today);
}

function defaultChannelForSchool(university: UniversityRecord): ApplicationChannel {
  if (
    university.countryCode === "USA" &&
    `${university.name} ${university.shortName} ${(university.searchAliases ?? []).join(" ")}`
      .toLowerCase()
      .includes("university of california")
  ) {
    return "UC";
  }
  if (university.countryCode === "GBR") return "UCAS";
  return "RD";
}

export function createApplicationRecord(
  university: UniversityRecord,
  sortOrder: number,
  today = dayjs(),
): ApplicationSchoolRecord {
  const channel = defaultChannelForSchool(university);
  const defaults = channelDefaults(channel, today);
  const now = today.toISOString();
  return {
    id: makeId("apply"),
    schoolId: university.id,
    channel,
    customChannelName: "",
    deadlineDate: defaults.deadlineDate,
    decisionDate: defaults.decisionDate,
    waitlistFollowDate: null,
    deferFollowDate: null,
    submittedAt: null,
    status: "planning",
    sortOrder,
    createdAt: now,
    updatedAt: now,
  };
}

function urgencyFromDays(daysLeft: number): CalendarUrgency {
  if (daysLeft < 0) return "overdue";
  if (daysLeft === 0) return "today";
  if (daysLeft <= 1) return "in_1d";
  if (daysLeft <= 3) return "in_3d";
  if (daysLeft <= 7) return "in_7d";
  return "future";
}

function eventLabel(type: CalendarEventType, schoolName: string, channel: ApplicationChannel): string {
  if (type === "deadline") return `${schoolName} ${channel} 截止`;
  if (type === "decision") return `${schoolName} ${channel} 放榜`;
  if (type === "waitlist_follow") return `${schoolName} WL 跟进`;
  if (type === "defer_follow") return `${schoolName} Defer 跟进`;
  return `${schoolName} 提交记录`;
}

function pushEvent(
  output: ApplicationCalendarEvent[],
  application: ApplicationSchoolRecord,
  schoolName: string,
  date: string | null,
  type: CalendarEventType,
  today = dayjs(),
): void {
  if (!date) return;
  const parsed = dayjs(date);
  if (!parsed.isValid()) return;
  const daysLeft = parsed.startOf("day").diff(today.startOf("day"), "day");
  output.push({
    id: `${application.id}_${type}_${parsed.format("YYYYMMDD")}`,
    schoolId: application.schoolId,
    schoolName,
    channel: application.channel,
    date: parsed.format("YYYY-MM-DD"),
    type,
    label: eventLabel(type, schoolName, application.channel),
    daysLeft,
    urgency: urgencyFromDays(daysLeft),
  });
}

export function buildCalendarEvents(
  applications: ApplicationSchoolRecord[],
  universityById: Map<string, UniversityRecord>,
  today = dayjs(),
): ApplicationCalendarEvent[] {
  const events: ApplicationCalendarEvent[] = [];

  applications.forEach((application) => {
    const university = universityById.get(application.schoolId);
    const schoolName = university ? university.nameZh ?? university.name : application.schoolId;

    pushEvent(events, application, schoolName, application.deadlineDate, "deadline", today);
    pushEvent(events, application, schoolName, application.decisionDate, "decision", today);
    pushEvent(events, application, schoolName, application.waitlistFollowDate, "waitlist_follow", today);
    pushEvent(events, application, schoolName, application.deferFollowDate, "defer_follow", today);
  });

  return events.sort((a, b) => dayjs(a.date).valueOf() - dayjs(b.date).valueOf());
}

function addTimelineTask(
  output: TimelineTask[],
  date: dayjs.Dayjs,
  title: string,
  detail: string,
  priority: TimelineTask["priority"],
  schoolId?: string,
): void {
  output.push({
    id: makeId("task"),
    date: date.format("YYYY-MM-DD"),
    title,
    detail,
    priority,
    schoolId,
  });
}

export function buildTimelineTasks(
  applications: ApplicationSchoolRecord[],
  universityById: Map<string, UniversityRecord>,
  today = dayjs(),
): TimelineTask[] {
  const tasks: TimelineTask[] = [];
  const validDeadlines = applications
    .map((item) => (item.deadlineDate ? dayjs(item.deadlineDate) : null))
    .filter((item): item is dayjs.Dayjs => Boolean(item && item.isValid()))
    .sort((a, b) => a.valueOf() - b.valueOf());

  if (validDeadlines.length === 0) {
    return tasks;
  }

  const firstDeadline = validDeadlines[0];
  const schoolCount = applications.length;
  const edEaCount = applications.filter((item) => item.channel === "ED" || item.channel === "EA").length;
  const pacing = Math.max(4, 14 - Math.floor(schoolCount / 2) - edEaCount);

  addTimelineTask(
    tasks,
    firstDeadline.subtract(90, "day"),
    "选校策略定稿",
    `确认冲刺/匹配/保底结构（当前共 ${schoolCount} 所，ED/EA ${edEaCount} 所）`,
    "high",
  );
  addTimelineTask(
    tasks,
    firstDeadline.subtract(70, "day"),
    "主文书一稿完成",
    "完成个人陈述和核心素材整理，并给每校补充文书建立模板。",
    "high",
  );
  addTimelineTask(
    tasks,
    firstDeadline.subtract(45, "day"),
    "推荐信与成绩单准备",
    "确认推荐人、学校材料、成绩单翻译等支持文件。",
    "medium",
  );

  applications.forEach((application, index) => {
    const university = universityById.get(application.schoolId);
    const schoolName = university ? university.nameZh ?? university.name : application.schoolId;
    const deadline = application.deadlineDate ? dayjs(application.deadlineDate) : null;
    if (!deadline || !deadline.isValid()) return;

    addTimelineTask(
      tasks,
      deadline.subtract(45, "day").subtract(index % 3, "day"),
      `${schoolName} 文书定稿`,
      `${schoolName} ${application.channel} 补充文书收尾，检查语气、结构和字数。`,
      "high",
      application.schoolId,
    );
    addTimelineTask(
      tasks,
      deadline.subtract(14, "day"),
      `${schoolName} 材料核验`,
      `核对 ${schoolName} 网申系统字段、材料上传和付款状态。`,
      "medium",
      application.schoolId,
    );
    addTimelineTask(
      tasks,
      deadline.subtract(Math.max(2, pacing), "day"),
      `${schoolName} 提交窗口`,
      `建议在截止前 ${Math.max(2, pacing)} 天提交，避免系统拥堵。`,
      "high",
      application.schoolId,
    );

    if (application.decisionDate) {
      const decision = dayjs(application.decisionDate);
      if (decision.isValid()) {
        addTimelineTask(
          tasks,
          decision.subtract(3, "day"),
          `${schoolName} 放榜关注`,
          "确认邮箱、门户和补件状态，准备后续选择策略。",
          "low",
          application.schoolId,
        );
      }
    }

    if (application.waitlistFollowDate) {
      const waitlist = dayjs(application.waitlistFollowDate);
      if (waitlist.isValid()) {
        addTimelineTask(
          tasks,
          waitlist.subtract(5, "day"),
          `${schoolName} WL 跟进材料`,
          "准备 LOI、更新成绩和新增活动材料。",
          "medium",
          application.schoolId,
        );
      }
    }

    if (application.deferFollowDate) {
      const defer = dayjs(application.deferFollowDate);
      if (defer.isValid()) {
        addTimelineTask(
          tasks,
          defer.subtract(5, "day"),
          `${schoolName} Defer 跟进`,
          "准备 Defer 补充说明与阶段性更新。",
          "medium",
          application.schoolId,
        );
      }
    }
  });

  // Remove tasks too far in the past unless high priority.
  const filtered = tasks.filter((task) => {
    const date = dayjs(task.date);
    if (!date.isValid()) return false;
    if (task.priority === "high") return true;
    return date.add(30, "day").isAfter(today);
  });

  return filtered.sort((a, b) => dayjs(a.date).valueOf() - dayjs(b.date).valueOf());
}

export function urgencyLabel(urgency: CalendarUrgency): string {
  if (urgency === "today") return "今天";
  if (urgency === "in_1d") return "1天内";
  if (urgency === "in_3d") return "3天内";
  if (urgency === "in_7d") return "7天内";
  if (urgency === "overdue") return "已超期";
  return "待到来";
}

export function urgencyColorClass(urgency: CalendarUrgency): string {
  if (urgency === "overdue") return "urgency-overdue";
  if (urgency === "today") return "urgency-today";
  if (urgency === "in_1d") return "urgency-1d";
  if (urgency === "in_3d") return "urgency-3d";
  if (urgency === "in_7d") return "urgency-7d";
  return "urgency-future";
}

export function channelDisplay(channel: ApplicationChannel, customName?: string): string {
  if (channel !== "CUSTOM") return channel;
  return customName?.trim() ? customName.trim() : "Custom";
}

export function monthGrid(year: number, month: number): Array<{ date: string; inMonth: boolean }> {
  const start = dayjs(new Date(year, month - 1, 1));
  const firstCell = start.startOf("week");
  const cells: Array<{ date: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i += 1) {
    const day = firstCell.add(i, "day");
    cells.push({
      date: day.format("YYYY-MM-DD"),
      inMonth: day.month() === start.month(),
    });
  }
  return cells;
}
