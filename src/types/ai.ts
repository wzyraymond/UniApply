export type AiTaskKind = "map-filters" | "school-fit" | "assessment" | "calendar";

export type AiSettings = {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  analysisModel: string;
  researchModel: string;
  localAssistantEnabled: boolean;
  networkResearchEnabled: boolean;
  externalWebAccess: boolean;
  requestTimeoutMs: number;
};

export type AiSourceItem = {
  title: string;
  url: string;
  domain: string;
};

export type AiTaskRequest = {
  kind: AiTaskKind;
  instructions: string;
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
  useWebSearch?: boolean;
  userLocation?: {
    type: "approximate";
    city?: string;
    region?: string;
    country?: string;
    timezone?: string;
  };
};

export type AiTaskResponse<T = unknown> = {
  kind: AiTaskKind;
  generatedAt: string;
  model: string;
  usedWebSearch: boolean;
  rawText: string;
  data: T;
  sources: AiSourceItem[];
};

export type AiMapFilterResult = {
  summary: string;
  query: string;
  countryCode: string;
  climate: "all" | "cold" | "mild" | "warm" | "hot";
  minScore: number | null;
  reasons: string[];
};

export type AiSchoolFitResult = {
  verdict: "strong_fit" | "conditional_fit" | "stretch" | "not_ideal";
  summary: string;
  strengths: string[];
  concerns: string[];
  budgetNote: string;
  majorNote: string;
  employmentNote: string;
  nextStep: string;
};

export type AiAssessmentPriority = {
  area: string;
  impact: "high" | "medium" | "low";
  diagnosis: string;
  next90Days: string;
};

export type AiAssessmentSchoolPick = {
  schoolId: string;
  schoolName: string;
  band: "reach" | "match" | "safety";
  reason: string;
};

export type AiAssessmentResult = {
  summary: string;
  majorInterpretation: string;
  shortlistStrategy: string;
  weaknesses: AiAssessmentPriority[];
  schoolPicks: AiAssessmentSchoolPick[];
  nextActions: string[];
  riskNotes: string[];
};

export type AiCalendarDeadlineFinding = {
  applicationId: string;
  schoolId: string;
  schoolName: string;
  channel: string;
  deadlineDate: string | null;
  decisionDate: string | null;
  confidence: "official" | "strong" | "estimated" | "not_found";
  note: string;
  sourceTitle: string;
  sourceUrl: string;
  verifiedAt: string | null;
};

export type AiCalendarPlanTask = {
  weekOf: string;
  priority: "high" | "medium" | "low";
  title: string;
  detail: string;
  schoolIds: string[];
};

export type AiCalendarResult = {
  summary: string;
  deadlineFindings: AiCalendarDeadlineFinding[];
  weeklyPlan: AiCalendarPlanTask[];
  nextActions: string[];
  riskNotes: string[];
};
