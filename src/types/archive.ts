import type { ApplicationChannel } from "./application";

export type EssayType = "personal" | "supplemental" | "other";

export type EssayRecord = {
  id: string;
  schoolId: string | null;
  schoolName: string;
  channel: ApplicationChannel | null;
  essayType: EssayType;
  recognitionMode: "structured" | "fuzzy" | "manual" | "unknown";
  recognitionConfidence: number;
  originalFileName: string;
  storedFileName: string;
  storedPath: string;
  note: string;
  version: number;
  usedForApplication: boolean;
  uploadedAt: string;
  updatedAt: string;
};

export type SubmissionLogRecord = {
  id: string;
  applicationId: string;
  schoolId: string;
  schoolName: string;
  channel: ApplicationChannel;
  submittedAt: string;
  note: string;
};

export type Stage4State = {
  archiveRootPath: string | null;
  essays: EssayRecord[];
  submissions: SubmissionLogRecord[];
};
