export type ApplicationChannel = "ED" | "EA" | "RD" | "UC" | "UCAS" | "CUSTOM";

export type ApplicationStatus =
  | "planning"
  | "submitted"
  | "offer"
  | "defer"
  | "waitlist"
  | "reject";

export type ApplicationSchoolRecord = {
  id: string;
  schoolId: string;
  channel: ApplicationChannel;
  customChannelName?: string;
  deadlineDate: string | null;
  decisionDate: string | null;
  waitlistFollowDate: string | null;
  deferFollowDate: string | null;
  submittedAt: string | null;
  status: ApplicationStatus;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CalendarEventType =
  | "deadline"
  | "decision"
  | "waitlist_follow"
  | "defer_follow"
  | "submission";

export type CalendarUrgency =
  | "overdue"
  | "today"
  | "in_1d"
  | "in_3d"
  | "in_7d"
  | "future";

export type ApplicationCalendarEvent = {
  id: string;
  schoolId: string;
  schoolName: string;
  channel: ApplicationChannel;
  date: string;
  type: CalendarEventType;
  label: string;
  daysLeft: number;
  urgency: CalendarUrgency;
};

export type TimelinePriority = "high" | "medium" | "low";

export type TimelineTask = {
  id: string;
  date: string;
  title: string;
  detail: string;
  priority: TimelinePriority;
  schoolId?: string;
};
