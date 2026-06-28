import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_AI_SETTINGS = {
  enabled: false,
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  analysisModel: "gpt-4.1-mini",
  researchModel: "gpt-4.1-mini",
  localAssistantEnabled: true,
  networkResearchEnabled: true,
  externalWebAccess: true,
  requestTimeoutMs: 45000,
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sanitizeString(value, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function normalizeBaseUrl(baseUrl) {
  const normalized = sanitizeString(baseUrl, DEFAULT_AI_SETTINGS.baseUrl).replace(/\/+$/g, "");
  return normalized || DEFAULT_AI_SETTINGS.baseUrl;
}

function sanitizeAiSettings(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: Boolean(source.enabled),
    baseUrl: normalizeBaseUrl(source.baseUrl),
    apiKey: typeof source.apiKey === "string" ? source.apiKey : "",
    analysisModel:
      sanitizeString(source.analysisModel, DEFAULT_AI_SETTINGS.analysisModel) ||
      DEFAULT_AI_SETTINGS.analysisModel,
    researchModel:
      sanitizeString(source.researchModel, DEFAULT_AI_SETTINGS.researchModel) ||
      DEFAULT_AI_SETTINGS.researchModel,
    localAssistantEnabled:
      source.localAssistantEnabled === undefined
        ? DEFAULT_AI_SETTINGS.localAssistantEnabled
        : Boolean(source.localAssistantEnabled),
    networkResearchEnabled:
      source.networkResearchEnabled === undefined
        ? DEFAULT_AI_SETTINGS.networkResearchEnabled
        : Boolean(source.networkResearchEnabled),
    externalWebAccess:
      source.externalWebAccess === undefined
        ? DEFAULT_AI_SETTINGS.externalWebAccess
        : Boolean(source.externalWebAccess),
    requestTimeoutMs: clamp(
      Number.isFinite(source.requestTimeoutMs)
        ? Number(source.requestTimeoutMs)
        : DEFAULT_AI_SETTINGS.requestTimeoutMs,
      10000,
      180000,
    ),
  };
}

async function ensureSettingsDir(filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

export async function loadAiSettings(settingsFilePath) {
  try {
    const raw = await fs.readFile(settingsFilePath, "utf8");
    return sanitizeAiSettings(JSON.parse(raw));
  } catch (error) {
    const code =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : "";
    if (code === "ENOENT") {
      return { ...DEFAULT_AI_SETTINGS };
    }
    throw error;
  }
}

export async function saveAiSettings(settingsFilePath, nextSettings) {
  const sanitized = sanitizeAiSettings(nextSettings);
  await ensureSettingsDir(settingsFilePath);
  await fs.writeFile(settingsFilePath, `${JSON.stringify(sanitized, null, 2)}\n`, "utf8");
  return sanitized;
}

function extractResponseText(responseJson) {
  if (!responseJson || typeof responseJson !== "object") return "";
  const output = Array.isArray(responseJson.output) ? responseJson.output : [];
  const parts = [];
  output.forEach((item) => {
    if (!item || typeof item !== "object") return;
    const content = Array.isArray(item.content) ? item.content : [];
    content.forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      if (entry.type === "output_text" && typeof entry.text === "string") {
        parts.push(entry.text);
      }
    });
  });
  return parts.join("\n").trim();
}

function hostnameFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function collectAnnotationSources(contentEntry, bucket) {
  const annotations = Array.isArray(contentEntry?.annotations) ? contentEntry.annotations : [];
  annotations.forEach((annotation) => {
    if (!annotation || typeof annotation !== "object") return;
    const url = typeof annotation.url === "string" ? annotation.url : "";
    if (!url) return;
    const key = url.toLowerCase();
    if (bucket.has(key)) return;
    bucket.set(key, {
      title:
        typeof annotation.title === "string" && annotation.title.trim()
          ? annotation.title.trim()
          : hostnameFromUrl(url),
      url,
      domain: hostnameFromUrl(url),
    });
  });
}

function extractSources(responseJson) {
  const bucket = new Map();
  if (!responseJson || typeof responseJson !== "object") return [];
  const output = Array.isArray(responseJson.output) ? responseJson.output : [];

  output.forEach((item) => {
    if (!item || typeof item !== "object") return;

    if (item.type === "web_search_call") {
      const sources = Array.isArray(item.action?.sources) ? item.action.sources : [];
      sources.forEach((source) => {
        const url = typeof source?.url === "string" ? source.url : "";
        if (!url) return;
        const key = url.toLowerCase();
        if (bucket.has(key)) return;
        bucket.set(key, {
          title:
            typeof source?.title === "string" && source.title.trim()
              ? source.title.trim()
              : hostnameFromUrl(url),
          url,
          domain: hostnameFromUrl(url),
        });
      });
    }

    const content = Array.isArray(item.content) ? item.content : [];
    content.forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      if (entry.type === "output_text") {
        collectAnnotationSources(entry, bucket);
      }
    });
  });

  return [...bucket.values()];
}

function buildRequestBody(task, settings) {
  const useWebSearch = Boolean(task.useWebSearch && settings.networkResearchEnabled);
  const body = {
    model: useWebSearch ? settings.researchModel : settings.analysisModel,
    instructions: task.instructions,
    input: task.input,
    store: false,
    text: {
      format: {
        type: "json_schema",
        name: task.schemaName,
        strict: true,
        schema: task.schema,
      },
    },
  };

  if (useWebSearch) {
    const webSearchTool = {
      type: "web_search",
      search_context_size: "medium",
      external_web_access: settings.externalWebAccess,
    };
    if (task.userLocation && typeof task.userLocation === "object") {
      webSearchTool.user_location = {
        type: "approximate",
        city: sanitizeString(task.userLocation.city),
        region: sanitizeString(task.userLocation.region),
        country: sanitizeString(task.userLocation.country),
        timezone: sanitizeString(task.userLocation.timezone),
      };
    }
    body.tools = [webSearchTool];
    body.tool_choice = "auto";
    body.include = ["web_search_call.action.sources"];
  }

  return body;
}

export async function runAiTask(settings, task) {
  const activeSettings = sanitizeAiSettings(settings);
  if (!activeSettings.enabled) {
    throw new Error("AI 未启用，请先在右上角设置中打开 AI。");
  }
  if (!activeSettings.apiKey.trim()) {
    throw new Error("AI API Key 未配置。");
  }
  if (task.useWebSearch && !activeSettings.networkResearchEnabled) {
    throw new Error("当前已关闭联网研究型 AI，请先在设置中开启。");
  }
  if (!task.useWebSearch && !activeSettings.localAssistantEnabled) {
    throw new Error("当前已关闭本地辅助型 AI，请先在设置中开启。");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), activeSettings.requestTimeoutMs);
  try {
    const response = await fetch(`${normalizeBaseUrl(activeSettings.baseUrl)}/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${activeSettings.apiKey}`,
      },
      body: JSON.stringify(buildRequestBody(task, activeSettings)),
      signal: controller.signal,
    });

    const bodyText = await response.text();
    let responseJson = null;
    try {
      responseJson = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      responseJson = null;
    }

    if (!response.ok) {
      const message =
        responseJson && typeof responseJson === "object"
          ? responseJson.error?.message || bodyText
          : bodyText;
      throw new Error(`AI 请求失败（${response.status}）：${String(message).slice(0, 300)}`);
    }

    const rawText = extractResponseText(responseJson);
    if (!rawText) {
      throw new Error("AI 未返回可解析内容。");
    }

    let data = null;
    try {
      data = JSON.parse(rawText);
    } catch (error) {
      throw new Error(
        `AI 返回的 JSON 无法解析：${error instanceof Error ? error.message : "未知错误"}`,
      );
    }

    return {
      kind: task.kind,
      generatedAt: new Date().toISOString(),
      model:
        typeof responseJson?.model === "string"
          ? responseJson.model
          : task.useWebSearch
            ? activeSettings.researchModel
            : activeSettings.analysisModel,
      usedWebSearch: Boolean(task.useWebSearch),
      rawText,
      data,
      sources: extractSources(responseJson),
    };
  } finally {
    clearTimeout(timer);
  }
}

export { DEFAULT_AI_SETTINGS, sanitizeAiSettings };
