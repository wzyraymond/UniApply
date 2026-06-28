import type { ApplicationChannel } from "./application";

export type AdmissionResultStatus =
  | "unupdated"
  | "offer"
  | "defer"
  | "waitlist"
  | "reject";

export type ShareCardTemplate = "classic" | "vibrant" | "dataviz";

export type AdmissionResultRecord = {
  id: string;
  applicationId: string;
  schoolId: string;
  schoolName: string;
  channel: ApplicationChannel;
  status: AdmissionResultStatus;
  followUpDate: string | null;
  followUpAction: string;
  screenshotFileName: string | null;
  screenshotPath: string | null;
  updatedAt: string;
};

export type Stage5State = {
  seasonLabel: string;
  studentName: string;
  reflection: string;
  shareTemplate: ShareCardTemplate;
  results: AdmissionResultRecord[];
};

export type ResultCounts = {
  total: number;
  updated: number;
  offer: number;
  defer: number;
  waitlist: number;
  reject: number;
  completionRate: number;
};
