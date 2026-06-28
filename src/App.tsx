
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import dayjs from "dayjs";
import Fuse from "fuse.js";
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
  ZoomableGroup,
} from "react-simple-maps";
import worldGeoUrl from "world-atlas/countries-110m.json?url";
import usStatesGeoUrl from "us-atlas/states-10m.json?url";
import { universityDataset as data } from "./data/modularDataset";
import "./App.css";
import { compactPeople, numberWithCommas, usdRange } from "./lib/format";
import {
  buildApplicationsText,
  buildArchiveReportHtml,
  buildCalendarTimelineText,
  buildEssayStoredFileName,
  buildEssayText,
  buildProfileOverviewText,
  buildSubmissionText,
  calcStage4Progress,
  ESSAY_NAMING_GUIDE,
  inferEssayType,
  parseStructuredEssayName,
  parseTypeToken,
  nextEssayVersion,
  type Stage4Progress,
} from "./lib/archive";
import { buildMatchBundle, type MatchBand } from "./lib/matching";
import {
  buildResultsText,
  buildShareCardData,
  buildShareCardSvg,
  computeResultCounts,
  deriveResultStatusFromApplication,
  exportSvgAsImage,
  mapResultStatusToApplication,
  normalizeResultStatus,
  RESULT_STATUS_LABEL,
  RESULT_STATUS_OPTIONS,
  SHARE_TEMPLATE_OPTIONS,
  svgToDataUrl,
} from "./lib/results";
import { buildFinalSummaryBundle } from "./lib/finalSummary";
import { buildBgSummaryText, buildResumeMarkdown } from "./lib/profileDocs";
import {
  buildCalendarEvents,
  buildTimelineTasks,
  channelDisplay,
  createApplicationRecord,
  defaultDatesForChannel,
  monthGrid,
  urgencyColorClass,
  urgencyLabel,
} from "./lib/planning";
import {
  buildAssessmentTask,
  buildCalendarTask,
  buildMapFilterTask,
  buildSchoolFitTask,
  confidenceLabel,
  DEFAULT_AI_SETTINGS,
  impactLabel,
  readBrowserAiSettings,
  sanitizeAiSettings,
  validateIsoDateOrNull,
  verdictLabel,
  writeBrowserAiSettings,
} from "./lib/ai";
import { applyUiLanguage, type UiLanguage } from "./lib/i18n";
import {
  computeOverallScore,
  scoreOfDimension,
  scoreToColor,
  scoreToLabel,
} from "./lib/scoring";
import type {
  ApplicationCalendarEvent,
  ApplicationChannel,
  ApplicationSchoolRecord,
  ApplicationStatus,
  TimelineTask,
} from "./types/application";
import type { EssayRecord, Stage4State, SubmissionLogRecord } from "./types/archive";
import type {
  AiAssessmentResult,
  AiCalendarResult,
  AiMapFilterResult,
  AiSchoolFitResult,
  AiSettings,
  AiTaskRequest,
  AiTaskResponse,
} from "./types/ai";
import type {
  AdmissionResultRecord,
  AdmissionResultStatus,
  Stage5State,
} from "./types/results";
import {
  DEFAULT_STUDENT_PROFILE,
  type ActivityItem,
  type AwardItem,
  type CourseItem,
  type ResearchItem,
  type StudentProfile,
} from "./types/profile";
import type { ScoreDimension, UniversityRecord } from "./types/university";

const STORAGE_PROFILE_KEY = "wua.studentProfile.v1";
const STORAGE_FAVORITES_KEY = "wua.favoriteIds.v1";
const STORAGE_COMPARE_KEY = "wua.compareIds.v1";
const STORAGE_APPLICATIONS_KEY = "wua.applications.v1";
const STORAGE_CALENDAR_VIEW_KEY = "wua.calendar.view.v1";
const STORAGE_STAGE4_KEY = "wua.stage4.v1";
const STORAGE_STAGE5_KEY = "wua.stage5.v1";
const STORAGE_RANKING_OVERRIDES_KEY = "wua.rankingOverrides.v2";
const LEGACY_STORAGE_RANKING_OVERRIDES_KEYS = ["wua.rankingOverrides.v1"];
const STORAGE_MAP_DISPLAY_MODE_KEY = "wua.mapDisplayMode.v1";
const STORAGE_DETAILED_MAP_SCOPE_KEY = "wua.detailedMapScope.v1";
const STORAGE_UI_LANGUAGE_KEY = "uniapply.uiLanguage.v1";
const DETAILED_MAP_TILE_TEST_URL = "https://tile.openstreetmap.org/2/1/1.png";
const DETAILED_MAP_STYLESHEET_TEST_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const GLOBE_MAP_SCRIPT_TEST_URL = "https://unpkg.com/globe.gl";
const GLOBE_MAP_TEXTURE_URL = "https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg";
const GLOBE_MAP_BUMP_URL = "https://unpkg.com/three-globe/example/img/earth-topology.png";
const DETAILED_MAP_PROBE_TIMEOUT_MS = 1800;
const LOCAL_ONLY_ARCHIVE_LABEL = "浏览器本地存储模式";
const SHOW_LEGACY_RANKING_IMPORT = false;
const GLOBE_DECLUTTER_CELL_DEGREES = 0.55;
const EARTH_RADIUS_KM = 6371;

const MAX_COMPARE = 6;

type AppTab = "map" | "assessment" | "calendar" | "archive" | "results";
type MapDisplayMode = "simple" | "detailed" | "globe";
type DetailedMapScope = "global" | "campus" | "district" | "city";
type DetailedMapReachability = "idle" | "checking" | "available" | "fallback";
type GlobeMapReachability = "idle" | "checking" | "available" | "fallback";
type HoverState = { id: string; x: number; y: number } | null;
type EnrichedUniversity = UniversityRecord & { overallScore: number };
type ImportEssaySource = { sourcePath: string; fileName: string; fileBlob?: File };
type RankingDataSource = "usnews" | "qs";
type GlobeMapPointPayload = {
  id: string;
  label: string;
  tooltipHtml: string;
  lat: number;
  lng: number;
  actualLat: number;
  actualLng: number;
  altitude: number;
  radius: number;
  color: string;
  selected: boolean;
  inApplication: boolean;
  score: number;
  rankText: string;
};
type GlobeMapStemPayload = {
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  startAltitude: number;
  endAltitude: number;
  altitude: number;
  stroke: number;
  color: [string, string];
  dashLength: number;
  dashGap: number;
  dashInitialGap: number;
  animateTime: number;
};
type GlobeMapLabelPayload = {
  lat: number;
  lng: number;
  altitude: number;
  label: string;
  score: number;
  rankText: string;
  inApplication: boolean;
};
type GlobeMapPulsePayload = {
  lat: number;
  lng: number;
  altitude: number;
  maxRadius: number;
  propagationSpeed: number;
  repeatPeriod: number;
};
type RankingOverrideEntry = {
  rank: number | null;
  year: string | null;
};
type RankingOverrides = {
  usnews: Record<string, RankingOverrideEntry>;
  qs: Record<string, RankingOverrideEntry>;
  updatedAt: string | null;
};
type RankingImportMatchedRow = {
  row: number;
  schoolId: string;
  schoolName: string;
  rank: number;
  year: string | null;
  mode: "id" | "name";
  previousRank: number | null;
};
type RankingImportUnmatchedRow = {
  row: number;
  reason: string;
  schoolField: string | null;
};
type RankingImportPreview = {
  source: RankingDataSource;
  fileName: string;
  totalRows: number;
  validRankRows: number;
  skippedWithoutRank: number;
  matchedRows: RankingImportMatchedRow[];
  unmatchedRows: RankingImportUnmatchedRow[];
  updates: Record<string, RankingOverrideEntry>;
};
type SchoolImportIndex = {
  byId: Map<string, UniversityRecord>;
  aliasToIds: Map<string, Set<string>>;
};
type RankingImportRow = Record<string, unknown>;
type NumericProfileField =
  | "gpa"
  | "gpaScale"
  | "englishScore"
  | "sat"
  | "act"
  | "courseRigor"
  | "annualBudgetUsd"
  | "gradeRankPercent"
  | "classRankPercent"
  | "honorsCount"
  | "apCount"
  | "ibCount"
  | "aLevelCount";
type AiPanelState<T> = {
  loading: boolean;
  error: string;
  result: AiTaskResponse<T> | null;
};

const METRIC_LABELS: Record<ScoreDimension, string> = {
  overall: "综合评分",
  academic: "学术",
  safety: "安全",
  value: "性价比",
  employment: "就业",
  internship: "实习",
  weather: "天气",
};

const CLIMATE_LABELS = {
  cold: "寒冷",
  mild: "温和",
  warm: "偏暖",
  hot: "炎热",
} as const;

const MATCH_BAND_LABELS: Record<MatchBand, string> = {
  reach: "冲刺",
  match: "匹配",
  safety: "保底",
  risky: "高风险",
};

const MATCH_BAND_PRIORITY: Record<MatchBand, number> = {
  match: 0,
  reach: 1,
  safety: 2,
  risky: 3,
};

const COUNTRY_LABEL_ZH: Record<string, string> = {
  "United States": "美国",
  "United Kingdom": "英国",
  China: "中国",
  Canada: "加拿大",
  Australia: "澳大利亚",
  Singapore: "新加坡",
  Switzerland: "瑞士",
  Germany: "德国",
  France: "法国",
  Netherlands: "荷兰",
  Sweden: "瑞典",
  Japan: "日本",
  "South Korea": "韩国",
  "Hong Kong": "中国香港",
  Italy: "意大利",
  Spain: "西班牙",
};

const LEVEL_OPTIONS = [
  { value: 0, label: "暂无" },
  { value: 1, label: "一般" },
  { value: 2, label: "中等" },
  { value: 3, label: "较强" },
  { value: 4, label: "突出" },
] as const;

type CalendarViewMode = "month" | "list";
type CalendarListSort = "date" | "school" | "urgency";
type BrowserDirectoryHandle = {
  name: string;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<BrowserDirectoryHandle>;
  removeEntry: (name: string, options?: { recursive?: boolean }) => Promise<void>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<{
    getFile?: () => Promise<File>;
    createWritable: () => Promise<{
      write: (content: string | Blob | File) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
};

const ACTIVITY_TYPE_OPTIONS: Array<{ value: ActivityItem["type"]; label: string }> = [
  { value: "research", label: "科研" },
  { value: "competition", label: "竞赛" },
  { value: "club", label: "社团" },
  { value: "volunteer", label: "志愿者" },
  { value: "sports", label: "体育" },
  { value: "arts", label: "艺术" },
  { value: "entrepreneurship", label: "创业" },
  { value: "other", label: "其他" },
];

const SCHOOL_SYSTEM_OPTIONS: Array<{ value: StudentProfile["schoolSystem"]; label: string }> = [
  { value: "domestic", label: "国内普高" },
  { value: "international", label: "国际部" },
  { value: "a_level", label: "A-Level" },
  { value: "ib", label: "IB" },
  { value: "us_high", label: "美高" },
  { value: "other", label: "其他" },
];

const RESEARCH_TYPE_OPTIONS: Array<{ value: ResearchItem["type"]; label: string }> = [
  { value: "research", label: "科研" },
  { value: "internship", label: "实习" },
  { value: "summer_school", label: "夏校" },
  { value: "other", label: "其他" },
];

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];
const SEARCH_STOP_WORDS = new Set(["of", "the", "and", "for", "at", "in", "to", "&"]);
const DETAILED_MAP_SCOPE_LABELS: Record<DetailedMapScope, string> = {
  global: "全局",
  campus: "校园级",
  district: "城区级",
  city: "城市级",
};

const STAGE_TABS: Array<{
  key: AppTab;
  index: string;
  label: string;
  english: string;
}> = [
  { key: "map", index: "01", label: "地图选校", english: "School Atlas" },
  { key: "assessment", index: "02", label: "背景评估", english: "Applicant Signal" },
  { key: "calendar", index: "03", label: "申请日历", english: "Timeline Control" },
  { key: "archive", index: "04", label: "档案文书", english: "Docs Vault" },
  { key: "results", index: "05", label: "录取结果", english: "Decision Wrap" },
];

function normalizeSearchToken(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "").trim();
}

function dedupeAlias(values: string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  values.forEach((value) => {
    const text = String(value ?? "").trim();
    if (!text) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    output.push(text);
  });
  return output;
}

function englishTokens(name: string): string[] {
  return String(name ?? "")
    .replace(/[()]/g, " ")
    .replace(/[^\w\s-]+/g, " ")
    .replace(/_/g, " ")
    .split(/[\s-]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function acronymAliases(name: string): string[] {
  const words = englishTokens(name);
  if (words.length === 0) return [];

  const aliases = new Set<string>();
  const initials = words.map((word) => word[0].toUpperCase()).join("");
  if (initials.length >= 2) aliases.add(initials);

  const significant = words.filter((word) => !SEARCH_STOP_WORDS.has(word.toLowerCase()));
  const significantInitials = significant.map((word) => word[0].toUpperCase()).join("");
  if (significantInitials.length >= 2) aliases.add(significantInitials);

  if (
    words.length >= 3 &&
    words[0].toLowerCase() === "university" &&
    words[1].toLowerCase() === "of"
  ) {
    const tail = words.slice(2).filter((word) => !SEARCH_STOP_WORDS.has(word.toLowerCase()));
    const uAlias = `U${tail.map((word) => word[0].toUpperCase()).join("")}`;
    if (uAlias.length >= 3) aliases.add(uAlias);
  }

  const parts = String(name ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const partA = acronymAliases(parts[0]);
    const partB = englishTokens(parts.slice(1).join(" "))
      .filter((word) => !SEARCH_STOP_WORDS.has(word.toLowerCase()))
      .map((word) => word[0].toUpperCase())
      .join("");
    partA.forEach((token) => {
      if (token.startsWith("U") && partB) aliases.add(`${token}${partB}`);
    });
  }

  return [...aliases];
}

function buildSearchAliases(university: UniversityRecord): string[] {
  return dedupeAlias([
    university.shortName,
    university.name,
    university.nameZh ?? "",
    String(university.name).replace(/\s+/g, ""),
    String(university.nameZh ?? "").replace(/\s+/g, ""),
    ...(university.searchAliases ?? []),
    ...acronymAliases(university.name),
  ]);
}

function normalizeAliasToken(value: string): string {
  return String(value)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === "\"") {
      const next = line[i + 1];
      if (inQuotes && next === "\"") {
        current += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === delimiter && !inQuotes) {
      result.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  result.push(current);
  return result;
}

function detectDelimiter(headerLine: string): string {
  const candidates = [",", "\t", ";", "|"];
  let best = ",";
  let bestScore = -1;

  candidates.forEach((candidate) => {
    const score = headerLine.split(candidate).length;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  });

  return best;
}

function parseTableRows(text: string): RankingImportRow[] {
  const lines = text
    .split(/\r?\n/g)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines[0]);
  const headers = parseDelimitedLine(lines[0], delimiter).map((header) => header.trim());

  return lines.slice(1).map((line) => {
    const cells = parseDelimitedLine(line, delimiter);
    const row: RankingImportRow = {};
    headers.forEach((header, index) => {
      row[header] = (cells[index] ?? "").trim();
    });
    return row;
  });
}

function parseRankingRows(fileName: string, text: string): RankingImportRow[] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".json")) {
    const parsed = JSON.parse(text) as unknown;
    if (Array.isArray(parsed)) return parsed as RankingImportRow[];
    if (parsed && typeof parsed === "object" && Array.isArray((parsed as { rows?: unknown[] }).rows)) {
      return (parsed as { rows: RankingImportRow[] }).rows;
    }
    if (parsed && typeof parsed === "object" && Array.isArray((parsed as { data?: unknown[] }).data)) {
      return (parsed as { data: RankingImportRow[] }).data;
    }
    return [];
  }
  return parseTableRows(text);
}

function findHeaderByCandidates(headers: string[], candidates: string[]): string | null {
  const normalizedHeaders = headers.map((header) => normalizeAliasToken(header));
  for (const candidate of candidates) {
    const index = normalizedHeaders.indexOf(normalizeAliasToken(candidate));
    if (index >= 0) return headers[index];
  }
  return null;
}

function asNonEmptyString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
}

function parseRankValue(value: unknown): number | null {
  const text = asNonEmptyString(value);
  if (!text) return null;
  const digits = text.replace(/[^\d]/g, "");
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, "\"\"")}"`;
}

function downloadTextFile(
  fileName: string,
  content: string,
  mimeType = "text/plain;charset=utf-8",
): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

const EMPTY_RANKING_OVERRIDES: RankingOverrides = {
  usnews: {},
  qs: {},
  updatedAt: null,
};

function readStoredRankingOverrides(): RankingOverrides {
  if (typeof window === "undefined") return EMPTY_RANKING_OVERRIDES;
  try {
    const raw = window.localStorage.getItem(STORAGE_RANKING_OVERRIDES_KEY);
    if (!raw) return EMPTY_RANKING_OVERRIDES;
    const parsed = JSON.parse(raw) as Partial<RankingOverrides>;
    const normalizeStore = (
      value: unknown,
    ): Record<string, RankingOverrideEntry> => {
      if (!value || typeof value !== "object") return {};
      const entries = Object.entries(value as Record<string, unknown>);
      const out: Record<string, RankingOverrideEntry> = {};
      entries.forEach(([schoolId, payload]) => {
        if (!payload || typeof payload !== "object") return;
        const rankRaw = (payload as RankingOverrideEntry).rank;
        const rank = typeof rankRaw === "number" && Number.isFinite(rankRaw) ? rankRaw : null;
        const yearRaw = (payload as RankingOverrideEntry).year;
        const year = typeof yearRaw === "string" && yearRaw.trim() ? yearRaw.trim() : null;
        out[schoolId] = { rank, year };
      });
      return out;
    };
    return {
      usnews: normalizeStore(parsed.usnews),
      qs: normalizeStore(parsed.qs),
      updatedAt:
        typeof parsed.updatedAt === "string" && dayjs(parsed.updatedAt).isValid()
          ? parsed.updatedAt
          : null,
    };
  } catch {
    return EMPTY_RANKING_OVERRIDES;
  }
}

function readStoredMapDisplayMode(): MapDisplayMode {
  if (typeof window === "undefined") return "simple";
  const raw = window.localStorage.getItem(STORAGE_MAP_DISPLAY_MODE_KEY);
  return raw === "detailed" || raw === "globe" ? raw : "simple";
}

function readStoredDetailedMapScope(): DetailedMapScope {
  if (typeof window === "undefined") return "district";
  const raw = window.localStorage.getItem(STORAGE_DETAILED_MAP_SCOPE_KEY);
  return raw === "global" || raw === "campus" || raw === "district" || raw === "city"
    ? raw
    : "global";
}

function readStoredUiLanguage(): UiLanguage {
  if (typeof window === "undefined") return "zh";
  const raw = window.localStorage.getItem(STORAGE_UI_LANGUAGE_KEY);
  return raw === "en" ? "en" : "zh";
}

function probeImageAvailability(url: string, timeoutMs = DETAILED_MAP_PROBE_TIMEOUT_MS): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(false);
      return;
    }

    const image = new Image();
    const finalize = (result: boolean) => {
      window.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(result);
    };
    const timer = window.setTimeout(() => finalize(false), timeoutMs);
    image.onload = () => finalize(true);
    image.onerror = () => finalize(false);
    image.src = `${url}${url.includes("?") ? "&" : "?"}probe=${Date.now()}`;
  });
}

function probeStylesheetAvailability(
  url: string,
  timeoutMs = DETAILED_MAP_PROBE_TIMEOUT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(false);
      return;
    }

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `${url}${url.includes("?") ? "&" : "?"}probe=${Date.now()}`;

    const finalize = (result: boolean) => {
      window.clearTimeout(timer);
      link.onload = null;
      link.onerror = null;
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      resolve(result);
    };
    const timer = window.setTimeout(() => finalize(false), timeoutMs);
    link.onload = () => finalize(true);
    link.onerror = () => finalize(false);
    document.head.appendChild(link);
  });
}

function probeScriptAvailability(
  url: string,
  timeoutMs = DETAILED_MAP_PROBE_TIMEOUT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(false);
      return;
    }

    const script = document.createElement("script");
    script.async = true;
    script.src = `${url}${url.includes("?") ? "&" : "?"}probe=${Date.now()}`;

    const finalize = (result: boolean) => {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
      resolve(result);
    };
    const timer = window.setTimeout(() => finalize(false), timeoutMs);
    script.onload = () => finalize(true);
    script.onerror = () => finalize(false);
    document.head.appendChild(script);
  });
}

async function probeDetailedMapAvailability(): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const [leafletOk, tileOk] = await Promise.all([
    probeStylesheetAvailability(DETAILED_MAP_STYLESHEET_TEST_URL),
    probeImageAvailability(DETAILED_MAP_TILE_TEST_URL),
  ]);
  return leafletOk && tileOk;
}

async function probeGlobeMapAvailability(): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  const [scriptOk, textureOk, bumpOk] = await Promise.all([
    probeScriptAvailability(GLOBE_MAP_SCRIPT_TEST_URL),
    probeImageAvailability(GLOBE_MAP_TEXTURE_URL),
    probeImageAvailability(GLOBE_MAP_BUMP_URL),
  ]);
  return scriptOk && textureOk && bumpOk;
}

function rankingSourceMatchesUniversity(
  source: RankingDataSource,
  university: UniversityRecord,
): boolean {
  return source === "usnews"
    ? university.countryCode === "USA"
    : university.countryCode !== "USA";
}

function clampLatitude(value: number): number {
  return clamp(value, -85, 85);
}

function wrapLongitude(value: number): number {
  const normalized = ((value + 180) % 360 + 360) % 360 - 180;
  return normalized === -180 ? 180 : normalized;
}

function mapScoreBand(score: number): "poor" | "mid" | "strong" {
  if (score >= 80) return "strong";
  if (score >= 60) return "mid";
  return "poor";
}

function mapScoreToColor(score: number): string {
  const band = mapScoreBand(score);
  if (band === "strong") return "#20a35a";
  if (band === "mid") return "#f0c52f";
  return "#d64b45";
}

function mapScoreToStroke(score: number): string {
  const band = mapScoreBand(score);
  if (band === "strong") return "#176f3d";
  if (band === "mid") return "#9f7c12";
  return "#8d2d2c";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace("#", "");
  const longHex =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : normalized.padEnd(6, "0").slice(0, 6);
  const red = Number.parseInt(longHex.slice(0, 2), 16);
  const green = Number.parseInt(longHex.slice(2, 4), 16);
  const blue = Number.parseInt(longHex.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function offsetCoordinatesByDistance(
  lat: number,
  lon: number,
  distanceKm: number,
  bearingDeg: number,
): { lat: number; lon: number } {
  const angularDistance = distanceKm / EARTH_RADIUS_KM;
  const bearing = (bearingDeg * Math.PI) / 180;
  const originLat = (lat * Math.PI) / 180;
  const originLon = (lon * Math.PI) / 180;
  const targetLat = Math.asin(
    Math.sin(originLat) * Math.cos(angularDistance) +
      Math.cos(originLat) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const targetLon =
    originLon +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(originLat),
      Math.cos(angularDistance) - Math.sin(originLat) * Math.sin(targetLat),
    );

  return {
    lat: clampLatitude((targetLat * 180) / Math.PI),
    lon: wrapLongitude((targetLon * 180) / Math.PI),
  };
}

function buildRichMapTooltipHtml(args: {
  university: EnrichedUniversity;
  inApplication: boolean;
}): string {
  const { university, inApplication } = args;
  const rankText = formatRank(university);
  const sourceText = formatRankingSource(university);
  const intro = oneLine(university.intro);
  const lines = [
    `<div class="tooltip-title">${escapeHtml(university.nameZh ?? university.name)}</div>`,
    `<div class="tooltip-line"><span>国家/城市：</span>${escapeHtml(
      `${university.countryZh ?? university.country} / ${university.cityZh ?? university.city}`,
    )}</div>`,
    `<div class="tooltip-line"><span>综合评分：</span>${university.overallScore}（${escapeHtml(
      scoreToLabel(university.overallScore),
    )}）</div>`,
    `<div class="tooltip-line"><span>参考排名：</span>${escapeHtml(rankText)}</div>`,
    `<div class="tooltip-line"><span>排名来源：</span>${escapeHtml(sourceText)}</div>`,
  ];

  if (intro) {
    lines.push(`<div class="tooltip-intro">${escapeHtml(intro)}</div>`);
  }

  if (inApplication) {
    lines.push('<div class="tooltip-line tooltip-tag">已在申请清单</div>');
  }

  return lines.join("");
}

function buildGlobeMapPayload(args: {
  universities: EnrichedUniversity[];
  selected: EnrichedUniversity | null;
  dimension: ScoreDimension;
  applicationSchoolIds: Set<string>;
}): {
  points: GlobeMapPointPayload[];
  stems: GlobeMapStemPayload[];
  labels: GlobeMapLabelPayload[];
  pulses: GlobeMapPulsePayload[];
  focus: { lat: number; lng: number; altitude: number } | null;
} {
  const { universities, selected, dimension, applicationSchoolIds } = args;
  const clusters = new Map<string, EnrichedUniversity[]>();

  universities.forEach((university) => {
    const key = [
      Math.round(university.coordinates.lat / GLOBE_DECLUTTER_CELL_DEGREES),
      Math.round(university.coordinates.lon / GLOBE_DECLUTTER_CELL_DEGREES),
    ].join(":");
    const bucket = clusters.get(key);
    if (bucket) {
      bucket.push(university);
      return;
    }
    clusters.set(key, [university]);
  });

  const points: GlobeMapPointPayload[] = [];
  const stems: GlobeMapStemPayload[] = [];
  const labels: GlobeMapLabelPayload[] = [];
  const pulses: GlobeMapPulsePayload[] = [];

  clusters.forEach((bucket) => {
    const ordered = bucket.slice().sort((a, b) => {
      const selectedDiff = Number(b.id === selected?.id) - Number(a.id === selected?.id);
      if (selectedDiff !== 0) return selectedDiff;
      const scoreDiff = b.overallScore - a.overallScore;
      if (scoreDiff !== 0) return scoreDiff;
      return a.name.localeCompare(b.name);
    });

    const clusterCenterLat =
      ordered.reduce((sum, university) => sum + university.coordinates.lat, 0) / ordered.length;
    const clusterCenterLon =
      ordered.reduce((sum, university) => sum + university.coordinates.lon, 0) / ordered.length;

    ordered.forEach((university, index) => {
      const score = scoreOfDimension(university, dimension);
      const label = university.nameZh ?? university.name;
      const rankText = formatRank(university);
      const color = mapScoreToColor(score);
      const stroke = mapScoreToStroke(score);
      const selectedMarker = university.id === selected?.id;
      const inApplication = applicationSchoolIds.has(university.id);
      const shouldDisplace = ordered.length > 1;
      const spreadDistanceKm = shouldDisplace ? 38 + 24 * Math.sqrt(index + 1) : 0;
      const spreadBearing = (index * 137.5 + 22) % 360;
      const displaced = shouldDisplace
        ? offsetCoordinatesByDistance(clusterCenterLat, clusterCenterLon, spreadDistanceKm, spreadBearing)
        : { lat: university.coordinates.lat, lon: university.coordinates.lon };
      const altitude = selectedMarker
        ? 0.042
        : shouldDisplace
          ? Math.min(0.028, 0.017 + spreadDistanceKm / 3200)
          : 0.011 + score / 9000;
      const radius = selectedMarker ? 0.26 : inApplication ? 0.225 : 0.19 + score / 1450;

      const point: GlobeMapPointPayload = {
        id: university.id,
        label,
        tooltipHtml: buildRichMapTooltipHtml({
          university,
          inApplication,
        }),
        lat: displaced.lat,
        lng: displaced.lon,
        actualLat: university.coordinates.lat,
        actualLng: university.coordinates.lon,
        altitude,
        radius,
        color,
        selected: selectedMarker,
        inApplication,
        score: Math.round(score),
        rankText,
      };
      points.push(point);

      if (shouldDisplace) {
        stems.push({
          startLat: university.coordinates.lat,
          startLng: university.coordinates.lon,
          endLat: displaced.lat,
          endLng: displaced.lon,
          startAltitude: 0.003,
          endAltitude: Math.max(0.01, altitude - 0.003),
          altitude: selectedMarker ? 0.075 : 0.048,
          stroke: selectedMarker ? 0.075 : 0.045,
          color: [hexToRgba(stroke, 0.26), hexToRgba(color, selectedMarker ? 0.96 : 0.72)],
          dashLength: 0.36,
          dashGap: 0.9,
          dashInitialGap: (index % 7) / 7,
          animateTime: selectedMarker ? 1500 : 2200,
        });
      }

      if (selectedMarker) {
        labels.push({
          lat: displaced.lat,
          lng: displaced.lon,
          altitude: altitude + 0.045,
          label,
          score: Math.round(score),
          rankText,
          inApplication,
        });
        pulses.push({
          lat: displaced.lat,
          lng: displaced.lon,
          altitude: altitude + 0.0015,
          maxRadius: 2.5,
          propagationSpeed: 1.15,
          repeatPeriod: 1380,
        });
      }
    });
  });

  return {
    points,
    stems,
    labels,
    pulses,
    focus: selected
      ? {
          lat: selected.coordinates.lat,
          lng: selected.coordinates.lon,
          altitude: 1.55,
        }
      : null,
  };
}

function buildDetailedMapDocument(args: {
  universities: EnrichedUniversity[];
  selected: EnrichedUniversity | null;
  dimension: ScoreDimension;
  scope: DetailedMapScope;
}): string {
  const { universities, selected, dimension, scope } = args;
  const markers = universities.map((university) => {
    const score = scoreOfDimension(university, dimension);
    return {
      id: university.id,
      label: university.nameZh ?? university.name,
      score: Math.round(score),
      color: mapScoreToColor(score),
      stroke: mapScoreToStroke(score),
      lat: university.coordinates.lat,
      lon: university.coordinates.lon,
      selected: selected?.id === university.id,
      tooltipHtml: buildRichMapTooltipHtml({
        university,
        inApplication: false,
      }),
    };
  });

  const selectedPayload =
    selected && scope !== "global"
      ? {
          id: selected.id,
          label: selected.nameZh ?? selected.name,
          lat: selected.coordinates.lat,
          lon: selected.coordinates.lon,
          zoom:
            scope === "campus"
              ? 16
              : scope === "district"
                ? 13
                : 10,
        }
      : null;

  const payload = JSON.stringify({
    scope,
    dimensionLabel: METRIC_LABELS[dimension],
    markers,
    selected: selectedPayload,
  });

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
    <style>
      html, body, #map { margin: 0; width: 100%; height: 100%; }
      body {
        background: #e7edf3;
        font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      .leaflet-container {
        background: #e7edf3;
      }
      .leaflet-tooltip.map-tooltip {
        border: 1px solid rgba(47, 61, 79, 0.14);
        border-radius: 10px;
        background: rgba(251, 252, 253, 0.95);
        color: #273545;
        box-shadow: 0 10px 30px rgba(20, 31, 42, 0.14);
        padding: 8px 10px;
      }
      .leaflet-tooltip.map-tooltip::before {
        display: none;
      }
      .tooltip-title {
        margin-bottom: 4px;
        font-weight: 700;
        font-size: 13px;
      }
      .tooltip-line {
        font-size: 12px;
        line-height: 1.45;
      }
      .tooltip-intro {
        margin-top: 7px;
        font-size: 12px;
        line-height: 1.5;
        color: #273545;
        opacity: 0.9;
      }
      .leaflet-control-attribution {
        background: rgba(255, 255, 255, 0.78);
        color: #55677c;
        font-size: 10px;
        line-height: 1.2;
        padding: 2px 5px;
        border-top-left-radius: 8px;
        box-shadow: 0 8px 18px rgba(17, 27, 39, 0.08);
      }
      .leaflet-control-attribution a {
        color: #48698d;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
    <script>
      const payload = ${payload};
      const map = L.map("map", {
        zoomControl: true,
        attributionControl: true,
        worldCopyJump: true,
        preferCanvas: true,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      map.attributionControl.setPrefix(false);

      const markerLatLngs = payload.markers.map((item) => [item.lat, item.lon]);
      if (payload.selected) {
        map.setView([payload.selected.lat, payload.selected.lon], payload.selected.zoom);
      } else if (markerLatLngs.length > 0) {
        map.fitBounds(markerLatLngs, { padding: [36, 36], maxZoom: 4 });
      } else {
        map.setView([20, 0], 2);
      }

      const markerLayer = L.layerGroup().addTo(map);
      function renderMarkers() {
        markerLayer.clearLayers();

        const zoom = map.getZoom();
        payload.markers.forEach((item) => {
          const marker = L.circleMarker([item.lat, item.lon], {
            radius: item.selected ? 8 : zoom <= 4 ? 3.8 : zoom <= 6 ? 4.6 : 5.5,
            color: item.selected ? "#f8fbff" : item.stroke,
            weight: item.selected ? 2.4 : 0.95,
            opacity: item.selected ? 0.98 : 0.92,
            fillColor: item.color,
            fillOpacity: item.selected ? 0.96 : 0.74,
          }).addTo(markerLayer);

          marker.bindTooltip(item.tooltipHtml, {
            sticky: true,
            direction: "top",
            className: "map-tooltip",
            offset: [0, -6],
          });

          marker.on("click", () => {
            window.parent.postMessage({ type: "wua-detailed-map-select", schoolId: item.id }, "*");
          });
        });
      }

      map.on("moveend zoomend resize", renderMarkers);
      renderMarkers();
    </script>
  </body>
</html>`;
}

function buildGlobeMapDocument(args: {
  universities: EnrichedUniversity[];
  selected: EnrichedUniversity | null;
  dimension: ScoreDimension;
  applicationSchoolIds: Set<string>;
}): string {
  const payload = JSON.stringify(
    buildGlobeMapPayload({
      universities: args.universities,
      selected: args.selected,
      dimension: args.dimension,
      applicationSchoolIds: args.applicationSchoolIds,
    }),
  );

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      html, body, #globe {
        margin: 0;
        width: 100%;
        height: 100%;
      }
      body {
        overflow: hidden;
        background:
          radial-gradient(circle at 22% 18%, rgba(36, 103, 178, 0.28), transparent 28%),
          radial-gradient(circle at 78% 10%, rgba(74, 173, 255, 0.18), transparent 22%),
          radial-gradient(circle at 50% 85%, rgba(7, 18, 42, 0.68), transparent 30%),
          #02050b;
        font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      #globe {
        position: relative;
      }
      .globe-vignette {
        position: absolute;
        inset: 0;
        background:
          radial-gradient(circle at center, transparent 42%, rgba(2, 5, 10, 0.2) 70%, rgba(1, 3, 6, 0.78) 100%),
          linear-gradient(180deg, rgba(0, 0, 0, 0.12), rgba(0, 0, 0, 0.45));
        pointer-events: none;
      }
      .globe-tooltip {
        position: fixed;
        z-index: 30;
        min-width: 220px;
        max-width: 280px;
        padding: 11px 12px;
        border-radius: 14px;
        border: 1px solid rgba(108, 149, 204, 0.26);
        background: rgba(5, 12, 22, 0.9);
        box-shadow: 0 24px 45px rgba(0, 0, 0, 0.35);
        color: #ebf6ff;
        opacity: 0;
        transform: translate(-9999px, -9999px);
        transition: opacity 140ms ease;
        pointer-events: none;
        backdrop-filter: blur(10px);
      }
      .globe-tooltip.visible {
        opacity: 1;
      }
      .tooltip-title {
        margin-bottom: 6px;
        font-size: 13px;
        font-weight: 700;
        color: #ffffff;
      }
      .tooltip-line {
        font-size: 12px;
        line-height: 1.45;
        color: #c0d3e7;
      }
      .tooltip-line span {
        color: #8eb6de;
      }
      .tooltip-intro {
        margin-top: 7px;
        font-size: 12px;
        line-height: 1.5;
        color: #edf5ff;
        opacity: 0.92;
      }
      .tooltip-tag {
        margin-top: 6px;
        display: inline-flex;
        align-items: center;
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid rgba(255, 233, 170, 0.28);
        background: rgba(255, 214, 122, 0.14);
        color: #ffe4a8;
      }
      .globe-selected-label {
        position: relative;
        min-width: 146px;
        padding: 10px 12px 11px;
        border-radius: 16px;
        border: 1px solid rgba(119, 175, 235, 0.36);
        background: linear-gradient(180deg, rgba(9, 18, 31, 0.94), rgba(6, 12, 20, 0.86));
        box-shadow:
          0 20px 40px rgba(0, 0, 0, 0.32),
          inset 0 1px 0 rgba(255, 255, 255, 0.06);
        color: #eef7ff;
        backdrop-filter: blur(12px);
        transform: translate(-50%, -108%);
      }
      .globe-selected-label::after {
        content: "";
        position: absolute;
        left: 50%;
        bottom: -14px;
        width: 1px;
        height: 14px;
        background: linear-gradient(180deg, rgba(255, 242, 194, 0.82), rgba(97, 173, 255, 0.12));
        transform: translateX(-50%);
      }
      .globe-selected-label strong {
        display: block;
        font-size: 13px;
        font-weight: 700;
        line-height: 1.25;
      }
      .globe-selected-label span {
        display: block;
        margin-top: 4px;
        font-size: 11px;
        line-height: 1.35;
        color: #9ec6ee;
      }
      .globe-selected-label em {
        display: inline-flex;
        margin-top: 7px;
        font-style: normal;
        font-size: 10px;
        color: #ffdda0;
      }
    </style>
  </head>
  <body>
    <div id="globe"></div>
    <div class="globe-vignette"></div>
    <div id="tooltip" class="globe-tooltip"></div>
    <script src="${GLOBE_MAP_SCRIPT_TEST_URL}"></script>
    <script>
      const payload = ${payload};
      const globeContainer = document.getElementById("globe");
      const tooltip = document.getElementById("tooltip");
      const basePoints = payload.points.map((point) => ({ ...point }));
      let hoveredPoint = null;
      let activeSchoolId = null;
      let rotationPinned = false;

      const buildRenderedPoints = (schoolId) =>
        basePoints.map((point) => ({
          ...point,
          selected: point.id === schoolId,
          radius:
            point.id === schoolId
              ? Math.max(point.radius * 1.34, point.radius + 0.06)
              : point.radius,
        }));

      const buildSelectedLabel = (point) =>
        point
          ? [
              {
                lat: point.lat,
                lng: point.lng,
                altitude: point.altitude + 0.05,
                label: point.label,
                score: point.score,
                rankText: point.rankText,
                inApplication: point.inApplication,
              },
            ]
          : [];

      const buildSelectedPulse = (point) =>
        point
          ? [
              {
                lat: point.lat,
                lng: point.lng,
                altitude: point.altitude + 0.0015,
                maxRadius: 2.5,
                propagationSpeed: 1.15,
                repeatPeriod: 1380,
              },
            ]
          : [];

      const world = Globe()(globeContainer)
        .width(window.innerWidth)
        .height(window.innerHeight)
        .backgroundColor("rgba(0,0,0,0)")
        .globeImageUrl("${GLOBE_MAP_TEXTURE_URL}")
        .bumpImageUrl("${GLOBE_MAP_BUMP_URL}")
        .showAtmosphere(true)
        .atmosphereColor("#6db7ff")
        .atmosphereAltitude(0.19)
        .pointsData(basePoints)
        .pointLat("lat")
        .pointLng("lng")
        .pointAltitude("altitude")
        .pointRadius("radius")
        .pointColor("color")
        .pointResolution(20)
        .pointsTransitionDuration(900)
        .arcsData(payload.stems)
        .arcStartLat("startLat")
        .arcStartLng("startLng")
        .arcEndLat("endLat")
        .arcEndLng("endLng")
        .arcStartAltitude("startAltitude")
        .arcEndAltitude("endAltitude")
        .arcAltitude("altitude")
        .arcStroke("stroke")
        .arcColor("color")
        .arcDashLength("dashLength")
        .arcDashGap("dashGap")
        .arcDashInitialGap("dashInitialGap")
        .arcDashAnimateTime("animateTime")
        .arcsTransitionDuration(900)
        .ringsData(payload.pulses)
        .ringLat("lat")
        .ringLng("lng")
        .ringAltitude("altitude")
        .ringMaxRadius("maxRadius")
        .ringPropagationSpeed("propagationSpeed")
        .ringRepeatPeriod("repeatPeriod")
        .ringColor(() => [
          "rgba(255, 238, 182, 0.72)",
          "rgba(117, 195, 255, 0.2)",
          "rgba(117, 195, 255, 0)",
        ])
        .htmlElementsData([])
        .htmlLat("lat")
        .htmlLng("lng")
        .htmlAltitude("altitude")
        .htmlElement((item) => {
          const label = document.createElement("div");
          label.className = "globe-selected-label";
          const title = document.createElement("strong");
          title.textContent = item.label;
          const meta = document.createElement("span");
          meta.textContent = "综合 " + item.score + " · " + item.rankText;
          label.appendChild(title);
          label.appendChild(meta);
          if (item.inApplication) {
            const status = document.createElement("em");
            status.textContent = "已在申请清单";
            label.appendChild(status);
          }
          return label;
        })
        .htmlElementVisibilityModifier((element, isVisible) => {
          element.style.opacity = isVisible ? "1" : "0";
          element.style.pointerEvents = "none";
        });

      const controls = world.controls();
      const AUTO_ROTATE_DISTANCE_THRESHOLD = 232;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.48;
      controls.enablePan = false;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.minDistance = 145;
      controls.maxDistance = 395;
      const syncAutoRotate = () => {
        const distance =
          typeof controls.getDistance === "function"
            ? controls.getDistance()
            : controls.object && controls.object.position
              ? controls.object.position.length()
              : controls.maxDistance;
        controls.autoRotate = !rotationPinned && distance >= AUTO_ROTATE_DISTANCE_THRESHOLD;
      };
      controls.addEventListener("change", syncAutoRotate);
      syncAutoRotate();

      const applyGlobeSelection = (schoolId, options = {}) => {
        const nextSchoolId = typeof schoolId === "string" && schoolId ? schoolId : null;
        activeSchoolId = nextSchoolId;
        const selectedPoint = nextSchoolId
          ? basePoints.find((point) => point.id === nextSchoolId) ?? null
          : null;

        if (options.pauseRotation) {
          rotationPinned = true;
        } else if (!selectedPoint) {
          rotationPinned = false;
        }

        world.pointsData(buildRenderedPoints(nextSchoolId));
        world.htmlElementsData(buildSelectedLabel(selectedPoint));
        world.ringsData(buildSelectedPulse(selectedPoint));
        syncAutoRotate();
      };

      const updateSize = () => {
        world.width(window.innerWidth);
        world.height(window.innerHeight);
      };
      window.addEventListener("resize", updateSize);

      let pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

      const hideTooltip = () => {
        hoveredPoint = null;
        tooltip.classList.remove("visible");
        tooltip.innerHTML = "";
        tooltip.style.transform = "translate(-9999px, -9999px)";
      };

      const updateTooltipPosition = () => {
        if (!hoveredPoint) return;
        const padding = 18;
        const tooltipWidth = tooltip.offsetWidth || 250;
        const tooltipHeight = tooltip.offsetHeight || 160;
        const x = Math.max(
          12,
          Math.min(window.innerWidth - tooltipWidth - 12, pointer.x + padding),
        );
        const y = Math.max(
          12,
          Math.min(window.innerHeight - tooltipHeight - 12, pointer.y + padding),
        );
        tooltip.style.transform = "translate(" + x + "px, " + y + "px)";
      };

      globeContainer.addEventListener("pointermove", (event) => {
        pointer = { x: event.clientX, y: event.clientY };
        updateTooltipPosition();
      });
      globeContainer.addEventListener("pointerleave", hideTooltip);
      window.addEventListener("message", (event) => {
        const data = event.data;
        if (!data || typeof data !== "object") return;
        if (data.type !== "wua-globe-sync") return;
        applyGlobeSelection(data.schoolId, { pauseRotation: false });
      });

      world.onPointHover((point) => {
        if (!point) {
          hideTooltip();
          return;
        }
        hoveredPoint = point;
        tooltip.innerHTML = point.tooltipHtml;
        tooltip.classList.add("visible");
        updateTooltipPosition();
      });
      world.onPointClick((point) => {
        if (!point) return;
        applyGlobeSelection(point.id, { pauseRotation: true });
        window.parent.postMessage({ type: "wua-globe-select", schoolId: point.id }, "*");
      });

      applyGlobeSelection(null, { pauseRotation: false });
      world.pointOfView(
        payload.focus ?? { lat: 16, lng: -20, altitude: 2.15 },
        payload.focus ? 1500 : 0,
      );
    </script>
  </body>
</html>`;
}

function rankingSourceFromUniversity(university: UniversityRecord): RankingDataSource {
  const source = String(university.ranking.source ?? "").toLowerCase();
  if (source.includes("usnews") || source.includes("us news")) return "usnews";
  if (source.includes("qs")) return "qs";
  return university.countryCode === "USA" ? "usnews" : "qs";
}

function rankingSourceLabel(source: RankingDataSource): string {
  return source === "usnews"
    ? "USNews National Universities (Undergraduate)"
    : "QS World University Rankings";
}

function rankingSourceShortLabel(source: RankingDataSource): string {
  return source === "usnews" ? "USNews" : "QS";
}

function applyRankingOverrides(
  universities: UniversityRecord[],
  overrides: RankingOverrides,
): UniversityRecord[] {
  return universities.map((university) => {
    const primarySource = rankingSourceFromUniversity(university);
    const override = overrides[primarySource][university.id];
    if (!override || override.rank === null) return university;
    return {
      ...university,
      ranking: {
        source: rankingSourceLabel(primarySource),
        year: override.year ?? university.ranking.year,
        value: override.rank,
      },
    };
  });
}

function buildSchoolImportIndex(universities: UniversityRecord[]): SchoolImportIndex {
  const byId = new Map<string, UniversityRecord>();
  const aliasToIds = new Map<string, Set<string>>();

  universities.forEach((university) => {
    byId.set(university.id, university);
    const aliases = [
      university.id,
      university.name,
      university.nameZh,
      university.shortName,
      ...(university.searchAliases ?? []),
    ].filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
    aliases.forEach((alias) => {
      const key = normalizeAliasToken(alias);
      if (!key) return;
      if (!aliasToIds.has(key)) aliasToIds.set(key, new Set());
      aliasToIds.get(key)?.add(university.id);
    });
  });

  return { byId, aliasToIds };
}

function resolveSchoolIdFromRow(
  row: RankingImportRow,
  index: SchoolImportIndex,
  idColumn: string | null,
  nameColumn: string | null,
): {
  schoolId: string | null;
  mode?: "id" | "name";
  reason?: "missing-name" | "name-not-found" | "name-ambiguous";
} {
  if (idColumn) {
    const rawId = asNonEmptyString(row[idColumn]);
    if (rawId && index.byId.has(rawId)) {
      return { schoolId: rawId, mode: "id" };
    }
  }

  if (!nameColumn) return { schoolId: null, reason: "missing-name" };
  const name = asNonEmptyString(row[nameColumn]);
  if (!name) return { schoolId: null, reason: "missing-name" };

  const matched = index.aliasToIds.get(normalizeAliasToken(name));
  if (!matched || matched.size === 0) return { schoolId: null, reason: "name-not-found" };
  if (matched.size > 1) return { schoolId: null, reason: "name-ambiguous" };

  return { schoolId: [...matched][0], mode: "name" };
}

function mapCountryLabel(name: string): string {
  return COUNTRY_LABEL_ZH[name] ?? name;
}

function normalizeCountryPreferenceToken(value: string): string {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "");
}

function enrichUniversities(universities: UniversityRecord[]): EnrichedUniversity[] {
  return universities.map((university) => ({
    ...university,
    searchAliases: buildSearchAliases(university),
    overallScore: computeOverallScore(university),
  }));
}

function parseNumberInput(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function calendarEventTypeLabel(type: ApplicationCalendarEvent["type"]): string {
  if (type === "deadline") return "截止";
  if (type === "decision") return "放榜";
  if (type === "waitlist_follow") return "WL 跟进";
  if (type === "defer_follow") return "Defer 跟进";
  return "申请事件";
}

function daysLeftText(daysLeft: number): string {
  if (daysLeft < 0) return `已超期 ${Math.abs(daysLeft)} 天`;
  if (daysLeft === 0) return "今天";
  return `还有 ${daysLeft} 天`;
}

function readStoredStringArray(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function readStoredCalendarView(): CalendarViewMode {
  if (typeof window === "undefined") return "month";
  const raw = window.localStorage.getItem(STORAGE_CALENDAR_VIEW_KEY);
  return raw === "list" ? "list" : "month";
}

function readStoredApplications(): ApplicationSchoolRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_APPLICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    const isChannel = (value: unknown): value is ApplicationChannel =>
      value === "ED" ||
      value === "EA" ||
      value === "RD" ||
      value === "UC" ||
      value === "UCAS" ||
      value === "CUSTOM";

    const isStatus = (value: unknown): value is ApplicationStatus =>
      value === "planning" ||
      value === "submitted" ||
      value === "offer" ||
      value === "defer" ||
      value === "waitlist" ||
      value === "reject";

    return parsed
      .filter((item): item is ApplicationSchoolRecord => {
        if (!item || typeof item !== "object") return false;
        return (
          typeof item.id === "string" &&
          typeof item.schoolId === "string" &&
          isChannel((item as ApplicationSchoolRecord).channel)
        );
      })
      .map((item, index) => ({
        id: item.id,
        schoolId: item.schoolId,
        channel: item.channel,
        customChannelName: item.customChannelName ?? "",
        deadlineDate: item.deadlineDate ?? null,
        decisionDate: item.decisionDate ?? null,
        waitlistFollowDate: item.waitlistFollowDate ?? null,
        deferFollowDate: item.deferFollowDate ?? null,
        submittedAt: typeof item.submittedAt === "string" ? item.submittedAt : null,
        status: isStatus(item.status) ? item.status : "planning",
        sortOrder:
          typeof item.sortOrder === "number" && Number.isFinite(item.sortOrder)
            ? item.sortOrder
            : index,
        createdAt: typeof item.createdAt === "string" ? item.createdAt : dayjs().toISOString(),
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : dayjs().toISOString(),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return [];
  }
}

function readStoredStage4(): Stage4State {
  const fallback: Stage4State = {
    archiveRootPath: null,
    essays: [],
    submissions: [],
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_STAGE4_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Stage4State>;

    const essays = Array.isArray(parsed.essays)
      ? parsed.essays
          .filter((item): item is EssayRecord => {
            if (!item || typeof item !== "object") return false;
            return (
              typeof item.id === "string" &&
              typeof item.schoolName === "string" &&
              typeof item.originalFileName === "string" &&
              typeof item.storedFileName === "string" &&
              typeof item.storedPath === "string"
            );
          })
          .map((item) => ({
            id: item.id,
            schoolId: typeof item.schoolId === "string" ? item.schoolId : null,
            schoolName: item.schoolName,
            channel: item.channel ?? null,
            essayType:
              item.essayType === "personal" ||
              item.essayType === "supplemental" ||
              item.essayType === "other"
                ? item.essayType
                : "other",
            recognitionMode:
              item.recognitionMode === "structured" ||
              item.recognitionMode === "fuzzy" ||
              item.recognitionMode === "manual" ||
              item.recognitionMode === "unknown"
                ? item.recognitionMode
                : "unknown",
            recognitionConfidence:
              typeof item.recognitionConfidence === "number" &&
              Number.isFinite(item.recognitionConfidence)
                ? Math.round(item.recognitionConfidence)
                : 0,
            originalFileName: item.originalFileName,
            storedFileName: item.storedFileName,
            storedPath: item.storedPath,
            note: typeof item.note === "string" ? item.note : "",
            version:
              typeof item.version === "number" && Number.isFinite(item.version)
                ? Math.max(1, Math.round(item.version))
                : 1,
            usedForApplication: item.usedForApplication !== false,
            uploadedAt: typeof item.uploadedAt === "string" ? item.uploadedAt : dayjs().toISOString(),
            updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : dayjs().toISOString(),
          }))
      : [];

    const submissions = Array.isArray(parsed.submissions)
      ? parsed.submissions
          .filter((item): item is SubmissionLogRecord => {
            if (!item || typeof item !== "object") return false;
            return (
              typeof item.id === "string" &&
              typeof item.applicationId === "string" &&
              typeof item.schoolId === "string" &&
              typeof item.schoolName === "string" &&
              (item.channel === "ED" ||
                item.channel === "EA" ||
                item.channel === "RD" ||
                item.channel === "UCAS" ||
                item.channel === "CUSTOM")
            );
          })
          .map((item) => ({
            id: item.id,
            applicationId: item.applicationId,
            schoolId: item.schoolId,
            schoolName: item.schoolName,
            channel: item.channel,
            submittedAt: typeof item.submittedAt === "string" ? item.submittedAt : dayjs().format("YYYY-MM-DD"),
            note: typeof item.note === "string" ? item.note : "",
          }))
      : [];

    return {
      archiveRootPath:
        typeof parsed.archiveRootPath === "string" && parsed.archiveRootPath.trim()
          ? parsed.archiveRootPath
          : null,
      essays,
      submissions,
    };
  } catch {
    return fallback;
  }
}

function readStoredStage5(): Stage5State {
  const fallback: Stage5State = {
    seasonLabel: `${dayjs().year()} 申请季`,
    studentName: "",
    reflection: "",
    shareTemplate: "classic",
    results: [],
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_STAGE5_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Stage5State>;

    const isChannel = (value: unknown): value is ApplicationChannel =>
      value === "ED" ||
      value === "EA" ||
      value === "RD" ||
      value === "UC" ||
      value === "UCAS" ||
      value === "CUSTOM";

    const results = Array.isArray(parsed.results)
      ? parsed.results
          .filter((item): item is AdmissionResultRecord => {
            if (!item || typeof item !== "object") return false;
            return (
              typeof item.id === "string" &&
              typeof item.applicationId === "string" &&
              typeof item.schoolId === "string" &&
              typeof item.schoolName === "string" &&
              isChannel(item.channel)
            );
          })
          .map((item) => ({
            id: item.id,
            applicationId: item.applicationId,
            schoolId: item.schoolId,
            schoolName: item.schoolName,
            channel: item.channel,
            status: normalizeResultStatus(item.status),
            followUpDate:
              typeof item.followUpDate === "string" && item.followUpDate.trim()
                ? item.followUpDate
                : null,
            followUpAction: typeof item.followUpAction === "string" ? item.followUpAction : "",
            screenshotFileName:
              typeof item.screenshotFileName === "string" && item.screenshotFileName.trim()
                ? item.screenshotFileName
                : null,
            screenshotPath:
              typeof item.screenshotPath === "string" && item.screenshotPath.trim()
                ? item.screenshotPath
                : null,
            updatedAt:
              typeof item.updatedAt === "string" && dayjs(item.updatedAt).isValid()
                ? item.updatedAt
                : dayjs().toISOString(),
          }))
      : [];

    return {
      seasonLabel:
        typeof parsed.seasonLabel === "string" && parsed.seasonLabel.trim()
          ? parsed.seasonLabel
          : fallback.seasonLabel,
      studentName: typeof parsed.studentName === "string" ? parsed.studentName : "",
      reflection: typeof parsed.reflection === "string" ? parsed.reflection : "",
      shareTemplate:
        parsed.shareTemplate === "classic" ||
        parsed.shareTemplate === "vibrant" ||
        parsed.shareTemplate === "dataviz"
          ? parsed.shareTemplate
          : "classic",
      results,
    };
  } catch {
    return fallback;
  }
}

function joinLocalPath(root: string, ...parts: string[]): string {
  const sep = root.includes("\\") ? "\\" : "/";
  const cleanRoot = root.replace(/[\\/]+$/g, "");
  const cleanParts = parts.map((item) => item.replace(/^[\\/]+|[\\/]+$/g, ""));
  return [cleanRoot, ...cleanParts].join(sep);
}

function isSubmittedStatus(status: ApplicationStatus): boolean {
  return status === "submitted" || status === "offer" || status === "defer" || status === "waitlist" || status === "reject";
}

function readStoredProfile(): StudentProfile {
  if (typeof window === "undefined") return DEFAULT_STUDENT_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_PROFILE_KEY);
    if (!raw) return DEFAULT_STUDENT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<StudentProfile>;
    const englishExam =
      parsed.englishExam === "none" ||
      parsed.englishExam === "toefl" ||
      parsed.englishExam === "ielts" ||
      parsed.englishExam === "duolingo"
        ? parsed.englishExam
        : DEFAULT_STUDENT_PROFILE.englishExam;
    const climatePreference =
      parsed.climatePreference === "any" ||
      parsed.climatePreference === "cold" ||
      parsed.climatePreference === "mild" ||
      parsed.climatePreference === "warm" ||
      parsed.climatePreference === "hot"
        ? parsed.climatePreference
        : DEFAULT_STUDENT_PROFILE.climatePreference;
    const employmentGoal =
      parsed.employmentGoal === "global" ||
      parsed.employmentGoal === "return_cn" ||
      parsed.employmentGoal === "local"
        ? parsed.employmentGoal
        : DEFAULT_STUDENT_PROFILE.employmentGoal;
    const cityPreference =
      parsed.cityPreference === "any" ||
      parsed.cityPreference === "large" ||
      parsed.cityPreference === "small"
        ? parsed.cityPreference
        : DEFAULT_STUDENT_PROFILE.cityPreference;
    const gradeLevel =
      parsed.gradeLevel === 10 || parsed.gradeLevel === 11 || parsed.gradeLevel === 12
        ? parsed.gradeLevel
        : null;
    const schoolSystem =
      parsed.schoolSystem === "domestic" ||
      parsed.schoolSystem === "international" ||
      parsed.schoolSystem === "a_level" ||
      parsed.schoolSystem === "ib" ||
      parsed.schoolSystem === "us_high" ||
      parsed.schoolSystem === "other"
        ? parsed.schoolSystem
        : DEFAULT_STUDENT_PROFILE.schoolSystem;

    const sanitizeNum = (value: unknown): number | null =>
      typeof value === "number" && Number.isFinite(value) ? value : null;

    const courses = Array.isArray(parsed.courses)
      ? parsed.courses
          .filter((item): item is CourseItem => {
            if (!item || typeof item !== "object") return false;
            return (
              (item.curriculum === "AP" ||
                item.curriculum === "IB" ||
                item.curriculum === "A-Level") &&
              typeof item.subject === "string" &&
              typeof item.score === "string"
            );
          })
          .map((item) => ({
            id: typeof item.id === "string" ? item.id : createLocalId("course"),
            curriculum: item.curriculum,
            subject: item.subject,
            score: item.score,
          }))
      : [];

    const activities = Array.isArray(parsed.activities)
      ? parsed.activities
          .filter((item): item is ActivityItem => {
            if (!item || typeof item !== "object") return false;
            return (
              typeof item.name === "string" &&
              typeof item.startDate === "string" &&
              typeof item.endDate === "string" &&
              typeof item.roleLevel === "number" &&
              typeof item.impactLevel === "number"
            );
          })
          .map((item) => ({
            id: typeof item.id === "string" ? item.id : createLocalId("activity"),
            type: item.type ?? "other",
            name: item.name,
            startDate: item.startDate,
            endDate: item.endDate,
            hours: sanitizeNum(item.hours),
            roleLevel: clamp(Math.round(item.roleLevel), 0, 4),
            impactLevel: clamp(Math.round(item.impactLevel), 0, 4),
          }))
      : [];

    const awards = Array.isArray(parsed.awards)
      ? parsed.awards
          .filter((item): item is AwardItem => {
            if (!item || typeof item !== "object") return false;
            return (
              typeof item.name === "string" &&
              typeof item.date === "string" &&
              typeof item.level === "number" &&
              typeof item.weight === "number" &&
              typeof item.subject === "string"
            );
          })
          .map((item) => ({
            id: typeof item.id === "string" ? item.id : createLocalId("award"),
            name: item.name,
            date: item.date,
            level: clamp(Math.round(item.level), 0, 4),
            weight: clamp(Math.round(item.weight), 0, 4),
            subject: item.subject,
            screenshotName:
              typeof item.screenshotName === "string" ? item.screenshotName : undefined,
          }))
      : [];

    const researchItems = Array.isArray(parsed.researchItems)
      ? parsed.researchItems
          .filter((item): item is ResearchItem => {
            if (!item || typeof item !== "object") return false;
            return (
              typeof item.name === "string" &&
              typeof item.startDate === "string" &&
              typeof item.endDate === "string" &&
              typeof item.level === "number"
            );
          })
          .map((item) => ({
            id: typeof item.id === "string" ? item.id : createLocalId("research"),
            type: item.type ?? "other",
            name: item.name,
            startDate: item.startDate,
            endDate: item.endDate,
            level: clamp(Math.round(item.level), 0, 4),
          }))
      : [];

    return {
      gpa: sanitizeNum(parsed.gpa),
      gpaScale: sanitizeNum(parsed.gpaScale),
      englishExam,
      englishScore: sanitizeNum(parsed.englishScore),
      englishSubscores: {
        listening: sanitizeNum(parsed.englishSubscores?.listening),
        reading: sanitizeNum(parsed.englishSubscores?.reading),
        speaking: sanitizeNum(parsed.englishSubscores?.speaking),
        writing: sanitizeNum(parsed.englishSubscores?.writing),
      },
      sat: sanitizeNum(parsed.sat),
      act: sanitizeNum(parsed.act),
      courses,
      gradeLevel,
      schoolSystem,
      gradeRankPercent: sanitizeNum(parsed.gradeRankPercent),
      classRankPercent: sanitizeNum(parsed.classRankPercent),
      honorsCount: sanitizeNum(parsed.honorsCount),
      apCount: sanitizeNum(parsed.apCount),
      ibCount: sanitizeNum(parsed.ibCount),
      aLevelCount: sanitizeNum(parsed.aLevelCount),
      courseRigor: sanitizeNum(parsed.courseRigor),
      activities,
      awards,
      researchItems,
      activityLevel:
        typeof parsed.activityLevel === "number" && Number.isFinite(parsed.activityLevel)
          ? clamp(Math.round(parsed.activityLevel), 0, 4)
          : DEFAULT_STUDENT_PROFILE.activityLevel,
      awardLevel:
        typeof parsed.awardLevel === "number" && Number.isFinite(parsed.awardLevel)
          ? clamp(Math.round(parsed.awardLevel), 0, 4)
          : DEFAULT_STUDENT_PROFILE.awardLevel,
      researchLevel:
        typeof parsed.researchLevel === "number" && Number.isFinite(parsed.researchLevel)
          ? clamp(Math.round(parsed.researchLevel), 0, 4)
          : DEFAULT_STUDENT_PROFILE.researchLevel,
      intendedCountries: Array.isArray(parsed.intendedCountries)
        ? parsed.intendedCountries.filter((item): item is string => typeof item === "string")
        : [],
      intendedMajor:
        typeof parsed.intendedMajor === "string"
          ? parsed.intendedMajor
          : DEFAULT_STUDENT_PROFILE.intendedMajor,
      climatePreference,
      safetyPriority:
        typeof parsed.safetyPriority === "number" && Number.isFinite(parsed.safetyPriority)
          ? clamp(Math.round(parsed.safetyPriority), 0, 100)
          : DEFAULT_STUDENT_PROFILE.safetyPriority,
      annualBudgetUsd: sanitizeNum(parsed.annualBudgetUsd),
      employmentGoal,
      cityPreference,
    };
  } catch {
    return DEFAULT_STUDENT_PROFILE;
  }
}

function formatRank(university: UniversityRecord): string {
  const normalizedSource = String(university.ranking.source ?? "").toLowerCase();
  const source = normalizedSource.includes("usnews") || normalizedSource.includes("us news")
    ? "US News"
    : normalizedSource.includes("qs")
      ? "QS"
      : university.countryCode === "USA"
        ? "US News"
        : "QS";
  const rankValue = university.ranking.value ? `#${university.ranking.value}` : "暂无";
  return `${source} ${rankValue}`;
}

function formatRankingSource(university: UniversityRecord): string {
  const normalizedSource = String(university.ranking.source ?? "").toLowerCase();
  if (normalizedSource.includes("usnews") || normalizedSource.includes("us news")) {
    return "US News National Universities";
  }
  if (normalizedSource.includes("qs")) {
    return "QS World University Rankings";
  }
  return university.countryCode === "USA"
    ? "US News National Universities"
    : "QS World University Rankings";
}

function formatMaybePeople(value: number): string {
  return Number.isFinite(value) && value > 0 ? compactPeople(value) : "暂无可靠公开数据";
}

function formatMaybeUsd(value: number): string {
  return Number.isFinite(value) && value > 0
    ? `$${numberWithCommas(Math.round(value))}`
    : "暂无可靠公开数据";
}

function formatMaybePercent(value: number): string {
  return Number.isFinite(value) && value >= 0 ? `${Math.round(value)}%` : "暂无可靠公开数据";
}

function formatMaybeScore(value: number): string {
  return Number.isFinite(value) && value >= 0 ? `${Math.round(value)}/100` : "暂无可靠公开数据";
}

function formatMaybeRatio(value: number): string {
  return Number.isFinite(value) && value > 0 ? `${Math.round(value)}:1` : "暂无可靠公开数据";
}

function formatMaybeList(values: string[]): string {
  return Array.isArray(values) && values.length > 0
    ? values.join(" / ")
    : "暂无可靠公开数据";
}

function formatMaybeTuitionRange(range: number[]): string {
  if (!Array.isArray(range) || range.length < 2) return "暂无可靠公开数据";
  const low = Number(range[0]);
  const high = Number(range[1]);
  if (Number.isFinite(low) && Number.isFinite(high) && low === 0 && high === 0) {
    return "免学费";
  }
  if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high <= 0) {
    return "暂无可靠公开数据";
  }
  return usdRange(Math.min(low, high), Math.max(low, high));
}

function oneLine(text: string): string {
  const plain = text.replace(/\s+/g, " ").trim();
  return plain.length <= 92 ? plain : `${plain.slice(0, 92)}...`;
}

function displayScore(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return String(Math.round(value));
}

function createLocalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeFileNameToken(value: string): string {
  return String(value)
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function App() {
  const shellRef = useRef<HTMLElement | null>(null);
  const mapPanelRef = useRef<HTMLElement | null>(null);
  const globeFrameRef = useRef<HTMLIFrameElement | null>(null);
  const essayRenameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const usnewsImportInputRef = useRef<HTMLInputElement | null>(null);
  const qsImportInputRef = useRef<HTMLInputElement | null>(null);
  const cameraAnimationFrameRef = useRef<number | null>(null);
  const cameraCenterRef = useRef<[number, number]>([8, 20]);
  const cameraZoomRef = useRef(1.04);
  const reminderHideTimerRef = useRef<number | null>(null);
  const detailedMapProbeRequestRef = useRef(0);
  const globeMapProbeRequestRef = useRef(0);

  const [activeTab, setActiveTab] = useState<AppTab>("map");
  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(() => readStoredUiLanguage());
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [dimension, setDimension] = useState<ScoreDimension>("overall");
  const [countryFilter, setCountryFilter] = useState("all");
  const [climateFilter, setClimateFilter] = useState("all");
  const [minScore, setMinScore] = useState(55);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverState, setHoverState] = useState<HoverState>(null);
  const [center, setCenter] = useState<[number, number]>([8, 20]);
  const [zoom, setZoom] = useState(1.04);

  const [profile, setProfile] = useState<StudentProfile>(() => readStoredProfile());
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    readStoredStringArray(STORAGE_FAVORITES_KEY),
  );
  const [compareIds, setCompareIds] = useState<string[]>(() =>
    readStoredStringArray(STORAGE_COMPARE_KEY),
  );
  const [applications, setApplications] = useState<ApplicationSchoolRecord[]>(() =>
    readStoredApplications(),
  );
  const [stage4State, setStage4State] = useState<Stage4State>(() => readStoredStage4());
  const [stage5State, setStage5State] = useState<Stage5State>(() => readStoredStage5());
  const [calendarViewMode, setCalendarViewMode] = useState<CalendarViewMode>(() =>
    readStoredCalendarView(),
  );
  const [calendarCursor, setCalendarCursor] = useState(() => dayjs().startOf("month"));
  const [calendarSelectedDate, setCalendarSelectedDate] = useState(() =>
    dayjs().format("YYYY-MM-DD"),
  );
  const [calendarListSort, setCalendarListSort] = useState<CalendarListSort>("date");
  const [draggingApplicationId, setDraggingApplicationId] = useState<string | null>(null);
  const [courseDraft, setCourseDraft] = useState<Omit<CourseItem, "id">>({
    curriculum: "AP",
    subject: "",
    score: "",
  });
  const [activityDraft, setActivityDraft] = useState<Omit<ActivityItem, "id">>({
    type: "research",
    name: "",
    startDate: "",
    endDate: "",
    hours: null,
    roleLevel: 1,
    impactLevel: 1,
  });
  const [awardDraft, setAwardDraft] = useState<Omit<AwardItem, "id">>({
    name: "",
    date: "",
    level: 1,
    weight: 1,
    subject: "",
    screenshotName: undefined,
  });
  const [researchDraft, setResearchDraft] = useState<Omit<ResearchItem, "id">>({
    type: "research",
    name: "",
    startDate: "",
    endDate: "",
    level: 1,
  });
  const [stage4Message, setStage4Message] = useState("");
  const [stage4Error, setStage4Error] = useState("");
  const [stage4Syncing, setStage4Syncing] = useState(false);
  const [stage4LastSyncedAt, setStage4LastSyncedAt] = useState<string | null>(null);
  const [webArchiveRootHandle, setWebArchiveRootHandle] = useState<BrowserDirectoryHandle | null>(
    null,
  );
  const [stage4BackendMode, setStage4BackendMode] = useState<"electron" | "browser-dir" | "local-only">(
    "local-only",
  );
  const [essayDropActive, setEssayDropActive] = useState(false);
  const [exportingArchive, setExportingArchive] = useState(false);
  const [assessmentDocMessage, setAssessmentDocMessage] = useState("");
  const [inlineReminder, setInlineReminder] = useState("");
  const [stage5Message, setStage5Message] = useState("");
  const [stage5Error, setStage5Error] = useState("");
  const [exportingSeasonSummary, setExportingSeasonSummary] = useState(false);
  const [exportingShareImage, setExportingShareImage] = useState<"png" | "jpg" | null>(null);
  const [mapDisplayMode, setMapDisplayMode] = useState<MapDisplayMode>(() =>
    readStoredMapDisplayMode(),
  );
  const [detailedMapReachability, setDetailedMapReachability] =
    useState<DetailedMapReachability>("idle");
  const [globeMapReachability, setGlobeMapReachability] =
    useState<GlobeMapReachability>("idle");
  const [detailedMapProbeVersion, setDetailedMapProbeVersion] = useState(0);
  const [globeMapProbeVersion, setGlobeMapProbeVersion] = useState(0);
  const [detailedMapScope, setDetailedMapScope] = useState<DetailedMapScope>(() =>
    readStoredDetailedMapScope(),
  );
  const [rankingOverrides, setRankingOverrides] = useState<RankingOverrides>(() =>
    readStoredRankingOverrides(),
  );
  const [globeFrameLoadVersion, setGlobeFrameLoadVersion] = useState(0);
  const [rankingImportMessage, setRankingImportMessage] = useState("");
  const [rankingImportError, setRankingImportError] = useState("");
  const [rankingImportPreview, setRankingImportPreview] =
    useState<RankingImportPreview | null>(null);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => readBrowserAiSettings());
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [aiSettingsSaving, setAiSettingsSaving] = useState(false);
  const [aiSettingsMessage, setAiSettingsMessage] = useState("");
  const [aiSettingsError, setAiSettingsError] = useState("");
  const [mapAiRequest, setMapAiRequest] = useState("");
  const [mapAiState, setMapAiState] = useState<AiPanelState<AiMapFilterResult>>({
    loading: false,
    error: "",
    result: null,
  });
  const [schoolFitAiState, setSchoolFitAiState] = useState<AiPanelState<AiSchoolFitResult>>({
    loading: false,
    error: "",
    result: null,
  });
  const [schoolFitAiFingerprint, setSchoolFitAiFingerprint] = useState("");
  const [assessmentAiState, setAssessmentAiState] = useState<AiPanelState<AiAssessmentResult>>({
    loading: false,
    error: "",
    result: null,
  });
  const [assessmentAiFingerprint, setAssessmentAiFingerprint] = useState("");
  const [calendarAiState, setCalendarAiState] = useState<AiPanelState<AiCalendarResult>>({
    loading: false,
    error: "",
    result: null,
  });
  const [calendarAiFingerprint, setCalendarAiFingerprint] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(favoriteIds));
  }, [favoriteIds]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_COMPARE_KEY, JSON.stringify(compareIds));
  }, [compareIds]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_APPLICATIONS_KEY, JSON.stringify(applications));
  }, [applications]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_CALENDAR_VIEW_KEY, calendarViewMode);
  }, [calendarViewMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_STAGE4_KEY, JSON.stringify(stage4State));
  }, [stage4State]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_STAGE5_KEY, JSON.stringify(stage5State));
  }, [stage5State]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_MAP_DISPLAY_MODE_KEY, mapDisplayMode);
  }, [mapDisplayMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_DETAILED_MAP_SCOPE_KEY, detailedMapScope);
  }, [detailedMapScope]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;

    const loadSettings = async () => {
      try {
        const loaded = window.desktop?.loadAiSettings
          ? await window.desktop.loadAiSettings()
          : readBrowserAiSettings();
        if (!active) return;
        setAiSettings(sanitizeAiSettings(loaded));
      } catch (error) {
        if (!active) return;
        setAiSettings(readBrowserAiSettings());
        setAiSettingsError(
          `AI 设置读取失败：${error instanceof Error ? error.message : "未知错误"}`,
        );
      }
    };

    void loadSettings();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setSchoolFitAiState((prev) =>
      prev.result ? { loading: false, error: "", result: null } : prev,
    );
    setSchoolFitAiFingerprint("");
  }, [selectedId]);

  useEffect(() => {
    if (mapDisplayMode !== "detailed") {
      setDetailedMapReachability("idle");
      return;
    }

    const requestId = detailedMapProbeRequestRef.current + 1;
    detailedMapProbeRequestRef.current = requestId;
    let active = true;
    setDetailedMapReachability("checking");

    void probeDetailedMapAvailability()
      .then((available) => {
        if (!active || detailedMapProbeRequestRef.current !== requestId) return;
        if (available) {
          setDetailedMapReachability("available");
          return;
        }
        setDetailedMapReachability("fallback");
      })
      .catch(() => {
        if (!active || detailedMapProbeRequestRef.current !== requestId) return;
        setDetailedMapReachability("fallback");
      });

    return () => {
      active = false;
    };
  }, [mapDisplayMode, detailedMapProbeVersion]);

  useEffect(() => {
    if (mapDisplayMode !== "globe") {
      setGlobeMapReachability("idle");
      return;
    }

    const requestId = globeMapProbeRequestRef.current + 1;
    globeMapProbeRequestRef.current = requestId;
    let active = true;
    setGlobeMapReachability("checking");

    void probeGlobeMapAvailability()
      .then((available) => {
        if (!active || globeMapProbeRequestRef.current !== requestId) return;
        if (available) {
          setGlobeMapReachability("available");
          return;
        }
        setGlobeMapReachability("fallback");
      })
      .catch(() => {
        if (!active || globeMapProbeRequestRef.current !== requestId) return;
        setGlobeMapReachability("fallback");
      });

    return () => {
      active = false;
    };
  }, [mapDisplayMode, globeMapProbeVersion]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      STORAGE_RANKING_OVERRIDES_KEY,
      JSON.stringify(rankingOverrides),
    );
  }, [rankingOverrides]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    LEGACY_STORAGE_RANKING_OVERRIDES_KEYS.forEach((key) => {
      window.localStorage.removeItem(key);
    });
  }, []);

  useEffect(() => {
    cameraCenterRef.current = center;
  }, [center]);

  useEffect(() => {
    cameraZoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    return () => {
      if (cameraAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(cameraAnimationFrameRef.current);
      }
      if (reminderHideTimerRef.current !== null) {
        window.clearTimeout(reminderHideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_UI_LANGUAGE_KEY, uiLanguage);
    }
    applyUiLanguage(shellRef.current, uiLanguage);
  });

  const allUniversities = useMemo<EnrichedUniversity[]>(
    () => enrichUniversities(applyRankingOverrides(data.universities, rankingOverrides)),
    [rankingOverrides],
  );

  const allById = useMemo(
    () => new Map(allUniversities.map((university) => [university.id, university])),
    [allUniversities],
  );
  const schoolImportIndex = useMemo(
    () => buildSchoolImportIndex(allUniversities),
    [allUniversities],
  );
  const importedRankingCount = useMemo(
    () =>
      Object.keys(rankingOverrides.usnews).length +
      Object.keys(rankingOverrides.qs).length,
    [rankingOverrides],
  );
  const rankingImportedAtText = rankingOverrides.updatedAt
    ? dayjs(rankingOverrides.updatedAt).format("YYYY-MM-DD HH:mm:ss")
    : "未导入";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || typeof payload !== "object") return;
      const messageType = (payload as { type?: string }).type;
      if (messageType !== "wua-detailed-map-select" && messageType !== "wua-globe-select") {
        return;
      }
      const schoolId = (payload as { schoolId?: string }).schoolId;
      if (!schoolId) return;
      const university = allById.get(schoolId);
      if (!university) return;
      setSelectedId(university.id);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [allById]);

  function downloadRankingTemplate(source: RankingDataSource): void {
    const rows = allUniversities
      .filter((university) => rankingSourceMatchesUniversity(source, university))
      .slice()
      .sort((a, b) => {
        const rankA = typeof a.ranking.value === "number" ? a.ranking.value : 999999;
        const rankB = typeof b.ranking.value === "number" ? b.ranking.value : 999999;
        if (rankA !== rankB) return rankA - rankB;
        return (a.nameZh ?? a.name).localeCompare(b.nameZh ?? b.name, "zh-CN");
      })
      .map((university) =>
        [
          csvCell(university.id),
          csvCell(university.name),
          "",
          csvCell(String(dayjs().year())),
        ].join(","),
      );

    const header = "id,name,rank,year";
    const content = `\uFEFF${[header, ...rows].join("\n")}\n`;
    const fileName =
      source === "usnews" ? "USNews_排名导入模板.csv" : "QS_排名导入模板.csv";
    downloadTextFile(fileName, content, "text/csv;charset=utf-8");
    setRankingImportError("");
    setRankingImportMessage(
      `已下载 ${rankingSourceShortLabel(
        source,
      )} 导入模板。请填写 rank（和可选 year）后再点击导入按钮。`,
    );
  }

  async function buildRankingImportPreview(
    source: RankingDataSource,
    file: File,
  ): Promise<RankingImportPreview> {
    const text = await file.text();
    const rows = parseRankingRows(file.name, text);
    if (rows.length === 0) {
      throw new Error("导入文件为空，或格式不支持（请使用 CSV/TSV/JSON）。");
    }

    const headers = Object.keys(rows[0]);
    const idColumn = findHeaderByCandidates(headers, [
      "id",
      "school_id",
      "university_id",
      "uid",
    ]);
    const nameColumn = findHeaderByCandidates(headers, [
      "name",
      "school_name",
      "university",
      "university_name",
      "学校",
      "学校名称",
      "大学",
    ]);
    const rankColumn = findHeaderByCandidates(
      headers,
      source === "usnews"
        ? ["usnews_rank", "usnews", "rank", "ranking", "排名", "名次"]
        : ["qs_rank", "qs", "rank", "ranking", "排名", "名次"],
    );
    const yearColumn = findHeaderByCandidates(headers, [
      "year",
      "ranking_year",
      "年份",
      "年度",
    ]);

    if (!rankColumn) {
      throw new Error("未找到排名列，请确认包含 `rank`/`ranking`/`排名` 或对应的 USNews/QS 列。");
    }

    const updates: Record<string, RankingOverrideEntry> = {};
    const matchedRows: RankingImportMatchedRow[] = [];
    const unmatchedRows: RankingImportUnmatchedRow[] = [];
    let skippedWithoutRank = 0;
    let validRankRows = 0;

    rows.forEach((row, index) => {
      const rank = parseRankValue(row[rankColumn]);
      if (rank === null) {
        skippedWithoutRank += 1;
        return;
      }
      validRankRows += 1;

      const resolved = resolveSchoolIdFromRow(row, schoolImportIndex, idColumn, nameColumn);
      if (!resolved.schoolId) {
        unmatchedRows.push({
          row: index + 2,
          reason:
            resolved.reason === "name-ambiguous"
              ? "学校名匹配到多个学校"
              : resolved.reason === "name-not-found"
                ? "学校名未匹配到系统学校"
                : "缺少学校名称或学校ID",
          schoolField: nameColumn ? asNonEmptyString(row[nameColumn]) : null,
        });
        return;
      }

      const university = allById.get(resolved.schoolId);
      if (!university) {
        unmatchedRows.push({
          row: index + 2,
          reason: "学校ID存在但未在当前数据集中找到",
          schoolField: resolved.schoolId,
        });
        return;
      }

      if (!rankingSourceMatchesUniversity(source, university)) {
        unmatchedRows.push({
          row: index + 2,
          reason:
            source === "usnews"
              ? "USNews 导入仅支持美国学校"
              : "QS 导入仅支持非美国学校",
          schoolField: university.nameZh ?? university.name,
        });
        return;
      }

      const year = yearColumn ? asNonEmptyString(row[yearColumn]) : null;
      updates[resolved.schoolId] = {
        rank,
        year,
      };

      matchedRows.push({
        row: index + 2,
        schoolId: resolved.schoolId,
        schoolName: university.nameZh ?? university.name,
        rank,
        year,
        mode: resolved.mode ?? "name",
        previousRank:
          typeof university.ranking.value === "number" && Number.isFinite(university.ranking.value)
            ? university.ranking.value
            : null,
      });
    });

    const updated = Object.keys(updates).length;
    if (updated === 0) {
      throw new Error("没有成功匹配到任何学校，请检查学校名/ID列是否正确。");
    }

    return {
      source,
      fileName: file.name,
      totalRows: rows.length,
      validRankRows,
      skippedWithoutRank,
      matchedRows,
      unmatchedRows,
      updates,
    };
  }

  function confirmRankingImport(): void {
    if (!rankingImportPreview) return;
    const updated = Object.keys(rankingImportPreview.updates).length;

    setRankingOverrides((prev) => ({
      ...prev,
      [rankingImportPreview.source]: {
        ...prev[rankingImportPreview.source],
        ...rankingImportPreview.updates,
      },
      updatedAt: new Date().toISOString(),
    }));

    const unmatchedHint =
      rankingImportPreview.unmatchedRows.length > 0
        ? `，未匹配 ${rankingImportPreview.unmatchedRows.length} 行（例如第 ${rankingImportPreview.unmatchedRows
            .slice(0, 3)
            .map((item) => item.row)
            .join("、")} 行）`
        : "";
    const skippedHint =
      rankingImportPreview.skippedWithoutRank > 0
        ? `，跳过无有效排名 ${rankingImportPreview.skippedWithoutRank} 行`
        : "";
    setRankingImportError("");
    setRankingImportMessage(
      `已导入 ${rankingSourceShortLabel(
        rankingImportPreview.source,
      )} 排名：成功更新 ${updated} 所学校${unmatchedHint}${skippedHint}。`,
    );
    setRankingImportPreview(null);
  }

  function triggerRankingImport(source: RankingDataSource): void {
    setRankingImportError("");
    setRankingImportMessage("");
    if (source === "usnews") {
      usnewsImportInputRef.current?.click();
      return;
    }
    qsImportInputRef.current?.click();
  }

  async function handleRankingFileChange(
    source: RankingDataSource,
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const preview = await buildRankingImportPreview(source, file);
      setRankingImportPreview(preview);
    } catch (error) {
      setRankingImportPreview(null);
      setRankingImportMessage("");
      setRankingImportError(
        error instanceof Error ? error.message : "导入失败，请检查文件格式。",
      );
    }
  }

  function resetRankingOverrides(): void {
    setRankingOverrides(EMPTY_RANKING_OVERRIDES);
    setRankingImportPreview(null);
    setRankingImportError("");
    setRankingImportMessage("已重置导入排名，恢复内置排名数据。");
  }

  const fuse = useMemo(
    () =>
      new Fuse(allUniversities, {
        includeScore: true,
        threshold: 0.3,
        ignoreLocation: true,
        minMatchCharLength: 2,
        keys: [
          "name",
          "nameZh",
          "shortName",
          "country",
          "countryZh",
          "city",
          "cityZh",
          "strongMajors",
          "searchAliases",
        ],
      }),
    [allUniversities],
  );

  const searched = useMemo(() => {
    const term = deferredQuery.trim();
    if (!term) return allUniversities;
    const normalizedTerm = normalizeSearchToken(term);

    const exact = allUniversities.filter((university) => {
      if (normalizeSearchToken(university.shortName) === normalizedTerm) return true;
      if (normalizeSearchToken(university.name) === normalizedTerm) return true;
      return (university.searchAliases ?? []).some((alias) => {
        const normalizedAlias = normalizeSearchToken(alias);
        if (!normalizedAlias) return false;
        if (normalizedAlias === normalizedTerm) return true;
        if (normalizedTerm.length >= 3 && normalizedAlias.includes(normalizedTerm)) return true;
        return false;
      });
    });

    if (exact.length > 0) return exact;
    return fuse.search(term).map((item) => item.item);
  }, [allUniversities, deferredQuery, fuse]);

  const filtered = useMemo(() => {
    return searched
      .filter((university) =>
        countryFilter === "all" ? true : university.countryCode === countryFilter,
      )
      .filter((university) =>
        climateFilter === "all" ? true : university.climate === climateFilter,
      )
      .filter((university) => scoreOfDimension(university, "overall") >= minScore);
  }, [searched, countryFilter, climateFilter, minScore]);
  const showDetailedNetworkMap = mapDisplayMode === "detailed";
  const showGlobeMap = mapDisplayMode === "globe";
  const renderedMapDisplayMode: MapDisplayMode = mapDisplayMode;

  useEffect(() => {
    if (!showGlobeMap) return;
    const frameWindow = globeFrameRef.current?.contentWindow;
    if (!frameWindow) return;
    frameWindow.postMessage(
      {
        type: "wua-globe-sync",
        schoolId: selectedId,
      },
      "*",
    );
  }, [showGlobeMap, selectedId, globeFrameLoadVersion]);

  const countries = useMemo(() => {
    const map = new Map<string, { zh: string; en: string }>();
    allUniversities.forEach((university) => {
      map.set(university.countryCode, {
        zh: university.countryZh ?? mapCountryLabel(university.country),
        en: university.country,
      });
    });
    return [...map.entries()].sort((a, b) => a[1].zh.localeCompare(b[1].zh, "zh-CN"));
  }, [allUniversities]);

  const matchBundle = useMemo(() => buildMatchBundle(allUniversities, profile), [allUniversities, profile]);
  const matchById = useMemo(
    () => new Map(matchBundle.results.map((item) => [item.universityId, item])),
    [matchBundle.results],
  );

  const recommendationResults = useMemo(() => {
    if (profile.intendedCountries.length === 0) return matchBundle.results;
    const preferred = new Set<string>();
    profile.intendedCountries.forEach((item) => {
      const raw = String(item ?? "").trim();
      if (!raw) return;
      preferred.add(raw.toUpperCase());
      preferred.add(normalizeCountryPreferenceToken(raw));
    });
    return matchBundle.results.filter((item) => {
      const university = allById.get(item.universityId);
      if (!university) return false;
      const code = String(university.countryCode ?? "").toUpperCase();
      if (preferred.has(code)) return true;
      const country = normalizeCountryPreferenceToken(university.country);
      const countryZh = normalizeCountryPreferenceToken(university.countryZh ?? "");
      return preferred.has(country) || preferred.has(countryZh);
    });
  }, [matchBundle.results, profile.intendedCountries, allById]);

  const grouped = useMemo(() => {
    const buckets: Record<MatchBand, typeof recommendationResults> = {
      safety: [],
      match: [],
      reach: [],
      risky: [],
    };
    // Group before truncating so top safety schools do not crowd out match/reach bands in the UI.
    recommendationResults.forEach((item) => {
      buckets[item.band].push(item);
    });
    const sortBucket = (items: typeof recommendationResults) =>
      [...items].sort((a, b) => {
        const bandDifficultyDiff = b.bandDifficulty - a.bandDifficulty;
        if (bandDifficultyDiff !== 0) return bandDifficultyDiff;
        const universityA = allById.get(a.universityId);
        const universityB = allById.get(b.universityId);
        const rankA =
          universityA && typeof universityA.ranking.value === "number"
            ? universityA.ranking.value
            : Number.POSITIVE_INFINITY;
        const rankB =
          universityB && typeof universityB.ranking.value === "number"
            ? universityB.ranking.value
            : Number.POSITIVE_INFINITY;
        if (rankA !== rankB) return rankA - rankB;
        const overallDiff = (universityB?.overallScore ?? 0) - (universityA?.overallScore ?? 0);
        if (overallDiff !== 0) return overallDiff;
        return b.matchScore - a.matchScore;
      });
    return {
      safety: sortBucket(buckets.safety).slice(0, 12),
      match: sortBucket(buckets.match).slice(0, 12),
      reach: sortBucket(buckets.reach).slice(0, 12),
      risky: sortBucket(buckets.risky).slice(0, 6),
    };
  }, [allById, recommendationResults]);

  const orderedFiltered = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (matchBundle.breakdown.isReady) {
        const matchA = matchById.get(a.id);
        const matchB = matchById.get(b.id);
        const hasMatchA = Boolean(matchA);
        const hasMatchB = Boolean(matchB);
        if (hasMatchA !== hasMatchB) return hasMatchA ? -1 : 1;
        if (matchA && matchB) {
          const bandPriorityDiff = MATCH_BAND_PRIORITY[matchA.band] - MATCH_BAND_PRIORITY[matchB.band];
          if (bandPriorityDiff !== 0) return bandPriorityDiff;
          const bandDifficultyDiff = matchB.bandDifficulty - matchA.bandDifficulty;
          if (bandDifficultyDiff !== 0) return bandDifficultyDiff;
          const matchScoreDiff = matchB.matchScore - matchA.matchScore;
          if (matchScoreDiff !== 0) return matchScoreDiff;
        }
      }
      const overallDiff = b.overallScore - a.overallScore;
      if (overallDiff !== 0) return overallDiff;
      const rankA =
        typeof a.ranking.value === "number" && Number.isFinite(a.ranking.value)
          ? a.ranking.value
          : Number.POSITIVE_INFINITY;
      const rankB =
        typeof b.ranking.value === "number" && Number.isFinite(b.ranking.value)
          ? b.ranking.value
          : Number.POSITIVE_INFINITY;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });
  }, [filtered, matchBundle.breakdown.isReady, matchById]);

  const selected = useMemo(
    () =>
      orderedFiltered.find((university) => university.id === selectedId) ??
      orderedFiltered[0] ??
      null,
    [orderedFiltered, selectedId],
  );
  const applicationSchoolIdSet = useMemo(
    () => new Set(applications.map((item) => item.schoolId)),
    [applications],
  );

  const hovered = useMemo(
    () =>
      hoverState
        ? orderedFiltered.find((university) => university.id === hoverState.id) ?? null
        : null,
    [orderedFiltered, hoverState],
  );

  const detailedMapDocument = useMemo(
    () =>
      buildDetailedMapDocument({
        universities: orderedFiltered,
        selected: detailedMapScope === "global" ? null : selected,
        dimension,
        scope: detailedMapScope,
      }),
    [orderedFiltered, selected, dimension, detailedMapScope],
  );
  const globeMapDocument = useMemo(
    () =>
      buildGlobeMapDocument({
        universities: orderedFiltered,
        selected: null,
        dimension,
        applicationSchoolIds: applicationSchoolIdSet,
      }),
    [orderedFiltered, dimension, applicationSchoolIdSet],
  );

  const favorites = useMemo(
    () =>
      favoriteIds
        .map((id) => allById.get(id))
        .filter((university): university is EnrichedUniversity => Boolean(university)),
    [favoriteIds, allById],
  );

  const compareUniversities = useMemo(
    () =>
      compareIds
        .map((id) => allById.get(id))
        .filter((university): university is EnrichedUniversity => Boolean(university)),
    [compareIds, allById],
  );
  const aiRecommendationCandidates = useMemo(
    () =>
      recommendationResults
        .slice(0, 12)
        .map((match) => {
          const university = allById.get(match.universityId);
          if (!university) return null;
          return { university, match };
        })
        .filter(
          (
            item,
          ): item is {
            university: EnrichedUniversity;
            match: typeof recommendationResults[number];
          } => Boolean(item),
        ),
    [recommendationResults, allById],
  );

  const applicationsSorted = useMemo(
    () => [...applications].sort((a, b) => a.sortOrder - b.sortOrder),
    [applications],
  );
  const archiveRootPath = stage4State.archiveRootPath;
  const essayRecords = stage4State.essays;
  const submissionLogs = stage4State.submissions;

  const applicationBySchoolId = useMemo(
    () => new Map(applicationsSorted.map((item) => [item.schoolId, item])),
    [applicationsSorted],
  );

  const applicationUniversities = useMemo(
    () =>
      applicationsSorted
        .map((application) => {
          const university = allById.get(application.schoolId);
          if (!university) return null;
          return { application, university };
        })
        .filter(
          (
            item,
          ): item is {
            application: ApplicationSchoolRecord;
            university: EnrichedUniversity;
          } => Boolean(item),
        ),
    [applicationsSorted, allById],
  );

  const stage4Progress: Stage4Progress = useMemo(
    () => calcStage4Progress(profile, applicationsSorted, essayRecords, submissionLogs),
    [profile, applicationsSorted, essayRecords, submissionLogs],
  );
  const submissionByApplicationId = useMemo(
    () => new Map(submissionLogs.map((item) => [item.applicationId, item])),
    [submissionLogs],
  );
  const essayCoverageBySchoolId = useMemo(() => {
    const set = new Set<string>();
    essayRecords.forEach((item) => {
      if (item.schoolId && item.usedForApplication) {
        set.add(item.schoolId);
      }
    });
    return set;
  }, [essayRecords]);

  const stage5ResultMapByApplicationId = useMemo(
    () => new Map(stage5State.results.map((item) => [item.applicationId, item])),
    [stage5State.results],
  );
  const currentSchoolFitFingerprint = useMemo(() => {
    if (!selected) return "";
    const match = matchById.get(selected.id);
    return JSON.stringify({
      schoolId: selected.id,
      major: profile.intendedMajor,
      countries: profile.intendedCountries,
      budget: profile.annualBudgetUsd,
      climate: profile.climatePreference,
      employmentGoal: profile.employmentGoal,
      match: match
        ? {
            matchScore: match.matchScore,
            band: match.band,
            bandDifficulty: match.bandDifficulty,
            difficultyDelta: match.difficultyDelta,
          }
        : null,
    });
  }, [
    selected,
    matchById,
    profile.intendedMajor,
    profile.intendedCountries,
    profile.annualBudgetUsd,
    profile.climatePreference,
    profile.employmentGoal,
  ]);
  const currentAssessmentFingerprint = useMemo(
    () =>
      JSON.stringify({
        profile,
        recommendations: aiRecommendationCandidates.map(({ university, match }) => ({
          id: university.id,
          matchScore: match.matchScore,
          band: match.band,
          difficulty: match.bandDifficulty,
        })),
      }),
    [profile, aiRecommendationCandidates],
  );
  const currentCalendarFingerprint = useMemo(
    () =>
      JSON.stringify(
        applicationsSorted.map((item) => ({
          id: item.id,
          schoolId: item.schoolId,
          channel: item.channel,
          deadlineDate: item.deadlineDate,
          decisionDate: item.decisionDate,
          waitlistFollowDate: item.waitlistFollowDate,
          deferFollowDate: item.deferFollowDate,
          status: item.status,
        })),
      ),
    [applicationsSorted],
  );
  const schoolFitAiStale = Boolean(
    schoolFitAiState.result && schoolFitAiFingerprint !== currentSchoolFitFingerprint,
  );
  const assessmentAiStale = Boolean(
    assessmentAiState.result && assessmentAiFingerprint !== currentAssessmentFingerprint,
  );
  const calendarAiStale = Boolean(
    calendarAiState.result && calendarAiFingerprint !== currentCalendarFingerprint,
  );

  const admissionResults = useMemo(
    () =>
      applicationUniversities.map(({ application, university }) => {
        const existing = stage5ResultMapByApplicationId.get(application.id);
        const status = existing?.status ?? deriveResultStatusFromApplication(application.status);
        const followUpDate =
          existing?.followUpDate ??
          (status === "waitlist"
            ? application.waitlistFollowDate
            : status === "defer"
              ? application.deferFollowDate
              : null);
        const result: AdmissionResultRecord =
          existing ??
          {
            id: `virtual_${application.id}`,
            applicationId: application.id,
            schoolId: application.schoolId,
            schoolName: university.nameZh ?? university.name,
            channel: application.channel,
            status,
            followUpDate,
            followUpAction: "",
            screenshotFileName: null,
            screenshotPath: null,
            updatedAt: application.updatedAt,
          };
        return { application, university, result };
      }),
    [applicationUniversities, stage5ResultMapByApplicationId],
  );

  const resultCounts = useMemo(
    () => computeResultCounts(admissionResults.map((item) => item.result)),
    [admissionResults],
  );

  const calendarEvents = useMemo(
    () => buildCalendarEvents(applicationsSorted, allById, dayjs()),
    [applicationsSorted, allById],
  );

  const timelineTasks = useMemo(
    () => buildTimelineTasks(applicationsSorted, allById, dayjs()),
    [applicationsSorted, allById],
  );

  const bgSummaryText = useMemo(() => buildBgSummaryText(profile), [profile]);
  const resumeMarkdown = useMemo(() => buildResumeMarkdown(profile), [profile]);

  const finalSummaryBundle = useMemo(
    () =>
      buildFinalSummaryBundle({
        seasonLabel: stage5State.seasonLabel,
        studentName: stage5State.studentName,
        profile,
        applications: applicationsSorted,
        results: admissionResults.map((item) => item.result),
        matchBySchoolId: matchById,
        universityById: allById,
        submissionCount: submissionLogs.length,
        timelineTasks,
        essayCount: essayRecords.length,
        reflection: stage5State.reflection,
      }),
    [
      stage5State.seasonLabel,
      stage5State.studentName,
      profile,
      applicationsSorted,
      admissionResults,
      matchById,
      allById,
      submissionLogs.length,
      timelineTasks,
      essayRecords.length,
      stage5State.reflection,
    ],
  );

  const shareCardData = useMemo(
    () =>
      buildShareCardData({
        seasonLabel: stage5State.seasonLabel,
        studentName: stage5State.studentName,
        profile,
        results: admissionResults.map((item) => item.result),
        applications: applicationsSorted,
        universityById: allById,
        reflection: stage5State.reflection,
      }),
    [
      stage5State.seasonLabel,
      stage5State.studentName,
      profile,
      admissionResults,
      applicationsSorted,
      allById,
      stage5State.reflection,
    ],
  );

  const shareCardSvg = useMemo(
    () => buildShareCardSvg(stage5State.shareTemplate, shareCardData),
    [stage5State.shareTemplate, shareCardData],
  );

  const shareCardPreviewUrl = useMemo(() => svgToDataUrl(shareCardSvg), [shareCardSvg]);

  const nextImportantEvent = useMemo(
    () =>
      calendarEvents.find(
        (event) => event.urgency !== "future" || event.type === "deadline" || event.type === "decision",
      ) ?? null,
    [calendarEvents],
  );

  const urgentEventMapBySchoolId = useMemo(() => {
    const map = new Map<string, ApplicationCalendarEvent>();
    calendarEvents.forEach((event) => {
      if (event.daysLeft > 7 || event.type !== "deadline") return;
      const prev = map.get(event.schoolId);
      if (!prev || event.daysLeft < prev.daysLeft) {
        map.set(event.schoolId, event);
      }
    });
    return map;
  }, [calendarEvents]);

  const timelineTaskCompletion = (task: TimelineTask): { completed: boolean; label: string } => {
    const submittedDone =
      task.schoolId !== undefined &&
      isSubmittedStatus(applicationBySchoolId.get(task.schoolId)?.status ?? "planning");
    const essayDone =
      task.schoolId !== undefined &&
      essayCoverageBySchoolId.has(task.schoolId) &&
      task.title.includes("文书");
    if (essayDone && !submittedDone) return { completed: true, label: "文书已完成" };
    if (submittedDone) return { completed: true, label: "已完成" };
    return { completed: false, label: "" };
  };

  const calendarCells = useMemo(
    () => monthGrid(calendarCursor.year(), calendarCursor.month() + 1),
    [calendarCursor],
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, ApplicationCalendarEvent[]>();
    calendarEvents.forEach((event) => {
      const list = map.get(event.date) ?? [];
      list.push(event);
      map.set(event.date, list);
    });
    map.forEach((list) =>
      list.sort((a, b) => {
        const rank = (value: ApplicationCalendarEvent["type"]) =>
          value === "deadline"
            ? 0
            : value === "decision"
              ? 1
              : value === "waitlist_follow"
                ? 2
                : value === "defer_follow"
                  ? 3
                  : 4;
        return rank(a.type) - rank(b.type);
      }),
    );
    return map;
  }, [calendarEvents]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(calendarSelectedDate) ?? [],
    [calendarSelectedDate, eventsByDate],
  );

  const calendarListEvents = useMemo(() => {
    const urgencyRank = (urgency: ApplicationCalendarEvent["urgency"]) => {
      if (urgency === "today") return 0;
      if (urgency === "in_1d") return 1;
      if (urgency === "in_3d") return 2;
      if (urgency === "in_7d") return 3;
      if (urgency === "future") return 4;
      return 5;
    };
    const typeRank = (type: ApplicationCalendarEvent["type"]) => {
      if (type === "deadline") return 0;
      if (type === "decision") return 1;
      if (type === "waitlist_follow") return 2;
      if (type === "defer_follow") return 3;
      return 4;
    };
    return [...calendarEvents].sort((a, b) => {
      if (calendarListSort === "school") {
        const bySchool = a.schoolName.localeCompare(b.schoolName, "zh-CN");
        if (bySchool !== 0) return bySchool;
      }
      if (calendarListSort === "urgency") {
        const byUrgency = urgencyRank(a.urgency) - urgencyRank(b.urgency);
        if (byUrgency !== 0) return byUrgency;
      }
      const byDate = dayjs(a.date).valueOf() - dayjs(b.date).valueOf();
      if (byDate !== 0) return byDate;
      const byType = typeRank(a.type) - typeRank(b.type);
      if (byType !== 0) return byType;
      return a.schoolName.localeCompare(b.schoolName, "zh-CN");
    });
  }, [calendarEvents, calendarListSort]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!nextImportantEvent) return;
    if (!["today", "in_1d", "in_3d"].includes(nextImportantEvent.urgency)) return;

    const todayKey = dayjs().format("YYYY-MM-DD");
    const shownKey = `wua.reminder.shown.${todayKey}.${nextImportantEvent.id}`;
    if (window.localStorage.getItem(shownKey) === "1") return;

    window.localStorage.setItem(shownKey, "1");
    setInlineReminder(
      `提醒：${nextImportantEvent.label}（${urgencyLabel(nextImportantEvent.urgency)}）`,
    );
    if (reminderHideTimerRef.current !== null) {
      window.clearTimeout(reminderHideTimerRef.current);
    }
    reminderHideTimerRef.current = window.setTimeout(() => {
      setInlineReminder("");
      reminderHideTimerRef.current = null;
    }, 12000);
  }, [nextImportantEvent]);

  const animateCameraTo = (
    targetCenter: [number, number],
    targetZoom: number,
    durationMs = 460,
  ) => {
    if (typeof window === "undefined") {
      setCenter(targetCenter);
      setZoom(targetZoom);
      return;
    }

    if (cameraAnimationFrameRef.current !== null) {
      window.cancelAnimationFrame(cameraAnimationFrameRef.current);
      cameraAnimationFrameRef.current = null;
    }

    const startCenter = cameraCenterRef.current;
    const startZoom = cameraZoomRef.current;
    const start = window.performance.now();
    const ease = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const k = ease(t);
      setCenter([
        startCenter[0] + (targetCenter[0] - startCenter[0]) * k,
        startCenter[1] + (targetCenter[1] - startCenter[1]) * k,
      ]);
      setZoom(startZoom + (targetZoom - startZoom) * k);
      if (t < 1) {
        cameraAnimationFrameRef.current = window.requestAnimationFrame(step);
      } else {
        cameraAnimationFrameRef.current = null;
      }
    };

    cameraAnimationFrameRef.current = window.requestAnimationFrame(step);
  };

  const focusUniversity = (
    university: EnrichedUniversity,
    ensureVisible = false,
    flyTo = true,
    targetZoom = 2.15,
  ) => {
    if (ensureVisible) {
      setCountryFilter("all");
      setClimateFilter("all");
      setMinScore(45);
      setQuery("");
    }
    setSelectedId(university.id);
    if (flyTo) {
      animateCameraTo([university.coordinates.lon, university.coordinates.lat], targetZoom);
    }
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    const term = value.trim();
    if (!term) return;
    const first = fuse.search(term, { limit: 1 })[0]?.item;
    if (first) focusUniversity(first, false, true, 2.15);
  };

  const handleMarkerHover = (
    event: ReactMouseEvent<SVGElement, MouseEvent>,
    university: EnrichedUniversity,
  ) => {
    if (!mapPanelRef.current) return;
    const rect = mapPanelRef.current.getBoundingClientRect();
    const x = Math.max(12, Math.min(rect.width - 340, event.clientX - rect.left + 12));
    const y = Math.max(12, Math.min(rect.height - 230, event.clientY - rect.top + 10));
    setHoverState({ id: university.id, x, y });
  };

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= MAX_COMPARE) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const toggleApplicationSchool = (schoolId: string) => {
    const university = allById.get(schoolId);
    if (!university) return;
    setApplications((prev) => {
      const exists = prev.some((item) => item.schoolId === schoolId);
      if (exists) {
        return prev
          .filter((item) => item.schoolId !== schoolId)
          .map((item, index) => ({ ...item, sortOrder: index, updatedAt: dayjs().toISOString() }));
      }
      const next = createApplicationRecord(university, prev.length, dayjs());
      return [...prev, next];
    });
  };

  const addFavoritesToApplications = () => {
    setApplications((prev) => {
      const existing = new Set(prev.map((item) => item.schoolId));
      const append: ApplicationSchoolRecord[] = [];
      favoriteIds.forEach((schoolId) => {
        if (existing.has(schoolId)) return;
        const university = allById.get(schoolId);
        if (!university) return;
        append.push(createApplicationRecord(university, prev.length + append.length, dayjs()));
      });
      return [...prev, ...append];
    });
  };

  const clearApplications = () => {
    setApplications([]);
  };

  const updateApplicationRecord = (
    id: string,
    updater: (record: ApplicationSchoolRecord) => ApplicationSchoolRecord,
  ) => {
    setApplications((prev) =>
      prev.map((item) => (item.id === id ? updater(item) : item)),
    );
  };

  const removeApplicationRecord = (id: string) => {
    setApplications((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, index) => ({ ...item, sortOrder: index, updatedAt: dayjs().toISOString() })),
    );
  };

  const updateApplicationChannel = (id: string, channel: ApplicationChannel) => {
    updateApplicationRecord(id, (record) => {
      const defaults = defaultDatesForChannel(channel, dayjs());
      return {
        ...record,
        channel,
        customChannelName: channel === "CUSTOM" ? record.customChannelName : "",
        deadlineDate: channel === "CUSTOM" ? record.deadlineDate : defaults.deadlineDate,
        decisionDate: channel === "CUSTOM" ? record.decisionDate : defaults.decisionDate,
        updatedAt: dayjs().toISOString(),
      };
    });
  };

  const reorderApplication = (dragId: string, targetId: string) => {
    if (dragId === targetId) return;
    setApplications((prev) => {
      const sorted = [...prev].sort((a, b) => a.sortOrder - b.sortOrder);
      const from = sorted.findIndex((item) => item.id === dragId);
      const to = sorted.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0) return prev;
      const [moved] = sorted.splice(from, 1);
      sorted.splice(to, 0, moved);
      return sorted.map((item, index) => ({
        ...item,
        sortOrder: index,
        updatedAt: dayjs().toISOString(),
      }));
    });
  };

  const updateProfile = <K extends keyof StudentProfile>(field: K, value: StudentProfile[K]) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
  };

  const handleNumberInput = (field: NumericProfileField) => (event: ChangeEvent<HTMLInputElement>) => {
    updateProfile(field, parseNumberInput(event.target.value));
  };

  const handleEnglishSubscore =
    (field: keyof StudentProfile["englishSubscores"]) =>
    (event: ChangeEvent<HTMLInputElement>) => {
      const value = parseNumberInput(event.target.value);
      setProfile((prev) => ({
        ...prev,
        englishSubscores: {
          ...prev.englishSubscores,
          [field]: value,
        },
      }));
    };

  const addCourse = () => {
    if (!courseDraft.subject.trim() || !courseDraft.score.trim()) return;
    setProfile((prev) => ({
      ...prev,
      courses: [
        ...prev.courses,
        {
          id: createLocalId("course"),
          curriculum: courseDraft.curriculum,
          subject: courseDraft.subject.trim(),
          score: courseDraft.score.trim(),
        },
      ],
    }));
    setCourseDraft({ curriculum: courseDraft.curriculum, subject: "", score: "" });
  };

  const removeCourse = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      courses: prev.courses.filter((course) => course.id !== id),
    }));
  };

  const addActivity = () => {
    if (!activityDraft.name.trim()) return;
    setProfile((prev) => ({
      ...prev,
      activities: [
        ...prev.activities,
        {
          id: createLocalId("activity"),
          ...activityDraft,
          name: activityDraft.name.trim(),
        },
      ],
    }));
    setActivityDraft({
      type: "research",
      name: "",
      startDate: "",
      endDate: "",
      hours: null,
      roleLevel: 1,
      impactLevel: 1,
    });
  };

  const removeActivity = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      activities: prev.activities.filter((activity) => activity.id !== id),
    }));
  };

  const addAward = () => {
    if (!awardDraft.name.trim()) return;
    setProfile((prev) => ({
      ...prev,
      awards: [
        ...prev.awards,
        {
          id: createLocalId("award"),
          ...awardDraft,
          name: awardDraft.name.trim(),
          subject: awardDraft.subject.trim(),
        },
      ],
    }));
    setAwardDraft({
      name: "",
      date: "",
      level: 1,
      weight: 1,
      subject: "",
      screenshotName: undefined,
    });
  };

  const removeAward = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      awards: prev.awards.filter((award) => award.id !== id),
    }));
  };

  const addResearch = () => {
    if (!researchDraft.name.trim()) return;
    setProfile((prev) => ({
      ...prev,
      researchItems: [
        ...prev.researchItems,
        {
          id: createLocalId("research"),
          ...researchDraft,
          name: researchDraft.name.trim(),
        },
      ],
    }));
    setResearchDraft({
      type: "research",
      name: "",
      startDate: "",
      endDate: "",
      level: 1,
    });
  };

  const removeResearch = (id: string) => {
    setProfile((prev) => ({
      ...prev,
      researchItems: prev.researchItems.filter((item) => item.id !== id),
    }));
  };

  const toggleCountryPref = (code: string) => {
    setProfile((prev) => {
      const exists = prev.intendedCountries.includes(code);
      return {
        ...prev,
        intendedCountries: exists
          ? prev.intendedCountries.filter((item) => item !== code)
          : [...prev.intendedCountries, code],
      };
    });
  };

  const copyGeneratedDoc = async (label: string, content: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
        setAssessmentDocMessage(`${label} 已复制到剪贴板。`);
        return;
      }
      setAssessmentDocMessage(`当前环境不支持自动复制，请手动复制 ${label}。`);
    } catch (error) {
      setAssessmentDocMessage(
        `复制失败：${error instanceof Error ? error.message : "未知错误"}`,
      );
    }
  };

  const exportGeneratedDoc = (fileName: string, content: string) => {
    downloadTextFile(fileName, content, "text/plain;charset=utf-8");
    setAssessmentDocMessage(`已导出 ${fileName}`);
  };

  const saveAiSettingsToBackend = async () => {
    setAiSettingsSaving(true);
    setAiSettingsError("");
    setAiSettingsMessage("");
    try {
      const sanitized = sanitizeAiSettings(aiSettings);
      const saved = window.desktop?.saveAiSettings
        ? await window.desktop.saveAiSettings(sanitized)
        : (() => {
            writeBrowserAiSettings(sanitized);
            return sanitized;
          })();
      setAiSettings(sanitizeAiSettings(saved));
      setAiSettingsMessage("AI 设置已保存。");
    } catch (error) {
      setAiSettingsError(`AI 设置保存失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setAiSettingsSaving(false);
    }
  };

  const runConfiguredAiTask = async <T,>(task: AiTaskRequest) => {
    if (window.desktop?.runAiTask) {
      return window.desktop.runAiTask<T>(task);
    }
    throw new Error("当前环境未连接桌面 AI 通道，请使用 Electron 桌面版。");
  };

  const applyMapAiFilters = (payload: AiMapFilterResult) => {
    const validCountryCodes = new Set(countries.map(([code]) => code));
    const nextCountry =
      payload.countryCode && validCountryCodes.has(payload.countryCode)
        ? payload.countryCode
        : "all";
    setQuery(payload.query || "");
    setCountryFilter(nextCountry);
    setClimateFilter(payload.climate || "all");
    if (typeof payload.minScore === "number") {
      setMinScore(payload.minScore);
    }
  };

  const handleRunMapAi = async () => {
    if (!mapAiRequest.trim()) {
      setMapAiState((prev) => ({
        ...prev,
        loading: false,
        error: "先输入你的自然语言选校需求。",
      }));
      return;
    }
    setMapAiState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const result = await runConfiguredAiTask<AiMapFilterResult>(
        buildMapFilterTask({
          request: mapAiRequest,
          countries: countries.map(([code, info]) => ({ code, label: info.zh })),
        }),
      );
      setMapAiState({ loading: false, error: "", result });
      applyMapAiFilters(result.data);
    } catch (error) {
      setMapAiState({
        loading: false,
        error: error instanceof Error ? error.message : "AI 解析失败",
        result: null,
      });
    }
  };

  const handleRunSchoolFitAi = async () => {
    if (!selected) return;
    setSchoolFitAiState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const result = await runConfiguredAiTask<AiSchoolFitResult>(
        buildSchoolFitTask({
          profile,
          university: selected,
          match: matchById.get(selected.id) ?? null,
        }),
      );
      setSchoolFitAiState({ loading: false, error: "", result });
      setSchoolFitAiFingerprint(currentSchoolFitFingerprint);
    } catch (error) {
      setSchoolFitAiState({
        loading: false,
        error: error instanceof Error ? error.message : "AI 解读失败",
        result: null,
      });
    }
  };

  const handleRunAssessmentAi = async () => {
    setAssessmentAiState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const result = await runConfiguredAiTask<AiAssessmentResult>(
        buildAssessmentTask({
          profile,
          breakdown: matchBundle.breakdown,
          recommendations: aiRecommendationCandidates,
        }),
      );
      setAssessmentAiState({ loading: false, error: "", result });
      setAssessmentAiFingerprint(currentAssessmentFingerprint);
    } catch (error) {
      setAssessmentAiState({
        loading: false,
        error: error instanceof Error ? error.message : "AI 评估失败",
        result: null,
      });
    }
  };

  const applyCalendarAiDates = () => {
    const findings = calendarAiState.result?.data.deadlineFindings ?? [];
    if (findings.length === 0) return;
    const findingByApplicationId = new Map(findings.map((item) => [item.applicationId, item]));
    setApplications((prev) =>
      prev.map((item) => {
        const finding = findingByApplicationId.get(item.id);
        if (!finding) return item;
        const nextDeadline = validateIsoDateOrNull(finding.deadlineDate);
        const nextDecision = validateIsoDateOrNull(finding.decisionDate);
        if (nextDeadline === item.deadlineDate && nextDecision === item.decisionDate) {
          return item;
        }
        return {
          ...item,
          deadlineDate: nextDeadline ?? item.deadlineDate,
          decisionDate: nextDecision ?? item.decisionDate,
          updatedAt: dayjs().toISOString(),
        };
      }),
    );
    setInlineReminder("AI 已将可核实的 deadline / decision 日期回填到申请日历。");
  };

  const handleRunCalendarAi = async () => {
    if (applicationsSorted.length === 0) {
      setCalendarAiState((prev) => ({
        ...prev,
        loading: false,
        error: "先加入至少 1 所申请学校。",
      }));
      return;
    }
    setCalendarAiState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const result = await runConfiguredAiTask<AiCalendarResult>(
        buildCalendarTask({
          applications: applicationsSorted,
          byId: allById,
        }),
      );
      setCalendarAiState({ loading: false, error: "", result });
      setCalendarAiFingerprint(currentCalendarFingerprint);
    } catch (error) {
      setCalendarAiState({
        loading: false,
        error: error instanceof Error ? error.message : "AI 日历规划失败",
        result: null,
      });
    }
  };

  const ensureBrowserArchiveStructure = async (baseHandle: BrowserDirectoryHandle) => {
    const root = await baseHandle.getDirectoryHandle("大学申请档案", { create: true });
    const summary = await root.getDirectoryHandle("06_最终总结", { create: true });
    const directories = {
      profile: await root.getDirectoryHandle("01_个人背景", { create: true }),
      schools: await root.getDirectoryHandle("02_选校清单", { create: true }),
      timeline: await root.getDirectoryHandle("03_时间线与日历", { create: true }),
      essays: await root.getDirectoryHandle("04_文书材料", { create: true }),
      submissions: await root.getDirectoryHandle("05_提交记录", { create: true }),
      summary,
      screenshots: await summary.getDirectoryHandle("录取截图", { create: true }),
    };
    return {
      root,
      directories,
      label: `${baseHandle.name}/大学申请档案`,
    };
  };

  const writeBrowserTextFile = async (
    dirHandle: BrowserDirectoryHandle,
    fileName: string,
    content: string,
  ) => {
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  };

  const writeBrowserBinaryFile = async (
    dirHandle: BrowserDirectoryHandle,
    fileName: string,
    content: File | Blob,
  ) => {
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  };

  const syncStage4ToLocal = async (rootPathArg?: string): Promise<boolean> => {
    const targetRoot = rootPathArg ?? archiveRootPath;
    const desktop = window.desktop;
    const profileText = buildProfileOverviewText(profile);
    const applicationsText = buildApplicationsText(applicationsSorted, allById);
    const calendarTimelineText = buildCalendarTimelineText(calendarEvents, timelineTasks);
    const essayText = buildEssayText(essayRecords);
    const submissionText = buildSubmissionText(submissionLogs);
    const resultsText = buildResultsText(
      admissionResults.map((item) => item.result),
      allById,
      applicationsSorted,
    );
    const finalSummaryText = finalSummaryBundle.text;
    const finalSummaryHtml = finalSummaryBundle.html;
    const progressText = [
      `申请总进度：${stage4Progress.overallProgress}%`,
      `背景填写进度：${stage4Progress.backgroundProgress}%`,
      `选校完成进度：${stage4Progress.schoolSelectionProgress}%`,
      `文书完成率：${stage4Progress.essayCompletionRate}%`,
      `申请提交率：${stage4Progress.submissionRate}%`,
      nextImportantEvent
        ? `下个关键节点：${nextImportantEvent.label} | ${nextImportantEvent.date} | ${daysLeftText(nextImportantEvent.daysLeft)}`
        : "下个关键节点：暂无",
    ].join("\n");
    const reportHtml = buildArchiveReportHtml({
      profile,
      applications: applicationsSorted,
      essays: essayRecords,
      submissions: submissionLogs,
      favoritesCount: favorites.length,
      compareCount: compareUniversities.length,
      progress: stage4Progress,
      universityById: allById,
      calendarEvents,
      timelineTasks,
    });

    setStage4Error("");
    setStage4Syncing(true);
    try {
      if (desktop?.ensureArchiveStructure && desktop.writeTextFile) {
        if (!targetRoot) {
          setStage4Error("请先选择申请档案文件夹。");
          return false;
        }
        const ensured = await desktop.ensureArchiveStructure(targetRoot);
        if (ensured.rootPath !== archiveRootPath) {
          setStage4State((prev) => ({ ...prev, archiveRootPath: ensured.rootPath }));
        }

        const writes = [
          {
            filePath: joinLocalPath(ensured.rootPath, "01_个人背景", "个人信息.txt"),
            content: profileText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "01_个人背景", "标化成绩.json"),
            content: JSON.stringify(profile, null, 2),
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "02_选校清单", "申请学校列表.txt"),
            content: applicationsText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "02_选校清单", "收藏与对比概览.txt"),
            content: [
              `收藏学校：${favorites.length}`,
              `对比学校：${compareUniversities.length}`,
              "收藏清单：",
              ...(favorites.length > 0
                ? favorites.map((item) => `- ${item.nameZh ?? item.name}`)
                : ["- 暂无"]),
            ].join("\n"),
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "03_时间线与日历", "申请时间线与日历.txt"),
            content: calendarTimelineText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "04_文书材料", "文书清单索引.txt"),
            content: essayText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "05_提交记录", "各学校提交状态与时间记录.txt"),
            content: submissionText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "进度总览.txt"),
            content: progressText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "申请档案总览.html"),
            content: reportHtml,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "录取结果总览.txt"),
            content: resultsText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "申请季最终总结.txt"),
            content: finalSummaryText,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "申请季最终总结.html"),
            content: finalSummaryHtml,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "小红书分享卡片.svg"),
            content: shareCardSvg,
          },
          {
            filePath: joinLocalPath(ensured.rootPath, "06_最终总结", "录取结果数据.json"),
            content: JSON.stringify(
              admissionResults.map((item) => item.result),
              null,
              2,
            ),
          },
        ];

        for (const entry of writes) {
          await desktop.writeTextFile(entry);
        }

        const now = dayjs().format("YYYY-MM-DD HH:mm:ss");
        setStage4BackendMode("electron");
        setStage4LastSyncedAt(now);
        setStage4Message(`已同步到本地档案：${ensured.rootPath}`);
        return true;
      }

      if (webArchiveRootHandle) {
        const ensured = await ensureBrowserArchiveStructure(webArchiveRootHandle);
        await writeBrowserTextFile(ensured.directories.profile, "个人信息.txt", profileText);
        await writeBrowserTextFile(
          ensured.directories.profile,
          "标化成绩.json",
          JSON.stringify(profile, null, 2),
        );
        await writeBrowserTextFile(
          ensured.directories.schools,
          "申请学校列表.txt",
          applicationsText,
        );
        await writeBrowserTextFile(
          ensured.directories.schools,
          "收藏与对比概览.txt",
          [
            `收藏学校：${favorites.length}`,
            `对比学校：${compareUniversities.length}`,
            "收藏清单：",
            ...(favorites.length > 0
              ? favorites.map((item) => `- ${item.nameZh ?? item.name}`)
              : ["- 暂无"]),
          ].join("\n"),
        );
        await writeBrowserTextFile(
          ensured.directories.timeline,
          "申请时间线与日历.txt",
          calendarTimelineText,
        );
        await writeBrowserTextFile(ensured.directories.essays, "文书清单索引.txt", essayText);
        await writeBrowserTextFile(
          ensured.directories.submissions,
          "各学校提交状态与时间记录.txt",
          submissionText,
        );
        await writeBrowserTextFile(ensured.directories.summary, "进度总览.txt", progressText);
        await writeBrowserTextFile(
          ensured.directories.summary,
          "申请档案总览.html",
          reportHtml,
        );
        await writeBrowserTextFile(ensured.directories.summary, "录取结果总览.txt", resultsText);
        await writeBrowserTextFile(ensured.directories.summary, "申请季最终总结.txt", finalSummaryText);
        await writeBrowserTextFile(ensured.directories.summary, "申请季最终总结.html", finalSummaryHtml);
        await writeBrowserTextFile(ensured.directories.summary, "小红书分享卡片.svg", shareCardSvg);
        await writeBrowserTextFile(
          ensured.directories.summary,
          "录取结果数据.json",
          JSON.stringify(
            admissionResults.map((item) => item.result),
            null,
            2,
          ),
        );

        const now = dayjs().format("YYYY-MM-DD HH:mm:ss");
        setStage4BackendMode("browser-dir");
        setStage4LastSyncedAt(now);
        setStage4State((prev) => ({
          ...prev,
          archiveRootPath: `浏览器目录: ${ensured.label}`,
        }));
        setStage4Message(`已同步到浏览器目录：${ensured.label}`);
        return true;
      }

      const now = dayjs().format("YYYY-MM-DD HH:mm:ss");
      setStage4BackendMode("local-only");
      setStage4LastSyncedAt(now);
      setStage4Message("已保存到浏览器本地存储（localStorage 模式）。");
      return true;
    } catch (error) {
      setStage4Error(`同步失败：${error instanceof Error ? error.message : "未知错误"}`);
      return false;
    } finally {
      setStage4Syncing(false);
    }
  };

  const ensureArchiveFolder = async (): Promise<string | null> => {
    const desktop = window.desktop;
    const showDirectoryPicker = (
      window as unknown as { showDirectoryPicker?: () => Promise<BrowserDirectoryHandle> }
    ).showDirectoryPicker;
    setStage4Error("");
    if (desktop?.chooseDirectory && desktop.ensureArchiveStructure) {
      const selected = await desktop.chooseDirectory();
      if (selected.canceled || !selected.path) {
        return null;
      }
      try {
        const ensured = await desktop.ensureArchiveStructure(selected.path);
        setWebArchiveRootHandle(null);
        setStage4BackendMode("electron");
        setStage4State((prev) => ({ ...prev, archiveRootPath: ensured.rootPath }));
        setStage4Message(`已就绪：${ensured.rootPath}`);
        await syncStage4ToLocal(ensured.rootPath);
        return ensured.rootPath;
      } catch (error) {
        setStage4Error(`创建档案失败：${error instanceof Error ? error.message : "未知错误"}`);
        return null;
      }
    }

    if (showDirectoryPicker) {
      try {
        const handle = await showDirectoryPicker();
        setWebArchiveRootHandle(handle);
        setStage4BackendMode("browser-dir");
        const label = `浏览器目录: ${handle.name}/大学申请档案`;
        setStage4State((prev) => ({ ...prev, archiveRootPath: label }));
        setStage4Message(`已选择目录：${label}`);
        await syncStage4ToLocal(label);
        return label;
      } catch (error) {
        setStage4Error(`选择目录失败：${error instanceof Error ? error.message : "未知错误"}`);
        return null;
      }
    }

    setWebArchiveRootHandle(null);
    setStage4BackendMode("local-only");
    setStage4State((prev) => ({ ...prev, archiveRootPath: LOCAL_ONLY_ARCHIVE_LABEL }));
    setStage4Message("当前未检测到桌面文件接口，已切换为 localStorage 模式。");
    return LOCAL_ONLY_ARCHIVE_LABEL;
  };

  const isBrowserLabelPath = (value: string | null): boolean =>
    typeof value === "string" && value.startsWith("浏览器目录:");

  const currentElectronArchiveRoot = (): string | null => {
    if (!archiveRootPath) return null;
    if (archiveRootPath === LOCAL_ONLY_ARCHIVE_LABEL) return null;
    if (isBrowserLabelPath(archiveRootPath)) return null;
    return archiveRootPath;
  };

  const currentEssayPath = (fileName: string): string | null => {
    const root = currentElectronArchiveRoot();
    if (!root) return null;
    return joinLocalPath(root, "04_文书材料", fileName);
  };

  const alignEssayToCurrentArchiveIfNeeded = async (essay: EssayRecord): Promise<string> => {
    const desktop = window.desktop;
    const root = currentElectronArchiveRoot();
    const expectedPath = currentEssayPath(essay.storedFileName);
    if (!desktop?.importEssayFile || !root || !expectedPath) {
      return essay.storedPath;
    }
    if (essay.storedPath === expectedPath) {
      return expectedPath;
    }
    try {
      await desktop.importEssayFile({
        rootPath: root,
        sourcePath: essay.storedPath,
        targetFileName: essay.storedFileName,
      });
      if (desktop.deleteFile) {
        try {
          await desktop.deleteFile({ filePath: essay.storedPath });
        } catch {
          // Ignore best-effort cleanup failure for historical path.
        }
      }
      return expectedPath;
    } catch {
      return essay.storedPath;
    }
  };

  const ensureArchiveReadyForEssayImport = async (): Promise<string | null> => {
    const desktop = window.desktop;
    const hasElectronStore = Boolean(desktop?.importEssayFile || desktop?.importEssayBlob);
    const hasBrowserStore = Boolean(webArchiveRootHandle);
    const current = archiveRootPath;

    if (hasElectronStore) {
      if (!current || current === LOCAL_ONLY_ARCHIVE_LABEL || isBrowserLabelPath(current)) {
        return ensureArchiveFolder();
      }
      return current;
    }

    if (hasBrowserStore) {
      if (!current || current === LOCAL_ONLY_ARCHIVE_LABEL) {
        return ensureArchiveFolder();
      }
      return current;
    }

    return ensureArchiveFolder();
  };

  const importEssayFilesFromSources = async (
    sources: ImportEssaySource[],
    archiveRootOverride?: string,
  ) => {
    const desktop = window.desktop;
    const effectiveArchiveRoot = archiveRootOverride ?? archiveRootPath;
    if (sources.length === 0) return;
    if (!effectiveArchiveRoot) {
      setStage4Error("请先创建/选择申请档案文件夹，再导入文书。");
      return;
    }

    const canElectronStore = Boolean(desktop?.importEssayFile || desktop?.importEssayBlob);
    const canBrowserStore = Boolean(webArchiveRootHandle);
    if (!canElectronStore && !canBrowserStore) {
      if (isBrowserLabelPath(effectiveArchiveRoot)) {
        setStage4Error("当前仅保存了浏览器目录名称，重启后需重新点击“选择并创建档案目录”授权目录。");
      } else {
        setStage4Error("当前环境无法将文书文件写入档案目录，请使用桌面版或浏览器目录模式。");
      }
      return;
    }

    setStage4Error("");
    const newRecords: EssayRecord[] = [];
    let workingSet = [...essayRecords];
    const browserArchive = webArchiveRootHandle
      ? await ensureBrowserArchiveStructure(webArchiveRootHandle)
      : null;

    for (const source of sources) {
      const matched = parseStructuredEssayName(source.fileName, allUniversities);
      const schoolId = matched?.schoolId ?? null;
      const schoolName = matched?.schoolName ?? "待命名（请按规范重命名）";
      const channel: ApplicationChannel | null =
        schoolId !== null
          ? (applicationBySchoolId.get(schoolId)?.channel ?? matched?.channel ?? null)
          : null;
      const recognitionMode: EssayRecord["recognitionMode"] = matched?.mode ?? "unknown";
      const recognitionConfidence = Math.round(matched?.confidence ?? 0);
      const essayType =
        matched?.typeToken ? parseTypeToken(matched.typeToken) ?? inferEssayType(source.fileName) : inferEssayType(source.fileName);
      const version = nextEssayVersion(workingSet, schoolId, essayType);
      const targetName = buildEssayStoredFileName({
        originalFileName: source.fileName,
        schoolName,
        channel,
        essayType,
        version,
      });

      try {
        let imported: { fileName: string; storedPath: string } | null = null;
        if (desktop?.importEssayFile && source.sourcePath) {
          imported = await desktop.importEssayFile({
            rootPath: effectiveArchiveRoot,
            sourcePath: source.sourcePath,
            targetFileName: targetName,
          });
        } else if (desktop?.importEssayBlob && source.fileBlob) {
          imported = await desktop.importEssayBlob({
            rootPath: effectiveArchiveRoot,
            sourceFileName: source.fileName,
            targetFileName: targetName,
            data: await source.fileBlob.arrayBuffer(),
          });
        } else if (browserArchive && source.fileBlob) {
          await writeBrowserBinaryFile(browserArchive.directories.essays, targetName, source.fileBlob);
          imported = {
            fileName: targetName,
            storedPath: `${browserArchive.label}/04_文书材料/${targetName}`,
          };
        }

        if (!imported) {
          setStage4Error(`导入失败：${source.fileName}（当前模式无法读取文件内容）`);
          continue;
        }

        const nowIso = dayjs().toISOString();
        const record: EssayRecord = {
          id: createLocalId("essay"),
          schoolId,
          schoolName,
          channel,
          essayType,
          recognitionMode,
          recognitionConfidence,
          originalFileName: source.fileName,
          storedFileName: imported.fileName,
          storedPath: imported.storedPath,
          note: "",
          version,
          usedForApplication: Boolean(schoolId),
          uploadedAt: nowIso,
          updatedAt: nowIso,
        };
        workingSet = [...workingSet, record];
        newRecords.push(record);
      } catch (error) {
        setStage4Error(`导入失败：${source.fileName}（${error instanceof Error ? error.message : "未知错误"}）`);
      }
    }

    if (newRecords.length > 0) {
      setStage4State((prev) => ({
        ...prev,
        essays: [...prev.essays, ...newRecords],
      }));
      const unresolvedCount = newRecords.filter((item) => !item.schoolId).length;
      setStage4Message(
        unresolvedCount > 0
          ? `已导入文书 ${newRecords.length} 份，其中 ${unresolvedCount} 份未识别学校。请立即按固定格式重命名：${ESSAY_NAMING_GUIDE.examples.join(" / ")}`
          : `已导入文书 ${newRecords.length} 份，已完成学校识别。`,
      );
    }
  };

  const handlePickEssayFiles = async () => {
    const ensuredRoot = await ensureArchiveReadyForEssayImport();
    if (!ensuredRoot) return;

    const desktop = window.desktop;
    if (desktop?.pickEssayFiles) {
      const selected = await desktop.pickEssayFiles();
      if (selected.canceled) return;
      await importEssayFilesFromSources(selected.files, ensuredRoot);
      return;
    }
    const picker = document.createElement("input");
    picker.type = "file";
    picker.multiple = true;
    picker.accept = ".docx,.txt,.pdf";
    picker.onchange = async () => {
      const files = Array.from(picker.files ?? []);
      await importEssayFilesFromSources(
        files.map((file) => ({
          sourcePath: "",
          fileName: file.name,
          fileBlob: file,
        })),
        ensuredRoot,
      );
    };
    picker.click();
  };

  const handleEssayDrop = async (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setEssayDropActive(false);
    const ensuredRoot = await ensureArchiveReadyForEssayImport();
    if (!ensuredRoot) return;

    const files = Array.from(event.dataTransfer.files);
    const sources = files
      .map((file) => ({
        sourcePath: (file as File & { path?: string }).path ?? "",
        fileName: file.name,
        fileBlob: file,
      }))
      .filter((item) => Boolean(item.fileName));

    if (files.length > 0 && sources.length === 0) return;
    await importEssayFilesFromSources(sources, ensuredRoot);
  };

  const updateEssayRecord = (id: string, updater: (record: EssayRecord) => EssayRecord) => {
    setStage4State((prev) => ({
      ...prev,
      essays: prev.essays.map((item) => (item.id === id ? updater(item) : item)),
    }));
  };

  const renameEssayFile = async (essay: EssayRecord, proposedName?: string) => {
    const desktop = window.desktop;
    const fallbackName =
      essayRenameInputRefs.current[essay.id]?.value ?? essay.storedFileName;
    const nextName = (proposedName ?? fallbackName).trim();
    if (!nextName) {
      setStage4Error(`请输入规范文件名：${ESSAY_NAMING_GUIDE.pattern}`);
      return;
    }
    if (nextName === essay.storedFileName) {
      setStage4Message("文件名未变化，无需重命名。");
      return;
    }
    const normalizedName = nextName;

    const parsed = parseStructuredEssayName(normalizedName, allUniversities);
    const parsedSchoolId = parsed?.schoolId ?? null;
    if (!parsed || !parsedSchoolId) {
      setStage4Error(
        `命名不符合规范：${ESSAY_NAMING_GUIDE.pattern}（示例：${ESSAY_NAMING_GUIDE.examples[0]}）`,
      );
      return;
    }

    try {
      let renamedPath = essay.storedPath;
      let renamedFileName = normalizedName;
      if (desktop?.renameFile) {
        const sourcePath = await alignEssayToCurrentArchiveIfNeeded(essay);
        const renamed = await desktop.renameFile({
          filePath: sourcePath,
          newName: normalizedName,
        });
        renamedPath = currentEssayPath(renamed.fileName) ?? renamed.filePath;
        renamedFileName = renamed.fileName;
      } else if (webArchiveRootHandle) {
        const ensured = await ensureBrowserArchiveStructure(webArchiveRootHandle);
        const oldHandle = await ensured.directories.essays.getFileHandle(essay.storedFileName);
        const sourceFile = oldHandle.getFile ? await oldHandle.getFile() : null;
        if (!sourceFile) {
          throw new Error("当前浏览器目录模式不支持读取文件，无法完成重命名");
        }
        await writeBrowserBinaryFile(ensured.directories.essays, normalizedName, sourceFile);
        await ensured.directories.essays.removeEntry(essay.storedFileName);
        renamedPath = `${ensured.label}/04_文书材料/${normalizedName}`;
        renamedFileName = normalizedName;
      } else {
        throw new Error("当前是本地存储模式，无法修改真实文件，请先选择并创建档案目录");
      }

      const parsedType =
        parsed.typeToken ? parseTypeToken(parsed.typeToken) ?? essay.essayType : essay.essayType;
      updateEssayRecord(essay.id, (record) => ({
        ...record,
        schoolId: parsedSchoolId,
        schoolName: parsed.schoolName,
        channel: parsed.channel ?? applicationBySchoolId.get(parsedSchoolId)?.channel ?? null,
        essayType: parsedType,
        recognitionMode: "manual",
        recognitionConfidence: 100,
        usedForApplication: true,
        storedFileName: renamedFileName,
        storedPath: renamedPath,
        updatedAt: dayjs().toISOString(),
      }));
      const input = essayRenameInputRefs.current[essay.id];
      if (input) {
        input.value = renamedFileName;
      }
      setStage4Message(`已按规范重命名并识别：${renamedFileName}`);
    } catch (error) {
      setStage4Error(`重命名失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  };

  const deleteEssayRecord = async (essay: EssayRecord) => {
    const confirmed = window.confirm(`确认删除文书文件？\n${essay.storedFileName}`);
    if (!confirmed) return;

    const desktop = window.desktop;
    try {
      let deleteMessage = `已删除文书：${essay.storedFileName}`;
      if (desktop?.deleteFile) {
        const primaryPath = currentEssayPath(essay.storedFileName) ?? essay.storedPath;
        let deletedAny = false;
        const primaryResult = await desktop.deleteFile({ filePath: primaryPath });
        deletedAny = deletedAny || primaryResult.deleted;
        if (essay.storedPath !== primaryPath) {
          try {
            const secondaryResult = await desktop.deleteFile({ filePath: essay.storedPath });
            deletedAny = deletedAny || secondaryResult.deleted;
          } catch {
            // Ignore stale historical path deletion errors.
          }
        }
        if (!deletedAny) {
          deleteMessage = `未在磁盘找到文件，已移除记录：${essay.storedFileName}`;
        }
      } else if (webArchiveRootHandle) {
        const ensured = await ensureBrowserArchiveStructure(webArchiveRootHandle);
        await ensured.directories.essays.removeEntry(essay.storedFileName);
      } else {
        throw new Error("当前是本地存储模式，无法删除真实文件，请先选择并创建档案目录");
      }

      setStage4State((prev) => ({
        ...prev,
        essays: prev.essays.filter((item) => item.id !== essay.id),
      }));
      delete essayRenameInputRefs.current[essay.id];
      setStage4Message(deleteMessage);
    } catch (error) {
      setStage4Error(`删除失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  };

  const upsertStage5ResultRecord = (
    application: ApplicationSchoolRecord,
    university: EnrichedUniversity,
    updater: (record: AdmissionResultRecord) => AdmissionResultRecord,
  ) => {
    setStage5State((prev) => {
      const existingIndex = prev.results.findIndex((item) => item.applicationId === application.id);
      const baseRecord: AdmissionResultRecord =
        existingIndex >= 0
          ? prev.results[existingIndex]
          : {
              id: createLocalId("result"),
              applicationId: application.id,
              schoolId: application.schoolId,
              schoolName: university.nameZh ?? university.name,
              channel: application.channel,
              status: deriveResultStatusFromApplication(application.status),
              followUpDate:
                application.status === "waitlist"
                  ? application.waitlistFollowDate
                  : application.status === "defer"
                    ? application.deferFollowDate
                    : null,
              followUpAction: "",
              screenshotFileName: null,
              screenshotPath: null,
              updatedAt: dayjs().toISOString(),
            };
      const nextRecord = updater(baseRecord);
      if (existingIndex >= 0) {
        const nextResults = [...prev.results];
        nextResults[existingIndex] = nextRecord;
        return { ...prev, results: nextResults };
      }
      return { ...prev, results: [...prev.results, nextRecord] };
    });
  };

  const applyResultStatus = (
    application: ApplicationSchoolRecord,
    university: EnrichedUniversity,
    status: AdmissionResultStatus,
  ) => {
    setStage5Error("");
    const existingFollowUp = stage5ResultMapByApplicationId.get(application.id)?.followUpDate ?? null;
    upsertStage5ResultRecord(application, university, (record) => ({
      ...record,
      status,
      channel: application.channel,
      schoolName: university.nameZh ?? university.name,
      updatedAt: dayjs().toISOString(),
    }));

    const mappedStatus = mapResultStatusToApplication(status);
    const nextApplicationStatus =
      mappedStatus ?? (status === "unupdated" ? (application.submittedAt ? "submitted" : "planning") : null);
    if (nextApplicationStatus) {
      setApplications((prev) =>
        prev.map((item) =>
          item.id === application.id
            ? {
                ...item,
                status: nextApplicationStatus,
                submittedAt:
                  nextApplicationStatus === "planning"
                    ? item.submittedAt
                    : item.submittedAt ?? dayjs().format("YYYY-MM-DD"),
                deferFollowDate:
                  status === "defer" ? existingFollowUp ?? item.deferFollowDate : item.deferFollowDate,
                waitlistFollowDate:
                  status === "waitlist"
                    ? existingFollowUp ?? item.waitlistFollowDate
                    : item.waitlistFollowDate,
                updatedAt: dayjs().toISOString(),
              }
            : item,
        ),
      );
    }
    setStage5Message(
      `${university.nameZh ?? university.name} 已更新为 ${RESULT_STATUS_LABEL[status]}`,
    );
  };

  const updateResultFollowUpDate = (
    application: ApplicationSchoolRecord,
    university: EnrichedUniversity,
    date: string | null,
  ) => {
    const resultStatus =
      stage5ResultMapByApplicationId.get(application.id)?.status ??
      deriveResultStatusFromApplication(application.status);
    upsertStage5ResultRecord(application, university, (record) => ({
      ...record,
      followUpDate: date,
      updatedAt: dayjs().toISOString(),
    }));
    if (resultStatus === "defer" || resultStatus === "waitlist") {
      setApplications((prev) =>
        prev.map((item) =>
          item.id === application.id
            ? {
                ...item,
                deferFollowDate: resultStatus === "defer" ? date : item.deferFollowDate,
                waitlistFollowDate: resultStatus === "waitlist" ? date : item.waitlistFollowDate,
                updatedAt: dayjs().toISOString(),
              }
            : item,
        ),
      );
    }
  };

  const updateResultFollowUpAction = (
    application: ApplicationSchoolRecord,
    university: EnrichedUniversity,
    action: string,
  ) => {
    upsertStage5ResultRecord(application, university, (record) => ({
      ...record,
      followUpAction: action,
      updatedAt: dayjs().toISOString(),
    }));
  };

  const ensureArchiveReadyForResultImport = async (): Promise<string | null> => {
    return ensureArchiveReadyForEssayImport();
  };

  const importResultScreenshot = async (
    application: ApplicationSchoolRecord,
    university: EnrichedUniversity,
    file: File,
  ) => {
    const desktop = window.desktop;
    const currentStatus =
      stage5ResultMapByApplicationId.get(application.id)?.status ??
      deriveResultStatusFromApplication(application.status);
    const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
    const ext = extMatch ? extMatch[0].toLowerCase() : ".png";
    const targetName =
      `${sanitizeFileNameToken(university.shortName || university.name)}_` +
      `${sanitizeFileNameToken(currentStatus)}_${dayjs().format("YYYYMMDD_HHmmss")}${ext}`;

    setStage5Error("");
    try {
      const ensuredRoot = await ensureArchiveReadyForResultImport();
      if (!ensuredRoot) return;
      if (!desktop?.importResultBlob && !webArchiveRootHandle) {
        setStage5Error("当前环境无法写入录取截图文件，请使用桌面版或浏览器目录模式。");
        return;
      }

      let storedPath: string | null = null;
      let storedFileName = targetName;
      if (desktop?.importResultBlob) {
        const imported = await desktop.importResultBlob({
          rootPath: ensuredRoot,
          sourceFileName: file.name,
          targetFileName: targetName,
          data: await file.arrayBuffer(),
        });
        storedPath = imported.storedPath;
        storedFileName = imported.fileName;
      } else if (webArchiveRootHandle) {
        const ensured = await ensureBrowserArchiveStructure(webArchiveRootHandle);
        await writeBrowserBinaryFile(ensured.directories.screenshots, targetName, file);
        storedPath = `${ensured.label}/06_最终总结/录取截图/${targetName}`;
      }

      upsertStage5ResultRecord(application, university, (record) => ({
        ...record,
        screenshotFileName: storedFileName,
        screenshotPath: storedPath,
        updatedAt: dayjs().toISOString(),
      }));
      setStage5Message(`录取截图已保存：${storedFileName}`);
    } catch (error) {
      setStage5Error(`上传录取截图失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  };

  const clearResultScreenshot = (
    application: ApplicationSchoolRecord,
    university: EnrichedUniversity,
  ) => {
    upsertStage5ResultRecord(application, university, (record) => ({
      ...record,
      screenshotFileName: null,
      screenshotPath: null,
      updatedAt: dayjs().toISOString(),
    }));
    setStage5Message(`已清除 ${university.nameZh ?? university.name} 的截图记录`);
  };

  const exportSeasonSummaryPdf = async () => {
    const desktop = window.desktop;
    setExportingSeasonSummary(true);
    setStage5Error("");
    try {
      if (desktop?.exportReportPdf) {
        const result = await desktop.exportReportPdf({
          html: finalSummaryBundle.html,
          defaultDir: archiveRootPath ?? undefined,
          defaultFileName: `录取结果与申请总结_${dayjs().format("YYYYMMDD")}.pdf`,
        });
        if (!result.canceled && result.filePath) {
          setStage5Message(`总结报告导出完成：${result.filePath}`);
        }
      } else {
        const blob = new Blob([finalSummaryBundle.html], {
          type: "text/html;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `录取结果与申请总结_${dayjs().format("YYYYMMDD_HHmmss")}.html`;
        anchor.click();
        URL.revokeObjectURL(url);
        setStage5Message("当前环境不支持原生 PDF，已导出 HTML 总结。");
      }
    } catch (error) {
      setStage5Error(`导出总结失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setExportingSeasonSummary(false);
    }
  };

  const exportShareCardImage = async (format: "png" | "jpg") => {
    setExportingShareImage(format);
    setStage5Error("");
    try {
      await exportSvgAsImage(
        shareCardSvg,
        format,
        `小红书录取卡片_${dayjs().format("YYYYMMDD_HHmmss")}.${format}`,
      );
      setStage5Message(`已导出 ${format.toUpperCase()} 图片`);
    } catch (error) {
      setStage5Error(`导出图片失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setExportingShareImage(null);
    }
  };

  const markAsSubmitted = (application: ApplicationSchoolRecord) => {
    const university = allById.get(application.schoolId);
    const schoolName = university ? university.nameZh ?? university.name : application.schoolId;
    const submittedAt = dayjs().format("YYYY-MM-DD");

    setApplications((prev) =>
      prev.map((item) =>
        item.id === application.id
          ? {
              ...item,
              status: "submitted",
              submittedAt,
              updatedAt: dayjs().toISOString(),
            }
          : item,
      ),
    );

    setStage4State((prev) => {
      const existingIndex = prev.submissions.findIndex((item) => item.applicationId === application.id);
      if (existingIndex >= 0) {
        const next = [...prev.submissions];
        next[existingIndex] = {
          ...next[existingIndex],
          submittedAt,
        };
        return { ...prev, submissions: next };
      }
      return {
        ...prev,
        submissions: [
          ...prev.submissions,
          {
            id: createLocalId("submit"),
            applicationId: application.id,
            schoolId: application.schoolId,
            schoolName,
            channel: application.channel,
            submittedAt,
            note: "",
          },
        ],
      };
    });

    setStage4Message(`${submittedAt} 已提交 ${schoolName} ${application.channel} 申请`);
  };

  const exportArchivePdf = async () => {
    const desktop = window.desktop;
    setExportingArchive(true);
    setStage4Error("");
    try {
      const html = buildArchiveReportHtml({
        profile,
        applications: applicationsSorted,
        essays: essayRecords,
        submissions: submissionLogs,
        favoritesCount: favorites.length,
        compareCount: compareUniversities.length,
        progress: stage4Progress,
        universityById: allById,
        calendarEvents,
        timelineTasks,
      });

      if (desktop?.exportReportPdf) {
        const exportResult = await desktop.exportReportPdf({
          html,
          defaultDir: archiveRootPath ?? undefined,
          defaultFileName: `大学申请档案总览_${dayjs().format("YYYYMMDD")}.pdf`,
        });
        if (!exportResult.canceled && exportResult.filePath) {
          setStage4Message(`PDF 导出完成：${exportResult.filePath}`);
        }
      } else {
        const blob = new Blob([html], { type: "text/html;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `大学申请档案总览_${dayjs().format("YYYYMMDD_HHmmss")}.html`;
        anchor.click();
        URL.revokeObjectURL(url);
        setStage4Message("当前环境不支持原生 PDF，已导出 HTML 报告文件。");
      }
    } catch (error) {
      setStage4Error(`导出失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setExportingArchive(false);
    }
  };

  useEffect(() => {
    if (!archiveRootPath) return;
    const timer = window.setTimeout(() => {
      void syncStage4ToLocal();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    archiveRootPath,
    profile,
    applicationsSorted,
    essayRecords,
    submissionLogs,
    calendarEvents,
    timelineTasks,
    favorites,
    compareUniversities,
    stage5State,
    admissionResults,
    finalSummaryBundle.text,
    finalSummaryBundle.html,
    shareCardSvg,
  ]);

  useEffect(() => {
    setStage4State((prev) => {
      const existing = new Set(prev.submissions.map((item) => item.applicationId));
      const append: SubmissionLogRecord[] = [];
      applicationsSorted.forEach((application) => {
        if (!isSubmittedStatus(application.status)) return;
        if (existing.has(application.id)) return;
        const university = allById.get(application.schoolId);
        append.push({
          id: createLocalId("submit"),
          applicationId: application.id,
          schoolId: application.schoolId,
          schoolName: university ? university.nameZh ?? university.name : application.schoolId,
          channel: application.channel,
          submittedAt: application.submittedAt ?? dayjs().format("YYYY-MM-DD"),
          note: "",
        });
      });
      if (append.length === 0) return prev;
      return {
        ...prev,
        submissions: [...prev.submissions, ...append],
      };
    });
  }, [applicationsSorted, allById]);

  useEffect(() => {
    setStage5State((prev) => {
      const appById = new Map(applicationsSorted.map((item) => [item.id, item]));
      const nextResults: AdmissionResultRecord[] = [];
      let changed = false;

      prev.results.forEach((record) => {
        const application = appById.get(record.applicationId);
        if (!application) {
          changed = true;
          return;
        }
        const university = allById.get(application.schoolId);
        const nextSchoolName = university ? university.nameZh ?? university.name : record.schoolName;
        let nextRecord = record;
        if (
          record.schoolId !== application.schoolId ||
          record.channel !== application.channel ||
          record.schoolName !== nextSchoolName
        ) {
          changed = true;
          nextRecord = {
            ...record,
            schoolId: application.schoolId,
            schoolName: nextSchoolName,
            channel: application.channel,
          };
        }
        nextResults.push(nextRecord);
      });

      const known = new Set(nextResults.map((item) => item.applicationId));
      applicationsSorted.forEach((application) => {
        if (known.has(application.id)) return;
        const derived = deriveResultStatusFromApplication(application.status);
        if (
          derived === "unupdated" &&
          !application.deferFollowDate &&
          !application.waitlistFollowDate
        ) {
          return;
        }
        const university = allById.get(application.schoolId);
        if (!university) return;
        changed = true;
        nextResults.push({
          id: createLocalId("result"),
          applicationId: application.id,
          schoolId: application.schoolId,
          schoolName: university.nameZh ?? university.name,
          channel: application.channel,
          status: derived,
          followUpDate:
            derived === "waitlist"
              ? application.waitlistFollowDate
              : derived === "defer"
                ? application.deferFollowDate
                : null,
          followUpAction: "",
          screenshotFileName: null,
          screenshotPath: null,
          updatedAt: dayjs().toISOString(),
        });
      });

      if (!changed) return prev;
      return {
        ...prev,
        results: nextResults,
      };
    });
  }, [applicationsSorted, allById]);

  const sections: Array<{ band: MatchBand; title: string; items: typeof grouped.safety }> = [
    { band: "safety", title: "保底校", items: grouped.safety },
    { band: "match", title: "匹配校", items: grouped.match },
    { band: "reach", title: "冲刺校", items: grouped.reach },
    { band: "risky", title: "高风险校", items: grouped.risky },
  ];
  const selectedFavorite = selected ? favoriteIds.includes(selected.id) : false;
  const selectedInCompare = selected ? compareIds.includes(selected.id) : false;
  const compareLimitReached = compareIds.length >= MAX_COMPARE;
  const activeStageTab = STAGE_TABS.find((item) => item.key === activeTab) ?? STAGE_TABS[0];
  const visibleCountryCount = new Set(orderedFiltered.map((university) => university.countryCode)).size;

  return (
    <main ref={shellRef} className="shell" lang={uiLanguage === "en" ? "en" : "zh-CN"}>
      <header className="topbar topbarWorkbench">
        <div className="topbarBrandRow">
          <div className="titleBlock titleBlockCompact">
            <span className="eyebrow">Offline admissions command deck</span>
            <div className="titleRow">
              <h1>UniApply</h1>
              <div className="stageSignature">
                <strong>{activeStageTab.english}</strong>
                <small>{activeStageTab.label}</small>
              </div>
            </div>
            <p>
              University Application Planner
              {" | "}
              数据更新时间：{new Date(data.metadata.generatedAt).toLocaleString("zh-CN")} | 共加载{" "}
              {allUniversities.length} 所学校
            </p>
          </div>
          <div className="topbarRight topbarRightCompact">
            <div className="topbarMiniMeta">
              <span className="signalPill accent">{activeStageTab.label}</span>
              <span className="signalPill">Local memory active</span>
              <span className={aiSettings.enabled ? "signalPill accent" : "signalPill"}>
                {aiSettings.enabled
                  ? `AI ${
                      [
                        aiSettings.localAssistantEnabled ? "本地辅助" : null,
                        aiSettings.networkResearchEnabled ? "联网研究" : null,
                      ]
                        .filter(Boolean)
                        .join(" / ") || "已启用"
                    }`
                  : "AI 已关闭"}
              </span>
            </div>
          {SHOW_LEGACY_RANKING_IMPORT && (
            <>
              <div className="importActions">
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => triggerRankingImport("usnews")}
                >
                  导入 USNews 排名
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => downloadRankingTemplate("usnews")}
                >
                  下载 USNews 模板
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => triggerRankingImport("qs")}
                >
                  导入 QS 排名
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => downloadRankingTemplate("qs")}
                >
                  下载 QS 模板
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={resetRankingOverrides}
                  disabled={importedRankingCount === 0}
                  title={`缓存排名更新时间：${rankingImportedAtText}`}
                >
                  重置导入排名
                </button>
                <input
                  ref={usnewsImportInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.json"
                  style={{ display: "none" }}
                  onChange={(event) => {
                    void handleRankingFileChange("usnews", event);
                  }}
                />
                <input
                  ref={qsImportInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.json"
                  style={{ display: "none" }}
                  onChange={(event) => {
                    void handleRankingFileChange("qs", event);
                  }}
                />
              </div>
              {rankingImportMessage && <p className="importStatus success">{rankingImportMessage}</p>}
              {rankingImportError && <p className="importStatus error">{rankingImportError}</p>}
            </>
          )}
            <div className="statsPill">
              <span>当前筛选结果</span>
              <strong>{orderedFiltered.length}</strong>
              <small>{visibleCountryCount} 个国家正在可视化</small>
            </div>
            <button
              type="button"
              className={aiSettingsOpen ? "ghostBtn active" : "ghostBtn"}
              onClick={() => setAiSettingsOpen(true)}
            >
              AI 设置
            </button>
            <div className="languageSwitch" aria-label="Language switch">
              <button
                type="button"
                className={uiLanguage === "zh" ? "languageSwitchBtn active" : "languageSwitchBtn"}
                onClick={() => setUiLanguage("zh")}
              >
                中文
              </button>
              <button
                type="button"
                className={uiLanguage === "en" ? "languageSwitchBtn active" : "languageSwitchBtn"}
                onClick={() => setUiLanguage("en")}
              >
                English
              </button>
            </div>
          </div>
        </div>
        <div className="topbarControlRow">
          <section className="modeTabs modeTabsInline">
            {STAGE_TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={activeTab === item.key ? "modeBtn active" : "modeBtn"}
                onClick={() => setActiveTab(item.key)}
              >
                <span className="modeBtnIndex">{item.index}</span>
                <span className="modeBtnText">
                  <strong>{item.label}</strong>
                  <small>{item.english}</small>
                </span>
              </button>
            ))}
          </section>

          <section className="toolbar toolbarInline">
            <label className="toolbarSearch">
              学校检索
              <input
                value={query}
                onChange={(event) => handleQueryChange(event.target.value)}
                placeholder="支持中文、英文、学校缩写搜索（例：麻省理工 / MIT / 新加坡国立）"
              />
              <small>中英文、简称、城市和学校别名都可直接检索</small>
            </label>

            <label>
              评分维度
              <select
                value={dimension}
                onChange={(event) => setDimension(event.target.value as ScoreDimension)}
              >
                {Object.entries(METRIC_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              国家筛选
              <select value={countryFilter} onChange={(event) => setCountryFilter(event.target.value)}>
                <option value="all">全部国家</option>
                {countries.map(([code, info]) => (
                  <option key={code} value={code}>
                    {info.zh} ({code})
                  </option>
                ))}
              </select>
            </label>

            <label>
              气候筛选
              <select value={climateFilter} onChange={(event) => setClimateFilter(event.target.value)}>
                <option value="all">全部气候</option>
                <option value="cold">寒冷</option>
                <option value="mild">温和</option>
                <option value="warm">偏暖</option>
                <option value="hot">炎热</option>
              </select>
            </label>

            <label className="rangeLabel">
              最低综合分：<strong>{minScore}</strong>
              <input
                type="range"
                min={45}
                max={95}
                value={minScore}
                onChange={(event) => setMinScore(Number(event.target.value))}
              />
            </label>
          </section>
        </div>
      </header>

      {SHOW_LEGACY_RANKING_IMPORT && rankingImportPreview && (
        <section className="importPreviewOverlay" role="dialog" aria-modal="true">
          <div className="importPreviewModal">
            <div className="importPreviewHeader">
              <h3>
                排名导入预览 · {rankingSourceShortLabel(rankingImportPreview.source)}
              </h3>
              <p>
                文件：{rankingImportPreview.fileName} | 总行数 {rankingImportPreview.totalRows} | 可解析排名{" "}
                {rankingImportPreview.validRankRows} | 可更新学校{" "}
                {Object.keys(rankingImportPreview.updates).length}
              </p>
            </div>

            <div className="importPreviewStats">
              <div>
                <span>匹配成功</span>
                <strong>{rankingImportPreview.matchedRows.length}</strong>
              </div>
              <div>
                <span>未匹配</span>
                <strong>{rankingImportPreview.unmatchedRows.length}</strong>
              </div>
              <div>
                <span>无有效排名</span>
                <strong>{rankingImportPreview.skippedWithoutRank}</strong>
              </div>
            </div>

            <div className="importPreviewTables">
              <section className="importPreviewTableCard">
                <h4>匹配成功（最多显示前 30 条）</h4>
                {rankingImportPreview.matchedRows.length === 0 ? (
                  <p className="adviceText">暂无匹配成功记录。</p>
                ) : (
                  <div className="compareTableWrap">
                    <table className="compareTable">
                      <thead>
                        <tr>
                          <th>行号</th>
                          <th>学校</th>
                          <th>旧排名</th>
                          <th>新排名</th>
                          <th>年份</th>
                          <th>匹配方式</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rankingImportPreview.matchedRows.slice(0, 30).map((item) => (
                          <tr key={`${item.schoolId}_${item.row}`}>
                            <td>{item.row}</td>
                            <td>{item.schoolName}</td>
                            <td>{item.previousRank ?? "暂无"}</td>
                            <td>{item.rank}</td>
                            <td>{item.year ?? "沿用当前"}</td>
                            <td>{item.mode === "id" ? "ID" : "学校名"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="importPreviewTableCard">
                <h4>未匹配（最多显示前 30 条）</h4>
                {rankingImportPreview.unmatchedRows.length === 0 ? (
                  <p className="adviceText">全部匹配成功。</p>
                ) : (
                  <div className="compareTableWrap">
                    <table className="compareTable">
                      <thead>
                        <tr>
                          <th>行号</th>
                          <th>学校字段</th>
                          <th>失败原因</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rankingImportPreview.unmatchedRows.slice(0, 30).map((item) => (
                          <tr key={`unmatched_${item.row}`}>
                            <td>{item.row}</td>
                            <td>{item.schoolField ?? "-"}</td>
                            <td>{item.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            <div className="importPreviewActions">
              <button
                type="button"
                className="ghostBtn"
                onClick={() => setRankingImportPreview(null)}
              >
                取消
              </button>
              <button type="button" className="ghostBtn active" onClick={confirmRankingImport}>
                确认导入
              </button>
            </div>
          </div>
        </section>
      )}

      <p className="adviceText memoryHint">
        已启用跨阶段记忆：阶段一到阶段五的输入会自动本地保存并联动，不需要重复填写。
      </p>

      <section className="layout">
        <article className="mapPanel" ref={mapPanelRef}>
          <div className="mapModeBar">
            <div className="mapModeControls">
              <button
                type="button"
                className={mapDisplayMode === "simple" ? "ghostBtn active" : "ghostBtn"}
                onClick={() => setMapDisplayMode("simple")}
              >
                简易地图
              </button>
              <button
                type="button"
                className={mapDisplayMode === "detailed" ? "ghostBtn active" : "ghostBtn"}
                onClick={() => {
                  if (mapDisplayMode === "detailed") {
                    setDetailedMapProbeVersion((value) => value + 1);
                    return;
                  }
                  setMapDisplayMode("detailed");
                }}
              >
                详细地图（联网）
              </button>
              <button
                type="button"
                className={mapDisplayMode === "globe" ? "ghostBtn active" : "ghostBtn"}
                onClick={() => {
                  if (mapDisplayMode === "globe") {
                    setGlobeMapProbeVersion((value) => value + 1);
                    return;
                  }
                  setMapDisplayMode("globe");
                }}
              >
                3D 地球（联网）
              </button>
            </div>
            {showDetailedNetworkMap && (
              <div className="mapModeControls">
                {(Object.entries(DETAILED_MAP_SCOPE_LABELS) as Array<
                  [DetailedMapScope, string]
                >).map(([scope, label]) => (
                  <button
                    key={scope}
                    type="button"
                    className={detailedMapScope === scope ? "ghostBtn active" : "ghostBtn"}
                    onClick={() => setDetailedMapScope(scope)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mapLegend">
            <span>{METRIC_LABELS[dimension]}</span>
            <div className="mapLegendSwatch poor" />
            <small>较差</small>
            <div className="mapLegendSwatch mid" />
            <small>中等</small>
            <div className="mapLegendSwatch strong" />
            <small>最好</small>
          </div>

          {renderedMapDisplayMode === "simple" ? (
            <ComposableMap
              projection="geoMercator"
              projectionConfig={{ scale: 160 }}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
            >
              <ZoomableGroup
                center={center}
                zoom={zoom}
                onMoveEnd={(position: { coordinates: [number, number]; zoom: number }) => {
                  if (cameraAnimationFrameRef.current !== null) {
                    window.cancelAnimationFrame(cameraAnimationFrameRef.current);
                    cameraAnimationFrameRef.current = null;
                  }
                  setCenter(position.coordinates);
                  setZoom(position.zoom);
                }}
              >
                <Geographies geography={worldGeoUrl}>
                  {({ geographies }) =>
                    geographies.map((geography) => (
                      <Geography
                        key={geography.rsmKey}
                        geography={geography}
                        tabIndex={-1}
                        onMouseDown={(event) => event.preventDefault()}
                        fill="#1d2430"
                        stroke="#2f3a4a"
                        strokeWidth={0.5}
                      />
                    ))
                  }
                </Geographies>

                <Geographies geography={usStatesGeoUrl}>
                  {({ geographies }) =>
                    geographies.map((geography) => (
                      <Geography
                        key={`state-${geography.rsmKey}`}
                        geography={geography}
                        tabIndex={-1}
                        onMouseDown={(event) => event.preventDefault()}
                        fill="transparent"
                        stroke="#3f4e64"
                        strokeWidth={0.35}
                        opacity={0.88}
                      />
                    ))
                  }
                </Geographies>

                {orderedFiltered.map((university) => {
                  const score = scoreOfDimension(university, dimension);
                  const color = mapScoreToColor(score);
                  const strokeColor = mapScoreToStroke(score);
                  const radius = Math.max(0.82, Math.min(1.65, 0.72 + score / 155));
                  const selectedMarker = university.id === selected?.id;
                  const isInApplicationList = applicationSchoolIdSet.has(university.id);
                  const urgentEvent = urgentEventMapBySchoolId.get(university.id);

                  return (
                    <Marker
                      key={university.id}
                      coordinates={[university.coordinates.lon, university.coordinates.lat]}
                      tabIndex={-1}
                      onMouseEnter={(event) => handleMarkerHover(event, university)}
                      onMouseMove={(event) => handleMarkerHover(event, university)}
                      onMouseLeave={() => setHoverState(null)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => focusUniversity(university, false, false)}
                    >
                      <circle r={3.15} fill="transparent" />
                      {isInApplicationList && (
                        <circle
                          r={radius + 0.9}
                          className={
                            urgentEvent ? "applicationRing applicationRingUrgent" : "applicationRing"
                          }
                        />
                      )}
                      <circle
                      r={selectedMarker ? radius + 0.4 : radius}
                      className={selectedMarker ? "selectedMarkerPulse" : undefined}
                      fill={color}
                      stroke={selectedMarker ? "#fff7db" : strokeColor}
                      strokeWidth={selectedMarker ? 1.35 : 0.82}
                      opacity={0.92}
                    />
                    </Marker>
                  );
                })}
              </ZoomableGroup>
            </ComposableMap>
          ) : renderedMapDisplayMode === "detailed" ? (
            <div className="detailedMapWrap">
              {showDetailedNetworkMap ? (
                <iframe
                  key={`${detailedMapScope}_${dimension}_${orderedFiltered.length}`}
                  className="detailedMapFrame"
                  title="Detailed school map"
                  srcDoc={detailedMapDocument}
                  loading="lazy"
                />
              ) : (
                <div className="mapUnavailableState">
                  <h3>
                    {detailedMapReachability === "checking" ? "正在检测联网详细地图…" : "联网详细地图暂时不可用"}
                  </h3>
                  <p>
                    {detailedMapReachability === "checking"
                      ? "正在尝试连接 Leaflet 和 OpenStreetMap 资源。"
                      : "不再自动跳回简易地图。你可以保持当前模式，等 VPN 稳定后点击重试。"}
                  </p>
                  <div className="buttonRow">
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => setDetailedMapProbeVersion((value) => value + 1)}
                      disabled={detailedMapReachability === "checking"}
                    >
                      {detailedMapReachability === "checking" ? "检测中..." : "重新检测详细地图"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="globeMapWrap">
              {showGlobeMap ? (
                <iframe
                  ref={globeFrameRef}
                  className="globeMapFrame"
                  title="3D globe school map"
                  srcDoc={globeMapDocument}
                  loading="lazy"
                  onLoad={() => setGlobeFrameLoadVersion((value) => value + 1)}
                />
              ) : (
                <div className="mapUnavailableState mapUnavailableStateDark">
                  <h3>{globeMapReachability === "checking" ? "正在检测 3D 地球资源…" : "3D 地球资源暂时不可用"}</h3>
                  <p>
                    {globeMapReachability === "checking"
                      ? "正在尝试连接 globe.gl 脚本和地球纹理资源。"
                      : "不再自动跳回简易地图。VPN 恢复后直接在这里重试即可。"}
                  </p>
                  <div className="buttonRow">
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => setGlobeMapProbeVersion((value) => value + 1)}
                      disabled={globeMapReachability === "checking"}
                    >
                      {globeMapReachability === "checking" ? "检测中..." : "重新检测 3D 地球"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {renderedMapDisplayMode === "simple" && hoverState && hovered && (
            <aside
              className="hoverCard floating"
              style={{ left: `${hoverState.x}px`, top: `${hoverState.y}px` }}
            >
              <h3>{hovered.nameZh ?? hovered.name}</h3>
              <p>
                <span>国家/城市：</span>
                {hovered.countryZh ?? hovered.country} / {hovered.cityZh ?? hovered.city}
              </p>
              <p>
                <span>综合评分：</span>
                {hovered.overallScore}（{scoreToLabel(hovered.overallScore)}）
              </p>
              <p>
                <span>参考排名：</span>
                {formatRank(hovered)}
              </p>
              <p>
                <span>排名来源：</span>
                {formatRankingSource(hovered)}
              </p>
              <p className="introLine">{oneLine(hovered.intro)}</p>
            </aside>
          )}
        </article>

        <aside className="detailPanel">
          {activeTab === "map" ? (
            <>
              <section className="sectionCard">
                <h3>✨ AI 自然语言选校</h3>
                <p className="adviceText">
                  直接说你的需求，AI 会尽量映射成当前这套地图筛选条件，并保持现有 UI 交互不变。
                </p>
                <label className="prioritySlider">
                  需求描述
                  <input
                    type="text"
                    value={mapAiRequest}
                    onChange={(event) => setMapAiRequest(event.target.value)}
                    placeholder="例如：美国、计算机、预算 6 万以内、气候别太冷、想找实习资源强"
                  />
                </label>
                <div className="buttonRow" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void handleRunMapAi();
                    }}
                    disabled={!aiSettings.enabled || !aiSettings.localAssistantEnabled || mapAiState.loading}
                  >
                    {mapAiState.loading ? "AI 解析中..." : "AI 转成筛选条件"}
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      setMapAiRequest("");
                      setMapAiState({ loading: false, error: "", result: null });
                    }}
                  >
                    清空
                  </button>
                </div>
                {!aiSettings.enabled && (
                  <p className="adviceText">请先点右上角“AI 设置”启用 AI。</p>
                )}
                {mapAiState.error && <p className="adviceText aiErrorText">{mapAiState.error}</p>}
                {mapAiState.result && (
                  <div className="entryBlock">
                    <h5>AI 映射结果</h5>
                    <p className="adviceText">{mapAiState.result.data.summary}</p>
                    <div className="factRows">
                      <p>
                        <span>国家筛选</span>
                        <strong>{mapAiState.result.data.countryCode || "all"}</strong>
                      </p>
                      <p>
                        <span>气候筛选</span>
                        <strong>{mapAiState.result.data.climate}</strong>
                      </p>
                      <p>
                        <span>最低综合分</span>
                        <strong>{mapAiState.result.data.minScore ?? minScore}</strong>
                      </p>
                      <p>
                        <span>检索词</span>
                        <strong>{mapAiState.result.data.query || "未额外添加"}</strong>
                      </p>
                    </div>
                    <div className="reasonList">
                      {mapAiState.result.data.reasons.map((reason, index) => (
                        <p key={`map-ai-reason-${index}`} className="recReason">
                          - {reason}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {selected ? (
                <>
                <div className="heroPanel">
                  <h2>{selected.nameZh ? `${selected.nameZh} (${selected.name})` : selected.name}</h2>
                  <p>
                    {selected.countryZh ?? selected.country} · {selected.cityZh ?? selected.city}
                  </p>
                  <p className="rankLine">{formatRank(selected)}</p>
                  <p className="mutedHint">排名来源：{formatRankingSource(selected)}</p>
                  <div className="overallScore">
                    综合评分：<strong>{selected.overallScore}</strong>
                  </div>
                  <div className="heroActions">
                    <button
                      type="button"
                      className={selectedFavorite ? "ghostBtn active" : "ghostBtn"}
                      onClick={() => toggleFavorite(selected.id)}
                    >
                      {selectedFavorite ? "★ 已收藏" : "☆ 收藏"}
                    </button>
                    <button
                      type="button"
                      className={selectedInCompare ? "ghostBtn active" : "ghostBtn"}
                      disabled={!selectedInCompare && compareLimitReached}
                      onClick={() => toggleCompare(selected.id)}
                    >
                      {selectedInCompare ? "已加入对比" : "加入对比"}
                    </button>
                    <button
                      type="button"
                      className={applicationSchoolIdSet.has(selected.id) ? "ghostBtn active" : "ghostBtn"}
                      onClick={() => toggleApplicationSchool(selected.id)}
                    >
                      {applicationSchoolIdSet.has(selected.id) ? "已在申请清单" : "加入申请清单"}
                    </button>
                    <button
                      type="button"
                      className={mapDisplayMode === "detailed" ? "ghostBtn active" : "ghostBtn"}
                      onClick={() => setMapDisplayMode("detailed")}
                    >
                      查看详细地图
                    </button>
                    <button
                      type="button"
                      className={mapDisplayMode === "globe" ? "ghostBtn active" : "ghostBtn"}
                      onClick={() => {
                        setSelectedId(selected.id);
                        setMapDisplayMode("globe");
                      }}
                    >
                      查看 3D 地球
                    </button>
                    <button type="button" className="ghostBtn" onClick={() => setActiveTab("calendar")}>
                      打开申请日历
                    </button>
                  </div>
                </div>

                <section className="sectionCard">
                  <h3>📊 六维评分</h3>
                  <div className="scoreBars">
                    {[
                      { key: "academic", label: "🎓 学术", value: selected.metrics.academic },
                      { key: "safety", label: "🛡️ 安全", value: selected.metrics.safety },
                      { key: "value", label: "💰 性价比", value: selected.metrics.value },
                      { key: "employment", label: "💼 就业", value: selected.metrics.employment },
                      { key: "internship", label: "🧪 实习", value: selected.metrics.internship },
                      { key: "weather", label: "🌤️ 天气", value: selected.metrics.weather },
                    ].map((metric) => (
                      <div className="barRow" key={metric.key}>
                        <span>{metric.label}</span>
                        <div className="barTrack">
                          <div
                            className="barValue"
                            style={{
                              width: `${metric.value}%`,
                              backgroundColor: scoreToColor(metric.value),
                            }}
                          />
                        </div>
                        <strong>{metric.value}</strong>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="sectionCard">
                  <h3>🌤️ 城市气候与四季</h3>
                  <div className="weatherGrid">
                    <div>
                      <label>📍 最高</label>
                      <p>{selected.weather.highC}°C</p>
                    </div>
                    <div>
                      <label>❄️ 最低</label>
                      <p>{selected.weather.lowC}°C</p>
                    </div>
                    <div>
                      <label>💧 湿度</label>
                      <p>{selected.weather.humidity}%</p>
                    </div>
                    <div>
                      <label>☁️ 气候类型</label>
                      <p>{CLIMATE_LABELS[selected.weather.type]}</p>
                    </div>
                  </div>
                  <div className="seasonBar">
                    <div className="season spring" style={{ width: `${selected.seasons.spring}%` }} />
                    <div className="season summer" style={{ width: `${selected.seasons.summer}%` }} />
                    <div className="season autumn" style={{ width: `${selected.seasons.autumn}%` }} />
                    <div className="season winter" style={{ width: `${selected.seasons.winter}%` }} />
                  </div>
                  <div className="seasonLegend">
                    <span>🌱 春 {selected.seasons.spring}%</span>
                    <span>☀️ 夏 {selected.seasons.summer}%</span>
                    <span>🍁 秋 {selected.seasons.autumn}%</span>
                    <span>❄️ 冬 {selected.seasons.winter}%</span>
                  </div>
                </section>

                <section className="sectionCard">
                  <h3>🏙️ 城市经济与产业</h3>
                  <div className="factRows">
                    <p>
                      <span>👥 人口</span>
                      <strong>{formatMaybePeople(selected.cityPopulation)}</strong>
                    </p>
                    <p>
                      <span>💵 人均 GDP</span>
                      <strong>{formatMaybeUsd(selected.gdpPerCapitaUsd)}</strong>
                    </p>
                    <p>
                      <span>📈 发达度</span>
                      <strong>{formatMaybeScore(selected.cityDevelopment)}</strong>
                    </p>
                    <p>
                      <span>🏭 优势产业</span>
                      <strong>{formatMaybeList(selected.cityIndustries)}</strong>
                    </p>
                    <p>
                      <span>🏢 强势企业</span>
                      <strong>{formatMaybeList(selected.localCompanies)}</strong>
                    </p>
                  </div>
                </section>

                <section className="sectionCard">
                  <h3>🏫 学校信息</h3>
                  <div className="factRows">
                    <p>
                      <span>💳 学费区间</span>
                      <strong>{formatMaybeTuitionRange(selected.tuitionUsd)}</strong>
                    </p>
                    <p>
                      <span>🧑‍🎓 学校人数</span>
                      <strong>{formatMaybePeople(selected.schoolPopulation)}</strong>
                    </p>
                    <p>
                      <span>📚 师生比</span>
                      <strong>{formatMaybeRatio(selected.studentFacultyRatio)}</strong>
                    </p>
                    <p>
                      <span>🏅 诺奖人数</span>
                      <strong>{selected.nobelLaureates >= 0 ? selected.nobelLaureates : "暂无可靠公开数据"}</strong>
                    </p>
                    <p>
                      <span>⏱️ 录取难度</span>
                      <strong>{formatMaybeScore(selected.admissionDifficulty)}</strong>
                    </p>
                    <p>
                      <span>CN 中国学生占比</span>
                      <strong>{formatMaybePercent(selected.chineseStudentShare)}</strong>
                    </p>
                    <p>
                      <span>🤝 友好度</span>
                      <strong>{formatMaybeScore(selected.chineseFriendly)}</strong>
                    </p>
                    <p>
                      <span>🎯 优势专业</span>
                      <strong>{formatMaybeList(selected.strongMajors)}</strong>
                    </p>
                  </div>
                </section>

                <section className="sectionCard">
                  <h3>📌 选校建议与简介</h3>
                  <p className="adviceText">{selected.fitAdvice}</p>
                  <p className="adviceText">{selected.intro}</p>
                </section>
                <section className="sectionCard">
                  <div className="calendarHeaderRow">
                    <h3>🤖 AI 解读这所学校是否适合我</h3>
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => {
                        void handleRunSchoolFitAi();
                      }}
                      disabled={
                        !aiSettings.enabled ||
                        !aiSettings.localAssistantEnabled ||
                        schoolFitAiState.loading
                      }
                    >
                      {schoolFitAiState.loading ? "生成中..." : "AI 解读"}
                    </button>
                  </div>
                  {schoolFitAiStale && (
                    <p className="adviceText">你的画像或筛选条件已变化，建议重新生成 AI 解读。</p>
                  )}
                  {schoolFitAiState.error && (
                    <p className="adviceText aiErrorText">{schoolFitAiState.error}</p>
                  )}
                  {schoolFitAiState.result ? (
                    <>
                      <p className="adviceText">
                        <strong>{verdictLabel(schoolFitAiState.result.data.verdict)}</strong>
                        {" | "}
                        {schoolFitAiState.result.data.summary}
                      </p>
                      <div className="factRows">
                        <p>
                          <span>预算</span>
                          <strong>{schoolFitAiState.result.data.budgetNote}</strong>
                        </p>
                        <p>
                          <span>专业</span>
                          <strong>{schoolFitAiState.result.data.majorNote}</strong>
                        </p>
                        <p>
                          <span>就业</span>
                          <strong>{schoolFitAiState.result.data.employmentNote}</strong>
                        </p>
                        <p>
                          <span>下一步</span>
                          <strong>{schoolFitAiState.result.data.nextStep}</strong>
                        </p>
                      </div>
                      <div className="entryBlock">
                        <h5>适配亮点</h5>
                        <div className="reasonList">
                          {schoolFitAiState.result.data.strengths.map((item, index) => (
                            <p key={`fit-strength-${index}`} className="recReason">
                              - {item}
                            </p>
                          ))}
                        </div>
                      </div>
                      <div className="entryBlock">
                        <h5>需要注意</h5>
                        <div className="reasonList">
                          {schoolFitAiState.result.data.concerns.map((item, index) => (
                            <p key={`fit-concern-${index}`} className="recReason">
                              - {item}
                            </p>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="adviceText">
                      AI 会把六维评分、专业、地理、就业和预算翻译成一段更直观的中文判断。
                    </p>
                  )}
                </section>
              </>
              ) : (
                <div className="emptyState">
                  <h2>暂无结果</h2>
                  <p>请调整筛选条件或搜索关键词。</p>
                </div>
              )}
            </>
          ) : activeTab === "assessment" ? (
            <>
              <section className="sectionCard">
                <h3>🧾 背景录入（本地保存）</h3>
                <h4 className="subTitle">1) 标化成绩</h4>
                <div className="profileGrid">
                  <label>
                    当前 GPA
                    <input type="number" value={profile.gpa ?? ""} onChange={handleNumberInput("gpa")} />
                  </label>
                  <label>
                    GPA 满分
                    <input type="number" value={profile.gpaScale ?? ""} onChange={handleNumberInput("gpaScale")} />
                  </label>
                  <label>
                    英语考试
                    <select
                      value={profile.englishExam}
                      onChange={(event) =>
                        updateProfile("englishExam", event.target.value as StudentProfile["englishExam"])
                      }
                    >
                      <option value="none">暂不填写</option>
                      <option value="toefl">TOEFL</option>
                      <option value="ielts">IELTS</option>
                      <option value="duolingo">Duolingo</option>
                    </select>
                  </label>
                  <label>
                    英语总分
                    <input type="number" value={profile.englishScore ?? ""} onChange={handleNumberInput("englishScore")} />
                  </label>
                  <label>
                    SAT
                    <input type="number" value={profile.sat ?? ""} onChange={handleNumberInput("sat")} />
                  </label>
                  <label>
                    ACT
                    <input type="number" value={profile.act ?? ""} onChange={handleNumberInput("act")} />
                  </label>
                </div>
                <div className="profileGrid">
                  <label>
                    听力
                    <input type="number" value={profile.englishSubscores.listening ?? ""} onChange={handleEnglishSubscore("listening")} />
                  </label>
                  <label>
                    阅读
                    <input type="number" value={profile.englishSubscores.reading ?? ""} onChange={handleEnglishSubscore("reading")} />
                  </label>
                  <label>
                    口语
                    <input type="number" value={profile.englishSubscores.speaking ?? ""} onChange={handleEnglishSubscore("speaking")} />
                  </label>
                  <label>
                    写作
                    <input type="number" value={profile.englishSubscores.writing ?? ""} onChange={handleEnglishSubscore("writing")} />
                  </label>
                </div>

                <div className="entryBlock">
                  <h5>AP / IB / A-Level 科目与分数</h5>
                  <div className="entryGrid">
                    <select
                      value={courseDraft.curriculum}
                      onChange={(event) =>
                        setCourseDraft((prev) => ({ ...prev, curriculum: event.target.value as CourseItem["curriculum"] }))
                      }
                    >
                      <option value="AP">AP</option>
                      <option value="IB">IB</option>
                      <option value="A-Level">A-Level</option>
                    </select>
                    <input
                      type="text"
                      value={courseDraft.subject}
                      onChange={(event) => setCourseDraft((prev) => ({ ...prev, subject: event.target.value }))}
                      placeholder="科目名"
                    />
                    <input
                      type="text"
                      value={courseDraft.score}
                      onChange={(event) => setCourseDraft((prev) => ({ ...prev, score: event.target.value }))}
                      placeholder="分数"
                    />
                    <button type="button" className="ghostBtn" onClick={addCourse}>
                      添加科目
                    </button>
                  </div>
                  {profile.courses.length > 0 && (
                    <div className="entryList">
                      {profile.courses.map((course) => (
                        <div key={course.id} className="entryItem">
                          <span>{course.curriculum} · {course.subject} · {course.score}</span>
                          <button type="button" className="ghostBtn" onClick={() => removeCourse(course.id)}>移除</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <h4 className="subTitle">2) 学术背景</h4>
                <div className="profileGrid">
                  <label>
                    年级
                    <select
                      value={profile.gradeLevel ?? ""}
                      onChange={(event) => {
                        const raw = event.target.value;
                        updateProfile("gradeLevel", raw ? (Number(raw) as StudentProfile["gradeLevel"]) : null);
                      }}
                    >
                      <option value="">未填写</option>
                      <option value={10}>10 年级</option>
                      <option value={11}>11 年级</option>
                      <option value={12}>12 年级</option>
                    </select>
                  </label>
                  <label>
                    学校类型
                    <select
                      value={profile.schoolSystem}
                      onChange={(event) =>
                        updateProfile("schoolSystem", event.target.value as StudentProfile["schoolSystem"])
                      }
                    >
                      {SCHOOL_SYSTEM_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    年级排名百分位（0-100，越小越好）
                    <input type="number" value={profile.gradeRankPercent ?? ""} onChange={handleNumberInput("gradeRankPercent")} />
                  </label>
                  <label>
                    班级排名百分位（0-100，越小越好）
                    <input type="number" value={profile.classRankPercent ?? ""} onChange={handleNumberInput("classRankPercent")} />
                  </label>
                  <label>
                    Honors 数量
                    <input type="number" value={profile.honorsCount ?? ""} onChange={handleNumberInput("honorsCount")} />
                  </label>
                  <label>
                    AP 数量
                    <input type="number" value={profile.apCount ?? ""} onChange={handleNumberInput("apCount")} />
                  </label>
                  <label>
                    IB 数量
                    <input type="number" value={profile.ibCount ?? ""} onChange={handleNumberInput("ibCount")} />
                  </label>
                  <label>
                    A-Level 数量
                    <input type="number" value={profile.aLevelCount ?? ""} onChange={handleNumberInput("aLevelCount")} />
                  </label>
                  <label>
                    课程难度手动补充（可不填）
                    <input type="number" value={profile.courseRigor ?? ""} onChange={handleNumberInput("courseRigor")} />
                  </label>
                </div>

                <h4 className="subTitle">3) 活动列表</h4>
                <div className="entryGrid activityGrid">
                  <select
                    value={activityDraft.type}
                    onChange={(event) =>
                      setActivityDraft((prev) => ({ ...prev, type: event.target.value as ActivityItem["type"] }))
                    }
                  >
                    {ACTIVITY_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={activityDraft.name}
                    onChange={(event) => setActivityDraft((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="活动名称"
                  />
                  <input
                    type="date"
                    value={activityDraft.startDate}
                    onChange={(event) => setActivityDraft((prev) => ({ ...prev, startDate: event.target.value }))}
                  />
                  <input
                    type="date"
                    value={activityDraft.endDate}
                    onChange={(event) => setActivityDraft((prev) => ({ ...prev, endDate: event.target.value }))}
                  />
                  <input
                    type="number"
                    value={activityDraft.hours ?? ""}
                    onChange={(event) =>
                      setActivityDraft((prev) => ({ ...prev, hours: parseNumberInput(event.target.value) }))
                    }
                    placeholder="总小时数"
                  />
                  <select
                    value={activityDraft.roleLevel}
                    onChange={(event) =>
                      setActivityDraft((prev) => ({ ...prev, roleLevel: clamp(Number(event.target.value), 0, 4) }))
                    }
                  >
                    {LEVEL_OPTIONS.map((option) => (
                      <option key={`role-${option.value}`} value={option.value}>职位：{option.label}</option>
                    ))}
                  </select>
                  <select
                    value={activityDraft.impactLevel}
                    onChange={(event) =>
                      setActivityDraft((prev) => ({ ...prev, impactLevel: clamp(Number(event.target.value), 0, 4) }))
                    }
                  >
                    {LEVEL_OPTIONS.map((option) => (
                      <option key={`impact-${option.value}`} value={option.value}>影响力：{option.label}</option>
                    ))}
                  </select>
                  <button type="button" className="ghostBtn" onClick={addActivity}>添加活动</button>
                </div>
                {profile.activities.length > 0 && (
                  <div className="entryList">
                    {profile.activities.map((activity) => (
                      <div key={activity.id} className="entryItem">
                        <span>
                          {activity.name} · {activity.type} · {activity.startDate || "未填"} ~ {activity.endDate || "未填"} ·
                          {activity.hours ?? 0}h · 职位{activity.roleLevel} · 影响力{activity.impactLevel}
                        </span>
                        <button type="button" className="ghostBtn" onClick={() => removeActivity(activity.id)}>移除</button>
                      </div>
                    ))}
                  </div>
                )}

                <h4 className="subTitle">4) 奖项与竞赛</h4>
                <div className="entryGrid awardGrid">
                  <input
                    type="text"
                    value={awardDraft.name}
                    onChange={(event) => setAwardDraft((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="奖项名称"
                  />
                  <input
                    type="text"
                    value={awardDraft.subject}
                    onChange={(event) => setAwardDraft((prev) => ({ ...prev, subject: event.target.value }))}
                    placeholder="学科类型"
                  />
                  <input
                    type="date"
                    value={awardDraft.date}
                    onChange={(event) => setAwardDraft((prev) => ({ ...prev, date: event.target.value }))}
                  />
                  <select
                    value={awardDraft.level}
                    onChange={(event) => setAwardDraft((prev) => ({ ...prev, level: clamp(Number(event.target.value), 0, 4) }))}
                  >
                    {LEVEL_OPTIONS.map((option) => (
                      <option key={`award-level-${option.value}`} value={option.value}>级别：{option.label}</option>
                    ))}
                  </select>
                  <select
                    value={awardDraft.weight}
                    onChange={(event) => setAwardDraft((prev) => ({ ...prev, weight: clamp(Number(event.target.value), 0, 4) }))}
                  >
                    {LEVEL_OPTIONS.map((option) => (
                      <option key={`award-weight-${option.value}`} value={option.value}>含金量：{option.label}</option>
                    ))}
                  </select>
                  <input
                    type="file"
                    onChange={(event) =>
                      setAwardDraft((prev) => ({
                        ...prev,
                        screenshotName: event.target.files?.[0]?.name,
                      }))
                    }
                  />
                  <button type="button" className="ghostBtn" onClick={addAward}>添加奖项</button>
                </div>
                {profile.awards.length > 0 && (
                  <div className="entryList">
                    {profile.awards.map((award) => (
                      <div key={award.id} className="entryItem">
                        <span>
                          {award.name} · {award.subject} · {award.date || "未填"} · 级别{award.level} · 含金量{award.weight}
                          {award.screenshotName ? ` · 截图:${award.screenshotName}` : ""}
                        </span>
                        <button type="button" className="ghostBtn" onClick={() => removeAward(award.id)}>移除</button>
                      </div>
                    ))}
                  </div>
                )}

                <h4 className="subTitle">5) 科研 / 实习 / 夏校</h4>
                <div className="entryGrid researchGrid">
                  <select
                    value={researchDraft.type}
                    onChange={(event) =>
                      setResearchDraft((prev) => ({ ...prev, type: event.target.value as ResearchItem["type"] }))
                    }
                  >
                    {RESEARCH_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={researchDraft.name}
                    onChange={(event) => setResearchDraft((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="项目名称"
                  />
                  <input
                    type="date"
                    value={researchDraft.startDate}
                    onChange={(event) => setResearchDraft((prev) => ({ ...prev, startDate: event.target.value }))}
                  />
                  <input
                    type="date"
                    value={researchDraft.endDate}
                    onChange={(event) => setResearchDraft((prev) => ({ ...prev, endDate: event.target.value }))}
                  />
                  <select
                    value={researchDraft.level}
                    onChange={(event) =>
                      setResearchDraft((prev) => ({ ...prev, level: clamp(Number(event.target.value), 0, 4) }))
                    }
                  >
                    {LEVEL_OPTIONS.map((option) => (
                      <option key={`research-level-${option.value}`} value={option.value}>强度：{option.label}</option>
                    ))}
                  </select>
                  <button type="button" className="ghostBtn" onClick={addResearch}>添加项目</button>
                </div>
                {profile.researchItems.length > 0 && (
                  <div className="entryList">
                    {profile.researchItems.map((item) => (
                      <div key={item.id} className="entryItem">
                        <span>{item.name} · {item.type} · {item.startDate || "未填"} ~ {item.endDate || "未填"} · 强度{item.level}</span>
                        <button type="button" className="ghostBtn" onClick={() => removeResearch(item.id)}>移除</button>
                      </div>
                    ))}
                  </div>
                )}

                <h4 className="subTitle">5.1) 快速强度（可选，不填明细时使用）</h4>
                <div className="profileGrid">
                  <label>
                    活动强度（手动）
                    <select
                      value={profile.activityLevel}
                      onChange={(event) =>
                        updateProfile("activityLevel", clamp(Number(event.target.value), 0, 4))
                      }
                    >
                      {LEVEL_OPTIONS.map((option) => (
                        <option key={`activity-level-${option.value}`} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    奖项含金量（手动）
                    <select
                      value={profile.awardLevel}
                      onChange={(event) =>
                        updateProfile("awardLevel", clamp(Number(event.target.value), 0, 4))
                      }
                    >
                      {LEVEL_OPTIONS.map((option) => (
                        <option key={`award-level-fallback-${option.value}`} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    科研/实习/夏校（手动）
                    <select
                      value={profile.researchLevel}
                      onChange={(event) =>
                        updateProfile("researchLevel", clamp(Number(event.target.value), 0, 4))
                      }
                    >
                      {LEVEL_OPTIONS.map((option) => (
                        <option key={`research-level-fallback-${option.value}`} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <h4 className="subTitle">6) 个人偏好</h4>
                <div className="profileGrid">
                  <label>
                    意向专业
                    <input
                      type="text"
                      value={profile.intendedMajor}
                      onChange={(event) => updateProfile("intendedMajor", event.target.value)}
                      placeholder="例如 CS / 数学 / 商科"
                    />
                  </label>
                  <label>
                    气候偏好
                    <select
                      value={profile.climatePreference}
                      onChange={(event) =>
                        updateProfile("climatePreference", event.target.value as StudentProfile["climatePreference"])
                      }
                    >
                      <option value="any">不限</option>
                      <option value="cold">冷</option>
                      <option value="mild">温和</option>
                      <option value="warm">热</option>
                      <option value="hot">炎热</option>
                    </select>
                  </label>
                  <label>
                    年预算（USD）
                    <input type="number" value={profile.annualBudgetUsd ?? ""} onChange={handleNumberInput("annualBudgetUsd")} />
                  </label>
                  <label>
                    就业倾向
                    <select
                      value={profile.employmentGoal}
                      onChange={(event) =>
                        updateProfile("employmentGoal", event.target.value as StudentProfile["employmentGoal"])
                      }
                    >
                      <option value="global">全球机会</option>
                      <option value="return_cn">回国发展</option>
                      <option value="local">留在当地</option>
                    </select>
                  </label>
                  <label>
                    城市偏好
                    <select
                      value={profile.cityPreference}
                      onChange={(event) =>
                        updateProfile("cityPreference", event.target.value as StudentProfile["cityPreference"])
                      }
                    >
                      <option value="any">不限</option>
                      <option value="large">大城市</option>
                      <option value="small">小城镇</option>
                    </select>
                  </label>
                </div>

                <label className="prioritySlider">
                  安全优先级：<strong>{profile.safetyPriority}</strong>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={profile.safetyPriority}
                    onChange={(event) =>
                      updateProfile("safetyPriority", clamp(Number(event.target.value), 0, 100))
                    }
                  />
                </label>

                <div className="countryPreferenceWrap">
                  <p>意向国家（可多选，空则不限制）</p>
                  <div className="countryChipWrap">
                    {countries.map(([code, info]) => (
                      <button
                        key={code}
                        type="button"
                        className={profile.intendedCountries.includes(code) ? "countryChip active" : "countryChip"}
                        onClick={() => toggleCountryPref(code)}
                      >
                        {info.zh}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="buttonRow">
                  <button type="button" className="ghostBtn" onClick={() => setProfile(DEFAULT_STUDENT_PROFILE)}>
                    重置输入
                  </button>
                </div>
              </section>

              <section className="sectionCard">
                <h3>🧠 算法结果</h3>
                {!matchBundle.breakdown.isReady && (
                  <p className="adviceText">
                    还不能生成评估分和推荐列表。请先完成：
                    {matchBundle.breakdown.missingInputs.map((item) => `【${item}】`).join(" ")}
                  </p>
                )}
                <div className="scoreSummaryGrid">
                  <div><span>学生综合竞争力 S</span><strong>{displayScore(matchBundle.breakdown.finalScore)}</strong></div>
                  <div><span>学术分</span><strong>{displayScore(matchBundle.breakdown.academic)}</strong></div>
                  <div><span>背景分</span><strong>{displayScore(matchBundle.breakdown.background)}</strong></div>
                  <div><span>专业基线</span><strong>{displayScore(matchBundle.breakdown.majorFit)}</strong></div>
                </div>
                <div className="scoreSummaryGrid">
                  <div><span>GPA 分</span><strong>{displayScore(matchBundle.breakdown.components.gpa)}</strong></div>
                  <div><span>语言分</span><strong>{displayScore(matchBundle.breakdown.components.english)}</strong></div>
                  <div><span>SAT/ACT 分</span><strong>{displayScore(matchBundle.breakdown.components.standardized)}</strong></div>
                  <div><span>课程难度分</span><strong>{displayScore(matchBundle.breakdown.components.courseRigor)}</strong></div>
                  <div><span>排名百分位分</span><strong>{displayScore(matchBundle.breakdown.components.rankPercentile)}</strong></div>
                  <div><span>活动分</span><strong>{displayScore(matchBundle.breakdown.components.activity)}</strong></div>
                  <div><span>奖项分</span><strong>{displayScore(matchBundle.breakdown.components.award)}</strong></div>
                  <div><span>科研/实习/夏校分</span><strong>{displayScore(matchBundle.breakdown.components.research)}</strong></div>
                </div>
                <p className="adviceText">
                  学生得分 S = 学术(45%) + 背景(35%) + 专业匹配(20%)；
                  匹配度 M = 100 - 学术差距惩罚(含非线性放大) - 国家偏差×1.2 - 气候惩罚×0.5 - 预算惩罚×1.0 - 安全惩罚×0.5
                </p>
                {profile.intendedCountries.length > 0 && (
                  <p className="adviceText">
                    当前已启用意向国家严格筛选：推荐列表只包含你选中的国家。
                  </p>
                )}
                <p className="adviceText">
                  当前推荐池学校数：<strong>{recommendationResults.length}</strong> 所（会随你的标化、BG与偏好实时变化）。
                </p>
              </section>

              <section className="sectionCard">
                <div className="calendarHeaderRow">
                  <h3>🤖 AI 选校建议 + 缺口诊断</h3>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void handleRunAssessmentAi();
                    }}
                    disabled={
                      !aiSettings.enabled ||
                      !aiSettings.localAssistantEnabled ||
                      !matchBundle.breakdown.isReady ||
                      assessmentAiState.loading
                    }
                  >
                    {assessmentAiState.loading ? "生成中..." : "生成 AI 分析"}
                  </button>
                </div>
                {!aiSettings.enabled && (
                  <p className="adviceText">请先在右上角打开 AI 设置。</p>
                )}
                {assessmentAiStale && (
                  <p className="adviceText">你的背景或推荐池已变化，建议重新生成 AI 诊断。</p>
                )}
                {assessmentAiState.error && (
                  <p className="adviceText aiErrorText">{assessmentAiState.error}</p>
                )}
                {assessmentAiState.result ? (
                  <>
                    <p className="adviceText">{assessmentAiState.result.data.summary}</p>
                    <div className="factRows">
                      <p>
                        <span>专业理解</span>
                        <strong>{assessmentAiState.result.data.majorInterpretation}</strong>
                      </p>
                      <p>
                        <span>选校组合</span>
                        <strong>{assessmentAiState.result.data.shortlistStrategy}</strong>
                      </p>
                    </div>
                    <div className="entryBlock">
                      <h5>短板优先级</h5>
                      <div className="entryList">
                        {assessmentAiState.result.data.weaknesses.map((item, index) => (
                          <div key={`weakness-${index}`} className="entryItem">
                            <span>
                              {impactLabel(item.impact)} · {item.area}
                            </span>
                            <span className="essayPath">{item.diagnosis}</span>
                            <span className="essayPath">未来 90 天：{item.next90Days}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="entryBlock">
                      <h5>AI 推荐先看的学校</h5>
                      <div className="entryList">
                        {assessmentAiState.result.data.schoolPicks.map((item) => (
                          <div key={`school-pick-${item.schoolId}`} className="entryItem">
                            <span>
                              {item.schoolName} · {MATCH_BAND_LABELS[item.band]}
                            </span>
                            <span className="essayPath">{item.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="entryBlock">
                      <h5>接下来最该做什么</h5>
                      <div className="reasonList">
                        {assessmentAiState.result.data.nextActions.map((item, index) => (
                          <p key={`next-action-${index}`} className="recReason">
                            - {item}
                          </p>
                        ))}
                      </div>
                    </div>
                    {assessmentAiState.result.data.riskNotes.length > 0 && (
                      <div className="entryBlock">
                        <h5>风险提醒</h5>
                        <div className="reasonList">
                          {assessmentAiState.result.data.riskNotes.map((item, index) => (
                            <p key={`risk-${index}`} className="recReason">
                              - {item}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="adviceText">
                    这里会基于你当前填写的成绩、活动、奖项、科研和本地推荐池，生成更易读的策略判断。
                  </p>
                )}
              </section>

              <section className="sectionCard">
                <h3>🧩 BG 与简历生成（阶段二）</h3>
                <p className="adviceText">
                  下面内容基于你当前已填写的背景实时生成，并自动继承跨阶段本地记忆。
                </p>
                <div className="buttonRow">
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void copyGeneratedDoc("BG总结", bgSummaryText);
                    }}
                  >
                    复制 BG 总结
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void copyGeneratedDoc("简历草稿", resumeMarkdown);
                    }}
                  >
                    复制简历草稿
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() =>
                      exportGeneratedDoc(`BG总结_${dayjs().format("YYYYMMDD_HHmm")}.txt`, bgSummaryText)
                    }
                  >
                    导出 BG 文本
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() =>
                      exportGeneratedDoc(
                        `简历草稿_${dayjs().format("YYYYMMDD_HHmm")}.md`,
                        resumeMarkdown,
                      )
                    }
                  >
                    导出简历 Markdown
                  </button>
                </div>
                {assessmentDocMessage && <p className="adviceText">{assessmentDocMessage}</p>}
                <div className="entryBlock">
                  <h5>BG 总结预览</h5>
                  <pre className="docPreview">{bgSummaryText}</pre>
                </div>
                <div className="entryBlock">
                  <h5>简历草稿预览（Markdown）</h5>
                  <pre className="docPreview">{resumeMarkdown}</pre>
                </div>
              </section>

              {sections.map((section) => (
                <section className="sectionCard" key={section.band}>
                  <h3>🎯 {section.title}（{section.items.length}）</h3>
                  {section.items.length === 0 ? (
                    <p className="adviceText">暂无该分层结果。</p>
                  ) : (
                    <div className="recommendationList">
                      {section.items.slice(0, 6).map((item) => {
                        const university = allById.get(item.universityId);
                        if (!university) return null;
                        const isFavorite = favoriteIds.includes(university.id);
                        const inCompare = compareIds.includes(university.id);
                        return (
                          <article key={`${section.band}-${university.id}`} className="recommendationItem">
                            <div className="recHead"><h4>{university.nameZh ?? university.name}</h4><span className={`bandTag ${item.band}`}>{MATCH_BAND_LABELS[item.band]}</span></div>
                            <p className="recMeta">
                              {university.countryZh ?? university.country} · {university.cityZh ?? university.city} · {formatRank(university)} · 匹配度 <strong>{item.matchScore}</strong>
                            </p>
                            <p className="recReason">
                              学生分 S={item.studentScore} · 学校难度 U={item.schoolDifficulty} · 分层难度 B={item.bandDifficulty} · 难度差 Δ={item.difficultyDelta >= 0 ? "+" : ""}{item.difficultyDelta} · 惩罚(国/气候/预算/安全)=
                              {item.penalties.country.toFixed(1)}/{item.penalties.climate.toFixed(1)}/{item.penalties.budget.toFixed(1)}/{item.penalties.safety.toFixed(1)}
                            </p>
                            <div className="reasonList">
                              {item.reasons.map((reason, index) => (
                                <p key={`${item.universityId}-reason-${index}`} className="recReason">- {reason}</p>
                              ))}
                            </div>
                            <div className="buttonRow">
                              <button type="button" className="ghostBtn" onClick={() => focusUniversity(university, true)}>地图定位</button>
                              <button type="button" className={isFavorite ? "ghostBtn active" : "ghostBtn"} onClick={() => toggleFavorite(university.id)}>{isFavorite ? "已收藏" : "收藏"}</button>
                              <button type="button" className={inCompare ? "ghostBtn active" : "ghostBtn"} disabled={!inCompare && compareLimitReached} onClick={() => toggleCompare(university.id)}>{inCompare ? "已对比" : "加入对比"}</button>
                              <button
                                type="button"
                                className={applicationSchoolIdSet.has(university.id) ? "ghostBtn active" : "ghostBtn"}
                                onClick={() => toggleApplicationSchool(university.id)}
                              >
                                {applicationSchoolIdSet.has(university.id) ? "已在申请清单" : "加入申请清单"}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              ))}

              <section className="sectionCard">
                <h3>🆚 多校对比（最多{MAX_COMPARE}所）</h3>
                {compareUniversities.length === 0 ? <p className="adviceText">先从推荐列表里加入对比学校。</p> : (
                  <div className="compareTableWrap">
                    <table className="compareTable">
                      <thead>
                        <tr>
                          <th>学校</th>
                          <th>匹配度</th>
                          <th>分层</th>
                          <th>推荐等级</th>
                          <th>学术</th>
                          <th>安全</th>
                          <th>性价比</th>
                          <th>就业</th>
                          <th>实习</th>
                          <th>天气</th>
                          <th>学费区间</th>
                          <th>录取难度</th>
                          <th>中国学生占比</th>
                          <th>友好度</th>
                          <th>城市人口</th>
                          <th>学校人数</th>
                          <th>师生比</th>
                          <th>GDP</th>
                          <th>气候</th>
                          <th>优势专业</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compareUniversities.map((university) => {
                          const result = matchById.get(university.id);
                          const band = result?.band ?? "risky";
                          return (
                            <tr key={`c-${university.id}`}>
                              <td>{university.nameZh ?? university.name}</td>
                              <td>{result?.matchScore ?? 0}</td>
                              <td>{MATCH_BAND_LABELS[band]}</td>
                              <td>{scoreToLabel(university.overallScore)}</td>
                              <td>{university.metrics.academic}</td>
                              <td>{university.metrics.safety}</td>
                              <td>{university.metrics.value}</td>
                              <td>{university.metrics.employment}</td>
                              <td>{university.metrics.internship}</td>
                              <td>{university.metrics.weather}</td>
                              <td>{formatMaybeTuitionRange(university.tuitionUsd)}</td>
                              <td>{formatMaybeScore(university.admissionDifficulty)}</td>
                              <td>{formatMaybePercent(university.chineseStudentShare)}</td>
                              <td>{formatMaybeScore(university.chineseFriendly)}</td>
                              <td>{formatMaybePeople(university.cityPopulation)}</td>
                              <td>{formatMaybePeople(university.schoolPopulation)}</td>
                              <td>{formatMaybeRatio(university.studentFacultyRatio)}</td>
                              <td>{formatMaybeUsd(university.gdpPerCapitaUsd)}</td>
                              <td>{CLIMATE_LABELS[university.climate]}</td>
                              <td>{formatMaybeList(university.strongMajors)}</td>
                              <td><button type="button" className="ghostBtn" onClick={() => toggleCompare(university.id)}>移除</button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>⭐ 收藏学校（{favorites.length}）</h3>
                {favorites.length === 0 ? <p className="adviceText">暂无收藏。</p> : (
                  <div className="favoriteList">
                    {favorites.slice(0, 20).map((university) => (
                      <article className="favoriteItem" key={`f-${university.id}`}>
                        <div>
                          <h4>{university.nameZh ?? university.name}</h4>
                          <p>{university.countryZh ?? university.country} · {university.cityZh ?? university.city}</p>
                        </div>
                        <div className="buttonRow">
                          <button type="button" className="ghostBtn" onClick={() => focusUniversity(university, true)}>地图定位</button>
                          <button type="button" className="ghostBtn" onClick={() => toggleFavorite(university.id)}>取消收藏</button>
                          <button
                            type="button"
                            className={applicationSchoolIdSet.has(university.id) ? "ghostBtn active" : "ghostBtn"}
                            onClick={() => toggleApplicationSchool(university.id)}
                          >
                            {applicationSchoolIdSet.has(university.id) ? "已在申请清单" : "加入申请清单"}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          ) : activeTab === "calendar" ? (
            <>
              <section className="sectionCard">
                <h3>🗂️ 申请清单管理</h3>
                <p className="adviceText">
                  支持批量导入、拖拽排序、通道标记（ED/EA/RD/UCAS/自定义）与所有关键日期本地编辑。
                </p>
                <div className="buttonRow">
                  <button type="button" className="ghostBtn" onClick={addFavoritesToApplications}>
                    导入收藏到申请清单
                  </button>
                  <button type="button" className="ghostBtn" onClick={() => setActiveTab("assessment")}>
                    去背景评估选校
                  </button>
                  <button type="button" className="ghostBtn" onClick={clearApplications}>
                    清空申请清单
                  </button>
                </div>

                {applicationUniversities.length === 0 ? (
                  <p className="adviceText">当前还没有申请学校，先从地图、推荐结果或收藏中加入。</p>
                ) : (
                  <div className="applicationList">
                    {applicationUniversities.map(({ application, university }) => {
                      const urgentEvent = urgentEventMapBySchoolId.get(application.schoolId);
                      return (
                        <article
                          key={application.id}
                          className={
                            draggingApplicationId === application.id
                              ? "applicationCard dragging"
                              : "applicationCard"
                          }
                          draggable
                          onDragStart={() => setDraggingApplicationId(application.id)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={() => {
                            if (!draggingApplicationId) return;
                            reorderApplication(draggingApplicationId, application.id);
                            setDraggingApplicationId(null);
                          }}
                          onDragEnd={() => setDraggingApplicationId(null)}
                        >
                          <div className="applicationCardHead">
                            <div>
                              <h4>{university.nameZh ?? university.name}</h4>
                              <p>
                                {university.countryZh ?? university.country} ·{" "}
                                {channelDisplay(application.channel, application.customChannelName)} ·{" "}
                                {formatRank(university)}
                              </p>
                            </div>
                            <div className="buttonRow">
                              {urgentEvent && (
                                <span className={`eventPill ${urgencyColorClass(urgentEvent.urgency)}`}>
                                  {calendarEventTypeLabel(urgentEvent.type)} ·{" "}
                                  {daysLeftText(urgentEvent.daysLeft)}
                                </span>
                              )}
                              <button
                                type="button"
                                className="ghostBtn"
                                onClick={() => {
                                  focusUniversity(university, true);
                                  setActiveTab("map");
                                }}
                              >
                                地图定位
                              </button>
                              <button
                                type="button"
                                className="ghostBtn"
                                onClick={() => removeApplicationRecord(application.id)}
                              >
                                移除
                              </button>
                            </div>
                          </div>

                          <div className="applicationGrid">
                            <label>
                              申请通道
                              <select
                                value={application.channel}
                                onChange={(event) =>
                                  updateApplicationChannel(
                                    application.id,
                                    event.target.value as ApplicationChannel,
                                  )
                                }
                              >
                                <option value="ED">ED</option>
                                <option value="EA">EA</option>
                                <option value="RD">RD</option>
                                <option value="UC">UC</option>
                                <option value="UCAS">UCAS</option>
                                <option value="CUSTOM">自定义</option>
                              </select>
                            </label>
                            {application.channel === "CUSTOM" && (
                              <label>
                                自定义通道名
                                <input
                                  type="text"
                                  value={application.customChannelName ?? ""}
                                  onChange={(event) =>
                                    updateApplicationRecord(application.id, (record) => ({
                                      ...record,
                                      customChannelName: event.target.value,
                                      updatedAt: dayjs().toISOString(),
                                    }))
                                  }
                                  placeholder="如 Priority / Scholarship"
                                />
                              </label>
                            )}
                            <label>
                              当前状态
                              <select
                                value={application.status}
                                onChange={(event) =>
                                  updateApplicationRecord(application.id, (record) => ({
                                    ...record,
                                    status: event.target.value as ApplicationStatus,
                                    submittedAt:
                                      event.target.value === "submitted"
                                        ? record.submittedAt ?? dayjs().format("YYYY-MM-DD")
                                        : record.submittedAt,
                                    updatedAt: dayjs().toISOString(),
                                  }))
                                }
                              >
                                <option value="planning">筹备中</option>
                                <option value="submitted">已提交</option>
                                <option value="offer">Offer</option>
                                <option value="defer">Defer</option>
                                <option value="waitlist">Waitlist</option>
                                <option value="reject">Reject</option>
                              </select>
                            </label>
                            <label>
                              截止日期
                              <input
                                type="date"
                                value={application.deadlineDate ?? ""}
                                onChange={(event) =>
                                  updateApplicationRecord(application.id, (record) => ({
                                    ...record,
                                    deadlineDate: event.target.value || null,
                                    updatedAt: dayjs().toISOString(),
                                  }))
                                }
                              />
                            </label>
                            <label>
                              放榜日期
                              <input
                                type="date"
                                value={application.decisionDate ?? ""}
                                onChange={(event) =>
                                  updateApplicationRecord(application.id, (record) => ({
                                    ...record,
                                    decisionDate: event.target.value || null,
                                    updatedAt: dayjs().toISOString(),
                                  }))
                                }
                              />
                            </label>
                            <label>
                              WL 跟进日期
                              <input
                                type="date"
                                value={application.waitlistFollowDate ?? ""}
                                onChange={(event) =>
                                  updateApplicationRecord(application.id, (record) => ({
                                    ...record,
                                    waitlistFollowDate: event.target.value || null,
                                    updatedAt: dayjs().toISOString(),
                                  }))
                                }
                              />
                            </label>
                            <label>
                              Defer 跟进日期
                              <input
                                type="date"
                                value={application.deferFollowDate ?? ""}
                                onChange={(event) =>
                                  updateApplicationRecord(application.id, (record) => ({
                                    ...record,
                                    deferFollowDate: event.target.value || null,
                                    updatedAt: dayjs().toISOString(),
                                  }))
                                }
                              />
                            </label>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <div className="calendarHeaderRow">
                  <h3>🤖 AI 日期补全与流程规划</h3>
                  <div className="buttonRow">
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => {
                        void handleRunCalendarAi();
                      }}
                      disabled={
                        !aiSettings.enabled ||
                        !aiSettings.networkResearchEnabled ||
                        calendarAiState.loading
                      }
                    >
                      {calendarAiState.loading ? "搜索中..." : "AI 搜索日期并规划"}
                    </button>
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={applyCalendarAiDates}
                      disabled={!calendarAiState.result}
                    >
                      应用 AI 日期到日历
                    </button>
                  </div>
                </div>
                <p className="adviceText">
                  联网研究型 AI 会优先查官方 admissions / UCAS 页面，并展示来源与生成时间。应用后会自动回填到你当前日历。
                </p>
                {!aiSettings.enabled && (
                  <p className="adviceText">请先在右上角打开 AI 设置。</p>
                )}
                {calendarAiStale && (
                  <p className="adviceText">你的申请清单或日期已变化，建议重新生成 AI 路线图。</p>
                )}
                {calendarAiState.error && (
                  <p className="adviceText aiErrorText">{calendarAiState.error}</p>
                )}
                {calendarAiState.result ? (
                  <>
                    <p className="adviceText">{calendarAiState.result.data.summary}</p>
                    <div className="entryBlock">
                      <h5>日期核验结果</h5>
                      {calendarAiState.result.data.deadlineFindings.length === 0 ? (
                        <p className="adviceText">AI 这次没有返回可用日期。</p>
                      ) : (
                        <div className="compareTableWrap">
                          <table className="compareTable">
                            <thead>
                              <tr>
                                <th>学校</th>
                                <th>通道</th>
                                <th>Deadline</th>
                                <th>Decision</th>
                                <th>可信度</th>
                                <th>来源</th>
                              </tr>
                            </thead>
                            <tbody>
                              {calendarAiState.result.data.deadlineFindings.map((item) => (
                                <tr key={`ai-deadline-${item.applicationId}`}>
                                  <td>{item.schoolName}</td>
                                  <td>{item.channel}</td>
                                  <td>{item.deadlineDate ?? "未找到"}</td>
                                  <td>{item.decisionDate ?? "未找到"}</td>
                                  <td>{confidenceLabel(item.confidence)}</td>
                                  <td>
                                    {item.sourceUrl ? (
                                      <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                                        {item.sourceTitle || "打开来源"}
                                      </a>
                                    ) : (
                                      item.note
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                    <div className="entryBlock">
                      <h5>AI 周计划</h5>
                      <div className="timelineList">
                        {calendarAiState.result.data.weeklyPlan.map((item, index) => (
                          <article key={`ai-week-${index}`} className={`timelineItem ${item.priority}`}>
                            <div>
                              <h4>{item.weekOf} · {item.title}</h4>
                              <p>{item.detail}</p>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                    {calendarAiState.result.sources.length > 0 && (
                      <div className="entryBlock">
                        <h5>研究来源</h5>
                        <div className="entryList">
                          {calendarAiState.result.sources.map((source) => (
                            <div key={source.url} className="entryItem">
                              <span>{source.title}</span>
                              <span className="essayPath">{source.domain}</span>
                              <span className="essayPath">{source.url}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {calendarAiState.result.data.nextActions.length > 0 && (
                      <div className="entryBlock">
                        <h5>下一步动作</h5>
                        <div className="reasonList">
                          {calendarAiState.result.data.nextActions.map((item, index) => (
                            <p key={`calendar-next-${index}`} className="recReason">
                              - {item}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="adviceText">
                    这里会把你选中的学校 deadline 搜出来，并顺带给出真正可执行的申请路线图。
                  </p>
                )}
              </section>

              <section className="sectionCard">
                <div className="calendarHeaderRow">
                  <h3>🗓️ 申请日历</h3>
                  <div className="buttonRow">
                    <button
                      type="button"
                      className={calendarViewMode === "month" ? "ghostBtn active" : "ghostBtn"}
                      onClick={() => setCalendarViewMode("month")}
                    >
                      月视图
                    </button>
                    <button
                      type="button"
                      className={calendarViewMode === "list" ? "ghostBtn active" : "ghostBtn"}
                      onClick={() => setCalendarViewMode("list")}
                    >
                      列表视图
                    </button>
                  </div>
                </div>

                <div className="calendarToolbarRow">
                  <div className="buttonRow">
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => setCalendarCursor((prev) => prev.subtract(1, "month"))}
                    >
                      上个月
                    </button>
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => {
                        setCalendarCursor(dayjs().startOf("month"));
                        setCalendarSelectedDate(dayjs().format("YYYY-MM-DD"));
                      }}
                    >
                      回到本月
                    </button>
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => setCalendarCursor((prev) => prev.add(1, "month"))}
                    >
                      下个月
                    </button>
                  </div>
                  <strong className="calendarMonthLabel">{calendarCursor.format("YYYY 年 MM 月")}</strong>
                  {calendarViewMode === "list" && (
                    <label className="calendarSortLabel">
                      排序
                      <select
                        value={calendarListSort}
                        onChange={(event) =>
                          setCalendarListSort(event.target.value as CalendarListSort)
                        }
                      >
                        <option value="date">按时间</option>
                        <option value="school">按学校</option>
                        <option value="urgency">按紧急程度</option>
                      </select>
                    </label>
                  )}
                </div>

                {calendarViewMode === "month" ? (
                  <>
                    <div className="calendarWeekRow">
                      {WEEKDAY_LABELS.map((label) => (
                        <span key={`week-${label}`}>周{label}</span>
                      ))}
                    </div>
                    <div className="calendarGrid">
                      {calendarCells.map((cell) => {
                        const cellEvents = eventsByDate.get(cell.date) ?? [];
                        const isToday = cell.date === dayjs().format("YYYY-MM-DD");
                        const isSelected = cell.date === calendarSelectedDate;
                        return (
                          <div
                            key={cell.date}
                            className={[
                              "calendarCell",
                              cell.inMonth ? "inMonth" : "outMonth",
                              isToday ? "today" : "",
                              isSelected ? "selected" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={() => setCalendarSelectedDate(cell.date)}
                          >
                            <div className="calendarCellDate">{dayjs(cell.date).date()}</div>
                            <div className="calendarEventTagWrap">
                              {cellEvents.slice(0, 3).map((event) => {
                                const completed =
                                  event.type === "deadline" &&
                                  isSubmittedStatus(
                                    applicationBySchoolId.get(event.schoolId)?.status ?? "planning",
                                  );
                                return (
                                  <span
                                    key={event.id}
                                    className={`calendarEventTag ${event.type} ${
                                      completed ? "completed" : urgencyColorClass(event.urgency)
                                    }`}
                                  >
                                    {event.schoolName} ·{" "}
                                    {completed ? "已完成" : calendarEventTypeLabel(event.type)}
                                  </span>
                                );
                              })}
                              {cellEvents.length > 3 && (
                                <span className="calendarMore">+{cellEvents.length - 3}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="calendarDayDetail">
                      <h4>{dayjs(calendarSelectedDate).format("YYYY-MM-DD")} 当日任务</h4>
                      {selectedDayEvents.length === 0 ? (
                        <p className="adviceText">当天暂无申请事件。</p>
                      ) : (
                        <div className="calendarList">
                          {selectedDayEvents.map((event) => {
                            const university = allById.get(event.schoolId);
                            const completed =
                              event.type === "deadline" &&
                              isSubmittedStatus(
                                applicationBySchoolId.get(event.schoolId)?.status ?? "planning",
                              );
                            return (
                              <article
                                key={`selected-${event.id}`}
                                className={`calendarListItem ${
                                  completed ? "completed" : urgencyColorClass(event.urgency)
                                }`}
                              >
                                <div>
                                  <h4>
                                    {event.schoolName} ·{" "}
                                    {channelDisplay(event.channel)}{" "}
                                    {completed ? "已完成" : calendarEventTypeLabel(event.type)}
                                  </h4>
                                  <p>
                                    {event.date} · {daysLeftText(event.daysLeft)} ·{" "}
                                    {completed ? "已完成" : urgencyLabel(event.urgency)}
                                  </p>
                                </div>
                                {university && (
                                  <button
                                    type="button"
                                    className="ghostBtn"
                                    onClick={() => {
                                      focusUniversity(university, true);
                                      setActiveTab("map");
                                    }}
                                  >
                                    地图定位
                                  </button>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="calendarList">
                    {calendarListEvents.length === 0 ? (
                      <p className="adviceText">申请清单为空，暂无可展示事件。</p>
                    ) : (
                      calendarListEvents.map((event) => {
                        const university = allById.get(event.schoolId);
                        const completed =
                          event.type === "deadline" &&
                          isSubmittedStatus(
                            applicationBySchoolId.get(event.schoolId)?.status ?? "planning",
                          );
                        return (
                          <article
                            key={`list-${event.id}`}
                            className={`calendarListItem ${
                              completed ? "completed" : urgencyColorClass(event.urgency)
                            }`}
                          >
                            <div>
                              <h4>
                                {event.date} | {event.schoolName} |{" "}
                                {channelDisplay(event.channel)}{" "}
                                {completed ? "已完成" : calendarEventTypeLabel(event.type)}
                              </h4>
                              <p>
                                {completed
                                  ? "状态：已完成"
                                  : `${daysLeftText(event.daysLeft)} · ${urgencyLabel(event.urgency)}`}
                              </p>
                            </div>
                            {university && (
                              <button
                                type="button"
                                className="ghostBtn"
                                onClick={() => {
                                  focusUniversity(university, true);
                                  setActiveTab("map");
                                }}
                              >
                                地图定位
                              </button>
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>🧵 单线时间轴（阶段三）</h3>
                <p className="adviceText">
                  用一条连续时间线串联关键任务，便于你快速看全局推进节奏。
                </p>
                {timelineTasks.length === 0 ? (
                  <p className="adviceText">当前暂无可展示任务，请先完善申请日期信息。</p>
                ) : (
                  <div className="timelineRail">
                    {timelineTasks.map((task) => {
                      const completion = timelineTaskCompletion(task);
                      return (
                        <article
                          key={`rail-${task.id}`}
                          className={`timelineRailNode ${task.priority} ${
                            completion.completed ? "completed" : ""
                          }`}
                        >
                          <div className="timelineRailDot" />
                          <div className="timelineRailBody">
                            <h4>
                              {task.date} · {task.title}
                            </h4>
                            <p>
                              {completion.completed ? `${completion.label} · ${task.detail}` : task.detail}
                            </p>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>⏱️ 智能时间线</h3>
                {timelineTasks.length === 0 ? (
                  <p className="adviceText">当前无法生成时间线，请先加入至少 1 所申请学校并设置日期。</p>
                ) : (
                  <div className="timelineList">
                    {timelineTasks.map((task) => {
                      const university = task.schoolId ? allById.get(task.schoolId) : null;
                      const completion = timelineTaskCompletion(task);
                      const completed = completion.completed;
                      return (
                        <article
                          key={task.id}
                          className={`timelineItem ${task.priority} ${completed ? "completed" : ""}`}
                        >
                          <div>
                            <h4>{task.date} · {task.title}</h4>
                            <p>
                              {completed
                                ? `${completion.label} · ${task.detail}`
                                : task.detail}
                            </p>
                          </div>
                          {university && (
                            <button
                              type="button"
                              className="ghostBtn"
                              onClick={() => {
                                focusUniversity(university, true);
                                setActiveTab("map");
                              }}
                            >
                              定位学校
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>➕ 快速加入申请清单</h3>
                <p className="adviceText">基于当前筛选结果，并按你的当前画像推荐顺序排列，直接勾选即可加入/移出申请清单。</p>
                <div className="quickPickGrid">
                  {orderedFiltered.slice(0, 30).map((university) => {
                    const checked = applicationSchoolIdSet.has(university.id);
                    return (
                      <label key={`pick-${university.id}`} className="quickPickItem">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleApplicationSchool(university.id)}
                        />
                        <span>
                          {university.nameZh ?? university.name}
                          <em>
                            {university.countryZh ?? university.country} · {formatRank(university)}
                          </em>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            </>
          ) : activeTab === "archive" ? (
            <>
              <section className="sectionCard">
                <h3>📁 本地申请档案文件夹</h3>
                <p className="adviceText">
                  阶段四需要先创建本地专属目录，软件会自动生成并维护：
                  <strong>01_个人背景 / 02_选校清单 / 03_时间线与日历 / 04_文书材料 / 05_提交记录 / 06_最终总结</strong>
                </p>
                <div className="buttonRow">
                  <button type="button" className="ghostBtn" onClick={ensureArchiveFolder}>
                    选择并创建档案目录
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void syncStage4ToLocal();
                    }}
                    disabled={!archiveRootPath || stage4Syncing}
                  >
                    {stage4Syncing ? "同步中..." : "立即同步到本地文件"}
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void exportArchivePdf();
                    }}
                    disabled={exportingArchive}
                  >
                    {exportingArchive ? "导出中..." : "导出完整档案 PDF"}
                  </button>
                </div>
                <div className="factRows" style={{ marginTop: 8 }}>
                  <p>
                    <span>当前档案目录</span>
                    <strong>{archiveRootPath ?? "未选择"}</strong>
                  </p>
                  <p>
                    <span>运行后端</span>
                    <strong>
                      {stage4BackendMode === "electron"
                        ? "Electron 本地文件"
                        : stage4BackendMode === "browser-dir"
                          ? "浏览器目录写入"
                          : "浏览器本地存储"}
                    </strong>
                  </p>
                  <p>
                    <span>最近同步</span>
                    <strong>{stage4LastSyncedAt ?? "尚未同步"}</strong>
                  </p>
                </div>
                {stage4Message && <p className="adviceText">{stage4Message}</p>}
                {stage4Error && <p className="adviceText" style={{ color: "#ffb4b4" }}>{stage4Error}</p>}
              </section>

              <section className="sectionCard">
                <h3>📊 申请档案总览</h3>
                <div className="scoreSummaryGrid">
                  <div><span>背景填写进度</span><strong>{stage4Progress.backgroundProgress}%</strong></div>
                  <div><span>选校完成进度</span><strong>{stage4Progress.schoolSelectionProgress}%</strong></div>
                  <div><span>文书完成率</span><strong>{stage4Progress.essayCompletionRate}%</strong></div>
                  <div><span>申请提交率</span><strong>{stage4Progress.submissionRate}%</strong></div>
                </div>
                <p className="adviceText">
                  申请总进度：<strong>{stage4Progress.overallProgress}%</strong>
                  {nextImportantEvent
                    ? ` | 下截止：${nextImportantEvent.label}（${daysLeftText(nextImportantEvent.daysLeft)}）`
                    : " | 当前没有即将到来的关键节点"}
                </p>
                <div className="factRows">
                  <p><span>个人标化总卡</span><strong>{`GPA ${profile.gpa ?? "--"}/${profile.gpaScale ?? "--"} | SAT ${profile.sat ?? "--"} | ACT ${profile.act ?? "--"}`}</strong></p>
                  <p><span>背景总结</span><strong>{`活动 ${profile.activities.length} 项 | 奖项 ${profile.awards.length} 项 | 科研/实习 ${profile.researchItems.length} 项`}</strong></p>
                  <p><span>申请学校概览</span><strong>{`冲刺 ${grouped.reach.length} | 匹配 ${grouped.match.length} | 保底 ${grouped.safety.length}`}</strong></p>
                  <p><span>时间线概览</span><strong>{`任务 ${timelineTasks.length} 条 | 日历事件 ${calendarEvents.length} 条`}</strong></p>
                  <p><span>文书进度</span><strong>{`已上传 ${essayRecords.length} 份 | 覆盖 ${essayCoverageBySchoolId.size}/${applicationsSorted.length || 0} 所学校`}</strong></p>
                  <p><span>提交状态</span><strong>{`已提交 ${submissionLogs.length} 所 | 待提交 ${Math.max(0, applicationsSorted.length - submissionLogs.length)} 所`}</strong></p>
                </div>
              </section>

              <section className="sectionCard">
                <h3>📝 文书管理</h3>
                <p className="adviceText">
                  支持导入 `.docx/.txt/.pdf`，导入后会真实存储到 `04_文书材料` 文件夹。可直接在软件内重命名，按固定格式保存后系统会自动识别学校和申请通道。
                </p>
                <p className="adviceText">
                  命名规范：<strong>{ESSAY_NAMING_GUIDE.pattern}</strong>
                  {" | "}示例：{ESSAY_NAMING_GUIDE.examples.join(" / ")}
                </p>
                <div className="buttonRow">
                  <button type="button" className="ghostBtn" onClick={handlePickEssayFiles}>
                    导入文书文件
                  </button>
                </div>
                <div
                  className={essayDropActive ? "entryBlock essayDropZone active" : "entryBlock essayDropZone"}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setEssayDropActive(true);
                  }}
                  onDragLeave={() => setEssayDropActive(false)}
                  onDrop={(event) => {
                    void handleEssayDrop(event);
                  }}
                >
                  <h5>拖拽上传区</h5>
                  <p className="adviceText" style={{ marginBottom: 0 }}>
                    直接拖拽文书文件到这里即可导入（若系统限制拖拽路径，请使用上方按钮）。
                  </p>
                </div>

                {essayRecords.length === 0 ? (
                  <p className="adviceText">当前暂无文书记录。</p>
                ) : (
                  <div className="entryList">
                    {essayRecords
                      .slice()
                      .sort((a, b) => dayjs(b.updatedAt).valueOf() - dayjs(a.updatedAt).valueOf())
                      .map((essay) => (
                        <div key={essay.id} className="entryItem stage4EssayItem">
                          <div className="essayMeta">
                            <span>
                              {essay.schoolName} · {essay.essayType} · v{essay.version}
                            </span>
                            <span className="essayPath">
                              识别方式：{essay.recognitionMode}（置信度 {essay.recognitionConfidence}）
                            </span>
                            <span className="essayPath">{essay.storedFileName}</span>
                            <span className="essayPath">{essay.storedPath}</span>
                          </div>
                          <div className="essayActions">
                            <label>
                              <input
                                type="checkbox"
                                checked={essay.usedForApplication}
                                disabled={!essay.schoolId}
                                onChange={(event) =>
                                  updateEssayRecord(essay.id, (record) => ({
                                    ...record,
                                    usedForApplication: event.target.checked,
                                    updatedAt: dayjs().toISOString(),
                                  }))
                                }
                              />
                              {essay.schoolId ? "用于申请" : "待重命名后可用于申请"}
                            </label>
                            <input
                              type="text"
                              key={`${essay.id}_${essay.storedFileName}`}
                              defaultValue={essay.storedFileName}
                              placeholder={ESSAY_NAMING_GUIDE.pattern}
                              ref={(el) => {
                                essayRenameInputRefs.current[essay.id] = el;
                              }}
                            />
                            <input
                              type="text"
                              value={essay.note}
                              placeholder="备注（可选）"
                              onChange={(event) =>
                                updateEssayRecord(essay.id, (record) => ({
                                  ...record,
                                  note: event.target.value,
                                  updatedAt: dayjs().toISOString(),
                                }))
                              }
                            />
                            <button
                              type="button"
                              className="ghostBtn"
                              onClick={() => {
                                const inputValue =
                                  essayRenameInputRefs.current[essay.id]?.value ?? essay.storedFileName;
                                void renameEssayFile(essay, inputValue);
                              }}
                            >
                              保存重命名并识别
                            </button>
                            <button
                              type="button"
                              className="ghostBtn"
                              onClick={() => {
                                void deleteEssayRecord(essay);
                              }}
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>✅ 提交状态联动</h3>
                <p className="adviceText">
                  点击“标记已提交”后，会写入提交记录，并把该校状态改为 `submitted`（用于日历/时间线联动和进度统计）。
                </p>
                {applicationUniversities.length === 0 ? (
                  <p className="adviceText">申请清单为空，暂无可标记学校。</p>
                ) : (
                  <div className="applicationList">
                    {applicationUniversities.map(({ application, university }) => {
                      const log = submissionByApplicationId.get(application.id);
                      return (
                        <article key={`submit-${application.id}`} className="applicationCard">
                          <div className="applicationCardHead">
                            <div>
                              <h4>{university.nameZh ?? university.name}</h4>
                              <p>
                                {application.channel} · 当前状态 {application.status}
                                {application.submittedAt ? ` · 已提交于 ${application.submittedAt}` : ""}
                              </p>
                            </div>
                            <div className="buttonRow">
                              <button
                                type="button"
                                className={isSubmittedStatus(application.status) ? "ghostBtn active" : "ghostBtn"}
                                onClick={() => markAsSubmitted(application)}
                              >
                                ✅ 标记为已提交
                              </button>
                            </div>
                          </div>
                          {log && (
                            <div className="applicationGrid">
                              <label>
                                提交时间
                                <input type="text" value={log.submittedAt} readOnly />
                              </label>
                              <label>
                                备注
                                <input
                                  type="text"
                                  value={log.note}
                                  onChange={(event) =>
                                    setStage4State((prev) => ({
                                      ...prev,
                                      submissions: prev.submissions.map((item) =>
                                        item.id === log.id ? { ...item, note: event.target.value } : item,
                                      ),
                                    }))
                                  }
                                />
                              </label>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
                <div className="entryBlock">
                  <h5>自动提交小结</h5>
                  {submissionLogs.length === 0 ? (
                    <p className="adviceText">暂无提交记录。</p>
                  ) : (
                    <div className="entryList">
                      {submissionLogs
                        .slice()
                        .sort((a, b) => dayjs(b.submittedAt).valueOf() - dayjs(a.submittedAt).valueOf())
                        .map((item) => (
                          <div key={item.id} className="entryItem">
                            <span>
                              {item.submittedAt} 已提交 {item.schoolName} {item.channel} 申请
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="sectionCard">
                <h3>🏁 录取状态总览</h3>
                <p className="adviceText">
                  阶段五会把每所申请学校的最终状态统一管理，并联动日历中的 WL/Defer 跟进日期。
                </p>
                <div className="scoreSummaryGrid">
                  <div><span>Offer</span><strong>{resultCounts.offer}</strong></div>
                  <div><span>Defer</span><strong>{resultCounts.defer}</strong></div>
                  <div><span>Waitlist</span><strong>{resultCounts.waitlist}</strong></div>
                  <div><span>Reject</span><strong>{resultCounts.reject}</strong></div>
                </div>
                <p className="adviceText">
                  已更新 <strong>{resultCounts.updated}</strong> / {resultCounts.total} 所，结果覆盖率{" "}
                  <strong>{resultCounts.completionRate}%</strong>
                </p>
                <div className="profileGrid">
                  <label>
                    申请季标题
                    <input
                      type="text"
                      value={stage5State.seasonLabel}
                      onChange={(event) =>
                        setStage5State((prev) => ({
                          ...prev,
                          seasonLabel: event.target.value,
                        }))
                      }
                      placeholder="例如：2026 申请季圆满收官"
                    />
                  </label>
                  <label>
                    展示姓名
                    <input
                      type="text"
                      value={stage5State.studentName}
                      onChange={(event) =>
                        setStage5State((prev) => ({
                          ...prev,
                          studentName: event.target.value,
                        }))
                      }
                      placeholder="例如：Raymond"
                    />
                  </label>
                </div>
                {stage5Message && <p className="adviceText">{stage5Message}</p>}
                {stage5Error && (
                  <p className="adviceText" style={{ color: "#ffb4b4" }}>
                    {stage5Error}
                  </p>
                )}
              </section>

              <section className="sectionCard">
                <h3>📋 学校结果录入</h3>
                {admissionResults.length === 0 ? (
                  <p className="adviceText">申请清单为空，请先在阶段三添加申请学校。</p>
                ) : (
                  <div className="compareTableWrap">
                    <table className="compareTable stage5Table">
                      <thead>
                        <tr>
                          <th>学校</th>
                          <th>通道</th>
                          <th>当前状态</th>
                          <th>截图上传</th>
                          <th>WL/Defer 新放榜日期</th>
                          <th>跟进需求</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {admissionResults.map(({ application, university, result }) => {
                          const followUpEnabled =
                            result.status === "defer" || result.status === "waitlist";
                          return (
                            <tr key={`result-${application.id}`}>
                              <td>
                                {university.nameZh ?? university.name}
                                <br />
                                <small>{formatRank(university)}</small>
                              </td>
                              <td>{channelDisplay(application.channel, application.customChannelName)}</td>
                              <td>
                                <select
                                  value={result.status}
                                  onChange={(event) =>
                                    applyResultStatus(
                                      application,
                                      university,
                                      event.target.value as AdmissionResultStatus,
                                    )
                                  }
                                >
                                  {RESULT_STATUS_OPTIONS.map((option) => (
                                    <option key={`${application.id}_${option.value}`} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <div className="buttonRow">
                                  <label className="ghostBtn">
                                    上传
                                    <input
                                      type="file"
                                      accept=".png,.jpg,.jpeg,.pdf"
                                      style={{ display: "none" }}
                                      onChange={(event) => {
                                        const file = event.target.files?.[0];
                                        if (!file) return;
                                        void importResultScreenshot(application, university, file);
                                        event.target.value = "";
                                      }}
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    className="ghostBtn"
                                    onClick={() => clearResultScreenshot(application, university)}
                                    disabled={!result.screenshotFileName}
                                  >
                                    清除
                                  </button>
                                </div>
                                <small>{result.screenshotFileName ?? "未上传"}</small>
                              </td>
                              <td>
                                <input
                                  type="date"
                                  value={result.followUpDate ?? ""}
                                  disabled={!followUpEnabled}
                                  onChange={(event) =>
                                    updateResultFollowUpDate(
                                      application,
                                      university,
                                      event.target.value || null,
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  value={result.followUpAction}
                                  disabled={!followUpEnabled}
                                  placeholder={
                                    followUpEnabled
                                      ? "例如：提交 LOI / 更新成绩单"
                                      : "状态为 Defer/WL 时可填写"
                                  }
                                  onChange={(event) =>
                                    updateResultFollowUpAction(
                                      application,
                                      university,
                                      event.target.value,
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="ghostBtn"
                                  onClick={() => {
                                    focusUniversity(university, true);
                                    setActiveTab("map");
                                  }}
                                >
                                  地图定位
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>🔁 WL / Defer 二次追踪</h3>
                {admissionResults.filter(
                  (item) =>
                    (item.result.status === "defer" || item.result.status === "waitlist") &&
                    (item.result.followUpDate || item.result.followUpAction.trim()),
                ).length === 0 ? (
                  <p className="adviceText">当前暂无需要跟进的 WL/Defer 学校。</p>
                ) : (
                  <div className="entryList">
                    {admissionResults
                      .filter(
                        (item) =>
                          item.result.status === "defer" || item.result.status === "waitlist",
                      )
                      .map(({ result }) => (
                        <div key={`follow-${result.applicationId}`} className="entryItem stage5FollowItem">
                          <span>
                            {result.schoolName} · {RESULT_STATUS_LABEL[result.status]} · 新放榜日期{" "}
                            {result.followUpDate ?? "未设置"} · 跟进任务{" "}
                            {result.followUpAction.trim() || "未填写"}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </section>

              <section className="sectionCard">
                <h3>🧾 最终申请季总结</h3>
                <p className="adviceText">
                  总结内容基于阶段一到阶段五的全部本地数据实时生成，包含申请时间线、完整活动/BG 列表与录取结论，可导出为 PDF/HTML。
                </p>
                <label className="prioritySlider">
                  个人感悟（会进入总结和分享卡片）
                  <input
                    type="text"
                    value={stage5State.reflection}
                    onChange={(event) =>
                      setStage5State((prev) => ({
                        ...prev,
                        reflection: event.target.value,
                      }))
                    }
                    placeholder="例如：坚持与热爱终有回响，未来继续冲刺。"
                  />
                </label>
                <div className="buttonRow" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void exportSeasonSummaryPdf();
                    }}
                    disabled={exportingSeasonSummary}
                  >
                    {exportingSeasonSummary ? "导出中..." : "导出申请季总结 PDF"}
                  </button>
                </div>
                <div className="entryBlock">
                  {finalSummaryBundle.sections.map((section) => (
                    <div key={section.title} className="stage5SummaryBlock">
                      <h5>{section.title}</h5>
                      <div className="entryList">
                        {section.lines.map((line, index) => (
                          <div key={`${section.title}_${index}`} className="entryItem">
                            <span>{line}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="sectionCard">
                <h3>📸 小红书风录取结果卡片</h3>
                <div className="buttonRow">
                  {SHARE_TEMPLATE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={
                        stage5State.shareTemplate === option.value ? "ghostBtn active" : "ghostBtn"
                      }
                      onClick={() =>
                        setStage5State((prev) => ({
                          ...prev,
                          shareTemplate: option.value,
                        }))
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <div className="stage5SharePreviewWrap">
                  <img src={shareCardPreviewUrl} alt="录取卡片预览" className="stage5SharePreview" />
                </div>
                <div className="buttonRow">
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void exportShareCardImage("png");
                    }}
                    disabled={exportingShareImage !== null}
                  >
                    {exportingShareImage === "png" ? "导出 PNG..." : "导出 PNG"}
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => {
                      void exportShareCardImage("jpg");
                    }}
                    disabled={exportingShareImage !== null}
                  >
                    {exportingShareImage === "jpg" ? "导出 JPG..." : "导出 JPG"}
                  </button>
                </div>
                <p className="adviceText">
                  当前卡片数据：总申请 {shareCardData.total} 所，Offer {shareCardData.offer} 所，Defer{" "}
                  {shareCardData.defer} 所，Waitlist {shareCardData.waitlist} 所，Reject{" "}
                  {shareCardData.reject} 所。
                </p>
              </section>
            </>
          )}
        </aside>
      </section>

      {aiSettingsOpen && (
        <section className="aiSettingsOverlay" role="dialog" aria-modal="true">
          <div className="aiSettingsModal">
            <div className="calendarHeaderRow">
              <div>
                <h3>AI 设置</h3>
                <p className="adviceText" style={{ marginBottom: 0 }}>
                  保持当前界面风格不变，只在现有流程里打开 AI 能力。
                </p>
              </div>
              <button
                type="button"
                className="ghostBtn"
                onClick={() => setAiSettingsOpen(false)}
              >
                关闭
              </button>
            </div>

            <div className="profileGrid">
              <label>
                AI 总开关
                <select
                  value={aiSettings.enabled ? "on" : "off"}
                  onChange={(event) =>
                    setAiSettings((prev) => ({
                      ...prev,
                      enabled: event.target.value === "on",
                    }))
                  }
                >
                  <option value="off">关闭</option>
                  <option value="on">开启</option>
                </select>
              </label>
              <label>
                API Base URL
                <input
                  type="text"
                  value={aiSettings.baseUrl}
                  onChange={(event) =>
                    setAiSettings((prev) => ({ ...prev, baseUrl: event.target.value }))
                  }
                  placeholder="https://api.openai.com/v1"
                />
              </label>
              <label>
                API Key
                <input
                  type="password"
                  value={aiSettings.apiKey}
                  onChange={(event) =>
                    setAiSettings((prev) => ({ ...prev, apiKey: event.target.value }))
                  }
                  placeholder="sk-..."
                />
              </label>
              <label>
                本地辅助型模型
                <input
                  type="text"
                  value={aiSettings.analysisModel}
                  onChange={(event) =>
                    setAiSettings((prev) => ({ ...prev, analysisModel: event.target.value }))
                  }
                  placeholder="gpt-4.1-mini"
                />
              </label>
              <label>
                联网研究型模型
                <input
                  type="text"
                  value={aiSettings.researchModel}
                  onChange={(event) =>
                    setAiSettings((prev) => ({ ...prev, researchModel: event.target.value }))
                  }
                  placeholder="gpt-4.1-mini"
                />
              </label>
              <label>
                请求超时（毫秒）
                <input
                  type="number"
                  value={aiSettings.requestTimeoutMs}
                  onChange={(event) =>
                    setAiSettings((prev) => ({
                      ...prev,
                      requestTimeoutMs: Math.max(10000, Number(event.target.value) || 45000),
                    }))
                  }
                />
              </label>
            </div>

            <div className="profileGrid">
              <label>
                本地辅助型
                <select
                  value={aiSettings.localAssistantEnabled ? "on" : "off"}
                  onChange={(event) =>
                    setAiSettings((prev) => ({
                      ...prev,
                      localAssistantEnabled: event.target.value === "on",
                    }))
                  }
                >
                  <option value="on">开启</option>
                  <option value="off">关闭</option>
                </select>
              </label>
              <label>
                联网研究型
                <select
                  value={aiSettings.networkResearchEnabled ? "on" : "off"}
                  onChange={(event) =>
                    setAiSettings((prev) => ({
                      ...prev,
                      networkResearchEnabled: event.target.value === "on",
                    }))
                  }
                >
                  <option value="on">开启</option>
                  <option value="off">关闭</option>
                </select>
              </label>
              <label>
                允许外网搜索
                <select
                  value={aiSettings.externalWebAccess ? "on" : "off"}
                  onChange={(event) =>
                    setAiSettings((prev) => ({
                      ...prev,
                      externalWebAccess: event.target.value === "on",
                    }))
                  }
                >
                  <option value="on">开启</option>
                  <option value="off">关闭</option>
                </select>
              </label>
            </div>

            <div className="entryBlock">
              <h5>模式说明</h5>
              <div className="reasonList">
                <p className="recReason">- 本地辅助型：只使用你当前软件里的本地数据做分析、推荐、写作和解释。</p>
                <p className="recReason">- 联网研究型：用于 deadline / 政策 / 项目变化类查询，界面会尽量展示来源和生成时间。</p>
                <p className="recReason">- 这版先优先接入阶段二和阶段三，后续文书、offer 对比和数据清洗可以直接沿用这套设置。</p>
              </div>
            </div>

            {aiSettingsMessage && <p className="adviceText">{aiSettingsMessage}</p>}
            {aiSettingsError && <p className="adviceText aiErrorText">{aiSettingsError}</p>}

            <div className="buttonRow">
              <button
                type="button"
                className="ghostBtn"
                onClick={() => {
                  void saveAiSettingsToBackend();
                }}
                disabled={aiSettingsSaving}
              >
                {aiSettingsSaving ? "保存中..." : "保存 AI 设置"}
              </button>
              <button
                type="button"
                className="ghostBtn"
                onClick={() => setAiSettings(DEFAULT_AI_SETTINGS)}
              >
                恢复默认
              </button>
            </div>
          </div>
        </section>
      )}

      <footer className="statusBar">
        <div>
          当前对比学校：<strong>{compareIds.length}</strong> / {MAX_COMPARE}
          {" | "}
          申请总进度：<strong>{stage4Progress.overallProgress}%</strong>
        </div>
        {inlineReminder && <div className="statusEvent reminderInline">{inlineReminder}</div>}
        {nextImportantEvent ? (
          <div className={`statusEvent ${urgencyColorClass(nextImportantEvent.urgency)}`}>
            {nextImportantEvent.label} · {nextImportantEvent.date} ·{" "}
            {daysLeftText(nextImportantEvent.daysLeft)}
          </div>
        ) : (
          <div>暂无近期申请事件</div>
        )}
      </footer>
    </main>
  );
}

export default App;
