import type { ClimateBucket } from "./university";

export type EnglishExamType = "none" | "toefl" | "ielts" | "duolingo";
export type EmploymentGoal = "global" | "return_cn" | "local";
export type CityPreference = "any" | "large" | "small";
export type ClimatePreference = ClimateBucket | "any";
export type SchoolSystem =
  | "domestic"
  | "international"
  | "a_level"
  | "ib"
  | "us_high"
  | "other";
export type GradeLevel = 10 | 11 | 12 | null;

export type ActivityType =
  | "research"
  | "competition"
  | "club"
  | "volunteer"
  | "sports"
  | "arts"
  | "entrepreneurship"
  | "other";

export type EnglishSubScores = {
  listening: number | null;
  reading: number | null;
  speaking: number | null;
  writing: number | null;
};

export type CourseItem = {
  id: string;
  curriculum: "AP" | "IB" | "A-Level";
  subject: string;
  score: string;
};

export type ActivityItem = {
  id: string;
  type: ActivityType;
  name: string;
  startDate: string;
  endDate: string;
  hours: number | null;
  roleLevel: number; // 0-4: member -> founder/captain
  impactLevel: number; // 0-4: school -> international
};

export type AwardItem = {
  id: string;
  name: string;
  date: string;
  level: number; // 0-4
  weight: number; // 0-4
  subject: string;
  screenshotName?: string;
};

export type ResearchItem = {
  id: string;
  type: "research" | "internship" | "summer_school" | "other";
  name: string;
  startDate: string;
  endDate: string;
  level: number; // 0-4
};

export type StudentProfile = {
  gpa: number | null;
  gpaScale: number | null;
  englishExam: EnglishExamType;
  englishScore: number | null;
  englishSubscores: EnglishSubScores;
  sat: number | null;
  act: number | null;
  courses: CourseItem[];
  gradeLevel: GradeLevel;
  schoolSystem: SchoolSystem;
  gradeRankPercent: number | null;
  classRankPercent: number | null;
  honorsCount: number | null;
  apCount: number | null;
  ibCount: number | null;
  aLevelCount: number | null;
  courseRigor: number | null;
  activities: ActivityItem[];
  awards: AwardItem[];
  researchItems: ResearchItem[];
  activityLevel: number;
  awardLevel: number;
  researchLevel: number;
  intendedCountries: string[];
  intendedMajor: string;
  climatePreference: ClimatePreference;
  safetyPriority: number;
  annualBudgetUsd: number | null;
  employmentGoal: EmploymentGoal;
  cityPreference: CityPreference;
};

export const DEFAULT_STUDENT_PROFILE: StudentProfile = {
  gpa: null,
  gpaScale: null,
  englishExam: "none",
  englishScore: null,
  englishSubscores: {
    listening: null,
    reading: null,
    speaking: null,
    writing: null,
  },
  sat: null,
  act: null,
  courses: [],
  gradeLevel: null,
  schoolSystem: "other",
  gradeRankPercent: null,
  classRankPercent: null,
  honorsCount: null,
  apCount: null,
  ibCount: null,
  aLevelCount: null,
  courseRigor: null,
  activities: [],
  awards: [],
  researchItems: [],
  activityLevel: 2,
  awardLevel: 2,
  researchLevel: 2,
  intendedCountries: [],
  intendedMajor: "",
  climatePreference: "any",
  safetyPriority: 60,
  annualBudgetUsd: null,
  employmentGoal: "global",
  cityPreference: "any",
};

