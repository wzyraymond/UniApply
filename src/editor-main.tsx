import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./editor.css";
import type { MetricSet, UniversityRecord } from "./types/university";

type AlgorithmTexts = {
  metricScores: string;
  overallScore: string;
  matching: string;
};

type EditorStatePayload = {
  metadata: {
    generatedAt?: string;
    count?: number;
    notes?: string[];
  };
  universities: UniversityRecord[];
  algorithmTexts: AlgorithmTexts;
  buildInfo: {
    distAsset: string | null;
    distBuiltAt: string | null;
  };
};

type PreviewPayload = {
  metrics: MetricSet;
  overall: number;
};

type EditorTab = "school" | "dataset" | "algorithms" | "logs";

type EditorBridge = {
  loadState: () => Promise<EditorStatePayload>;
  previewSchool: (payload: {
    school: UniversityRecord;
    metricScoresText?: string;
    overallScoreText?: string;
  }) => Promise<PreviewPayload>;
  saveSchool: (payload: {
    school: UniversityRecord;
  }) => Promise<{
    savedSchoolId: string;
    syncedTargets: string[];
    buildLog: string;
    state: EditorStatePayload;
  }>;
  saveMetadata: (payload: {
    metadataText: string;
  }) => Promise<{
    syncedTargets: string[];
    buildLog: string;
    state: EditorStatePayload;
  }>;
  saveAlgorithms: (payload: {
    metricScoresText: string;
    overallScoreText: string;
    matchingText: string;
  }) => Promise<{
    syncedTargets: string[];
    buildLog: string;
    state: EditorStatePayload;
  }>;
  recomputeAll: () => Promise<{
    syncedTargets: string[];
    buildLog: string;
    state: EditorStatePayload;
  }>;
};

const PREVIEW_LABELS: Array<[keyof MetricSet, string]> = [
  ["academic", "学术"],
  ["safety", "安全"],
  ["value", "性价比"],
  ["employment", "就业"],
  ["internship", "实习"],
  ["weather", "天气"],
];

function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function parseList(text: string): string[] {
  return text
    .split(/\r?\n|,/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function readNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function displaySchoolName(school: UniversityRecord): string {
  return school.nameZh ? `${school.nameZh} (${school.name})` : school.name;
}

function resolveEditorBridge(): EditorBridge | null {
  if (window.editorTool) return window.editorTool;
  const runtimeWindow = window as Window & {
    require?: (moduleName: string) => {
      ipcRenderer?: {
        invoke: (channel: string, payload?: unknown) => Promise<unknown>;
      };
    };
  };
  const electron = runtimeWindow.require?.("electron");
  const ipcRenderer = electron?.ipcRenderer;
  if (!ipcRenderer) return null;
  return {
    loadState: () => ipcRenderer.invoke("editor:load-state") as Promise<EditorStatePayload>,
    previewSchool: (payload) =>
      ipcRenderer.invoke("editor:preview-school", payload) as Promise<PreviewPayload>,
    saveSchool: (payload) =>
      ipcRenderer.invoke("editor:save-school", payload) as Promise<{
        savedSchoolId: string;
        syncedTargets: string[];
        buildLog: string;
        state: EditorStatePayload;
      }>,
    saveMetadata: (payload) =>
      ipcRenderer.invoke("editor:save-metadata", payload) as Promise<{
        syncedTargets: string[];
        buildLog: string;
        state: EditorStatePayload;
      }>,
    saveAlgorithms: (payload) =>
      ipcRenderer.invoke("editor:save-algorithms", payload) as Promise<{
        syncedTargets: string[];
        buildLog: string;
        state: EditorStatePayload;
      }>,
    recomputeAll: () =>
      ipcRenderer.invoke("editor:recompute-all") as Promise<{
        syncedTargets: string[];
        buildLog: string;
        state: EditorStatePayload;
      }>,
  };
}

function EditorApp() {
  const [state, setState] = useState<EditorStatePayload | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [schoolDraft, setSchoolDraft] = useState<UniversityRecord | null>(null);
  const [schoolJsonText, setSchoolJsonText] = useState("");
  const [jsonDirty, setJsonDirty] = useState(false);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [algorithmDrafts, setAlgorithmDrafts] = useState<AlgorithmTexts>({
    metricScores: "",
    overallScore: "",
    matching: "",
  });
  const [metadataText, setMetadataText] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [buildLog, setBuildLog] = useState("");
  const [activeTab, setActiveTab] = useState<EditorTab>("school");
  const previewTimerRef = useRef<number | null>(null);
  const editorBridge = useMemo(() => resolveEditorBridge(), []);

  const filteredSchools = useMemo(() => {
    if (!state) return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.universities;
    return state.universities.filter((school) =>
      [school.id, school.name, school.nameZh, school.city, school.cityZh, school.countryCode]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [state, search]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        if (!editorBridge) {
          throw new Error("当前环境未挂载编辑工具接口，请通过独立工具窗口启动。");
        }
        const payload = await editorBridge.loadState();
        if (!active) return;
        setState(payload);
        setAlgorithmDrafts(payload.algorithmTexts);
        setMetadataText(prettyJson(payload.metadata ?? {}));
        setSelectedId(payload.universities[0]?.id ?? "");
      } catch (loadError) {
        if (!active) return;
        setError(loadError instanceof Error ? loadError.message : "加载失败。");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [editorBridge]);

  useEffect(() => {
    if (!state) return;
    const found = state.universities.find((school) => school.id === selectedId) ?? null;
    const cloned = found ? (JSON.parse(JSON.stringify(found)) as UniversityRecord) : null;
    setSchoolDraft(cloned);
    setSchoolJsonText(cloned ? prettyJson(cloned) : "");
    setJsonDirty(false);
  }, [selectedId, state]);

  useEffect(() => {
    if (!schoolDraft || !editorBridge) {
      setPreview(null);
      return;
    }
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
    }
    previewTimerRef.current = window.setTimeout(() => {
      void editorBridge
        .previewSchool({
          school: schoolDraft,
          metricScoresText: algorithmDrafts.metricScores,
          overallScoreText: algorithmDrafts.overallScore,
        })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 260);
    return () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
      }
    };
  }, [schoolDraft, algorithmDrafts.metricScores, algorithmDrafts.overallScore, editorBridge]);

  const updateDraft = (updater: (school: UniversityRecord) => UniversityRecord) => {
    setSchoolDraft((current) => {
      if (!current) return current;
      const next = updater(current);
      if (!jsonDirty) {
        setSchoolJsonText(prettyJson(next));
      }
      return next;
    });
  };

  const updateField = (field: keyof UniversityRecord, value: unknown) => {
    updateDraft((current) => ({ ...current, [field]: value }));
  };

  const updateNestedField = <K extends keyof UniversityRecord>(
    field: K,
    nestedKey: string,
    value: unknown,
  ) => {
    updateDraft((current) => ({
      ...current,
      [field]: {
        ...(current[field] as Record<string, unknown>),
        [nestedKey]: value,
      },
    }));
  };

  const applyJsonToDraft = () => {
    try {
      const parsed = JSON.parse(schoolJsonText) as UniversityRecord;
      setSchoolDraft(parsed);
      setJsonDirty(false);
      setError("");
    } catch (jsonError) {
      setError(
        jsonError instanceof Error ? `学校 JSON 无效：${jsonError.message}` : "学校 JSON 无效。",
      );
    }
  };

  const resetJsonFromDraft = () => {
    if (!schoolDraft) return;
    setSchoolJsonText(prettyJson(schoolDraft));
    setJsonDirty(false);
  };

  const handleSaveSchool = async () => {
    if (!schoolDraft || !editorBridge) return;
    setWorking(true);
    setError("");
    setStatus("正在保存学校数据并重算评分...");
    try {
      const result = await editorBridge.saveSchool({ school: schoolDraft });
      setState(result.state);
      setAlgorithmDrafts(result.state.algorithmTexts);
      setSelectedId(result.savedSchoolId);
      setBuildLog(result.buildLog ?? "");
      setStatus(`已保存 ${schoolDraft.name}，并自动重算评分与同步主 app 资源。`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存学校失败。");
      setStatus("");
    } finally {
      setWorking(false);
    }
  };

  const handleSaveAlgorithms = async () => {
    if (!editorBridge) return;
    setWorking(true);
    setError("");
    setStatus("正在保存算法配置并全量重算...");
    try {
      const result = await editorBridge.saveAlgorithms({
        metricScoresText: algorithmDrafts.metricScores,
        overallScoreText: algorithmDrafts.overallScore,
        matchingText: algorithmDrafts.matching,
      });
      setState(result.state);
      setAlgorithmDrafts(result.state.algorithmTexts);
      setBuildLog(result.buildLog ?? "");
      setStatus("算法配置已保存，评分已全量重算并同步主 app。");
      setActiveTab("algorithms");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存算法失败。");
      setStatus("");
    } finally {
      setWorking(false);
    }
  };

  const handleSaveMetadata = async () => {
    if (!editorBridge) return;
    setWorking(true);
    setError("");
    setStatus("正在保存数据集 metadata 并同步主 app...");
    try {
      const result = await editorBridge.saveMetadata({ metadataText });
      setState(result.state);
      setAlgorithmDrafts(result.state.algorithmTexts);
      setMetadataText(prettyJson(result.state.metadata ?? {}));
      setBuildLog(result.buildLog ?? "");
      setStatus("数据集 metadata 已保存并同步。");
      setActiveTab("dataset");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "保存 metadata 失败。");
      setStatus("");
    } finally {
      setWorking(false);
    }
  };

  const handleRecomputeAll = async () => {
    if (!editorBridge) return;
    setWorking(true);
    setError("");
    setStatus("正在全量重算六维评分并同步主 app...");
    try {
      const result = await editorBridge.recomputeAll();
      setState(result.state);
      setAlgorithmDrafts(result.state.algorithmTexts);
      setBuildLog(result.buildLog ?? "");
      setStatus("全量重算完成。");
    } catch (recomputeError) {
      setError(recomputeError instanceof Error ? recomputeError.message : "全量重算失败。");
      setStatus("");
    } finally {
      setWorking(false);
    }
  };

  if (loading) {
    return (
      <div className="editorShell">
        <div className="editorEmpty">正在加载编辑工具...</div>
      </div>
    );
  }

  if (!state || !schoolDraft) {
    return (
      <div className="editorShell">
        <div className="editorEmpty">{error || "未能加载编辑工具数据。"}</div>
      </div>
    );
  }

  return (
    <main className="editorShell">
      <header className="editorTopbar">
        <div>
          <h1>学校数据与算法编辑工具</h1>
          <p>
            当前学校数 {state.metadata.count ?? state.universities.length} · 数据时间{" "}
            {state.metadata.generatedAt ?? "未知"} · 当前构建 {state.buildInfo.distAsset ?? "未构建"}
          </p>
        </div>
        <div className="editorButtonRow">
          <button type="button" className="ghostBtn" onClick={handleRecomputeAll} disabled={working}>
            全量重算并同步
          </button>
          <button type="button" className="ghostBtn" onClick={handleSaveAlgorithms} disabled={working}>
            保存算法配置
          </button>
          <button type="button" className="ghostBtn active" onClick={handleSaveSchool} disabled={working}>
            保存当前学校
          </button>
        </div>
      </header>

      {(status || error) && (
        <section className="editorNoticeWrap">
          {status && <p className="editorNotice success">{status}</p>}
          {error && <p className="editorNotice error">{error}</p>}
        </section>
      )}

      <section className="editorLayout">
        <aside className="editorSidebar">
          <label className="editorSearch">
            搜索学校
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="输入学校名 / 中文名 / 城市 / ID"
            />
          </label>
          <div className="editorSchoolList">
            {filteredSchools.map((school) => (
              <button
                key={school.id}
                type="button"
                className={school.id === selectedId ? "editorSchoolItem active" : "editorSchoolItem"}
                onClick={() => setSelectedId(school.id)}
              >
                <strong>{displaySchoolName(school)}</strong>
                <span>
                  {school.countryCode} · {school.cityZh ?? school.city}
                </span>
                <small>{school.id}</small>
              </button>
            ))}
          </div>
        </aside>

        <section className="editorMain">
          <div className="editorTabs">
            <button
              type="button"
              className={activeTab === "school" ? "ghostBtn active" : "ghostBtn"}
              onClick={() => setActiveTab("school")}
            >
              学校数据
            </button>
            <button
              type="button"
              className={activeTab === "dataset" ? "ghostBtn active" : "ghostBtn"}
              onClick={() => setActiveTab("dataset")}
            >
              数据集 metadata
            </button>
            <button
              type="button"
              className={activeTab === "algorithms" ? "ghostBtn active" : "ghostBtn"}
              onClick={() => setActiveTab("algorithms")}
            >
              算法配置
            </button>
            <button
              type="button"
              className={activeTab === "logs" ? "ghostBtn active" : "ghostBtn"}
              onClick={() => setActiveTab("logs")}
            >
              构建日志
            </button>
          </div>

          <div className="editorTabBody">
            {activeTab === "school" && (
              <div className="editorGrid">
                <section className="editorCard">
                  <h2>学校基础数据</h2>
                  <div className="editorFormGrid">
                    <label>
                      ID
                      <input value={schoolDraft.id} readOnly />
                    </label>
                    <label>
                      英文名
                      <input value={schoolDraft.name} onChange={(event) => updateField("name", event.target.value)} />
                    </label>
                    <label>
                      中文名
                      <input value={schoolDraft.nameZh ?? ""} onChange={(event) => updateField("nameZh", event.target.value)} />
                    </label>
                    <label>
                      简称
                      <input value={schoolDraft.shortName} onChange={(event) => updateField("shortName", event.target.value)} />
                    </label>
                    <label>
                      国家代码
                      <input value={schoolDraft.countryCode} onChange={(event) => updateField("countryCode", event.target.value.toUpperCase())} />
                    </label>
                    <label>
                      国家
                      <input value={schoolDraft.country} onChange={(event) => updateField("country", event.target.value)} />
                    </label>
                    <label>
                      国家中文
                      <input value={schoolDraft.countryZh ?? ""} onChange={(event) => updateField("countryZh", event.target.value)} />
                    </label>
                    <label>
                      城市
                      <input value={schoolDraft.city} onChange={(event) => updateField("city", event.target.value)} />
                    </label>
                    <label>
                      城市中文
                      <input value={schoolDraft.cityZh ?? ""} onChange={(event) => updateField("cityZh", event.target.value)} />
                    </label>
                    <label>
                      纬度
                      <input value={schoolDraft.coordinates.lat} onChange={(event) => updateNestedField("coordinates", "lat", readNumber(event.target.value))} />
                    </label>
                    <label>
                      经度
                      <input value={schoolDraft.coordinates.lon} onChange={(event) => updateNestedField("coordinates", "lon", readNumber(event.target.value))} />
                    </label>
                    <label>
                      排名来源
                      <input value={schoolDraft.ranking.source} onChange={(event) => updateNestedField("ranking", "source", event.target.value)} />
                    </label>
                    <label>
                      排名年份
                      <input value={schoolDraft.ranking.year} onChange={(event) => updateNestedField("ranking", "year", event.target.value)} />
                    </label>
                    <label>
                      排名值
                      <input value={schoolDraft.ranking.value ?? ""} onChange={(event) => updateNestedField("ranking", "value", event.target.value.trim() ? readNumber(event.target.value) : null)} />
                    </label>
                    <label>
                      城市人口
                      <input value={schoolDraft.cityPopulation} onChange={(event) => updateField("cityPopulation", readNumber(event.target.value))} />
                    </label>
                    <label>
                      学校人数
                      <input value={schoolDraft.schoolPopulation} onChange={(event) => updateField("schoolPopulation", readNumber(event.target.value))} />
                    </label>
                    <label>
                      师生比
                      <input value={schoolDraft.studentFacultyRatio} onChange={(event) => updateField("studentFacultyRatio", readNumber(event.target.value))} />
                    </label>
                    <label>
                      城市人均 GDP
                      <input value={schoolDraft.gdpPerCapitaUsd} onChange={(event) => updateField("gdpPerCapitaUsd", readNumber(event.target.value))} />
                    </label>
                    <label>
                      城市发达度
                      <input value={schoolDraft.cityDevelopment} onChange={(event) => updateField("cityDevelopment", readNumber(event.target.value))} />
                    </label>
                    <label>
                      诺奖人数
                      <input value={schoolDraft.nobelLaureates} onChange={(event) => updateField("nobelLaureates", readNumber(event.target.value))} />
                    </label>
                    <label>
                      录取难度
                      <input value={schoolDraft.admissionDifficulty} onChange={(event) => updateField("admissionDifficulty", readNumber(event.target.value))} />
                    </label>
                    <label>
                      中国学生占比
                      <input value={schoolDraft.chineseStudentShare} onChange={(event) => updateField("chineseStudentShare", readNumber(event.target.value))} />
                    </label>
                    <label>
                      友好度
                      <input value={schoolDraft.chineseFriendly} onChange={(event) => updateField("chineseFriendly", readNumber(event.target.value))} />
                    </label>
                    <label>
                      学费下限
                      <input value={schoolDraft.tuitionUsd?.[0] ?? 0} onChange={(event) => updateField("tuitionUsd", [readNumber(event.target.value), schoolDraft.tuitionUsd?.[1] ?? 0])} />
                    </label>
                    <label>
                      学费上限
                      <input value={schoolDraft.tuitionUsd?.[1] ?? 0} onChange={(event) => updateField("tuitionUsd", [schoolDraft.tuitionUsd?.[0] ?? 0, readNumber(event.target.value)])} />
                    </label>
                    <label>
                      天气类型
                      <input value={schoolDraft.weather.type} onChange={(event) => updateNestedField("weather", "type", event.target.value)} />
                    </label>
                    <label>
                      高温
                      <input value={schoolDraft.weather.highC} onChange={(event) => updateNestedField("weather", "highC", readNumber(event.target.value))} />
                    </label>
                    <label>
                      低温
                      <input value={schoolDraft.weather.lowC} onChange={(event) => updateNestedField("weather", "lowC", readNumber(event.target.value))} />
                    </label>
                    <label>
                      湿度
                      <input value={schoolDraft.weather.humidity} onChange={(event) => updateNestedField("weather", "humidity", readNumber(event.target.value))} />
                    </label>
                    <label>
                      春
                      <input value={schoolDraft.seasons.spring} onChange={(event) => updateNestedField("seasons", "spring", readNumber(event.target.value))} />
                    </label>
                    <label>
                      夏
                      <input value={schoolDraft.seasons.summer} onChange={(event) => updateNestedField("seasons", "summer", readNumber(event.target.value))} />
                    </label>
                    <label>
                      秋
                      <input value={schoolDraft.seasons.autumn} onChange={(event) => updateNestedField("seasons", "autumn", readNumber(event.target.value))} />
                    </label>
                    <label>
                      冬
                      <input value={schoolDraft.seasons.winter} onChange={(event) => updateNestedField("seasons", "winter", readNumber(event.target.value))} />
                    </label>
                  </div>
                  <div className="editorTextGrid">
                    <label>
                      优势专业
                      <textarea value={(schoolDraft.strongMajors ?? []).join("\n")} onChange={(event) => updateField("strongMajors", parseList(event.target.value))} />
                    </label>
                    <label>
                      优势产业
                      <textarea value={(schoolDraft.cityIndustries ?? []).join("\n")} onChange={(event) => updateField("cityIndustries", parseList(event.target.value))} />
                    </label>
                    <label>
                      强势企业
                      <textarea value={(schoolDraft.localCompanies ?? []).join("\n")} onChange={(event) => updateField("localCompanies", parseList(event.target.value))} />
                    </label>
                    <label>
                      搜索别名
                      <textarea value={(schoolDraft.searchAliases ?? []).join("\n")} onChange={(event) => updateField("searchAliases", parseList(event.target.value))} />
                    </label>
                    <label>
                      简介
                      <textarea value={schoolDraft.intro} onChange={(event) => updateField("intro", event.target.value)} />
                    </label>
                    <label>
                      选校建议
                      <textarea value={schoolDraft.fitAdvice} onChange={(event) => updateField("fitAdvice", event.target.value)} />
                    </label>
                  </div>
                </section>

                <section className="editorCard previewCard">
                  <h2>评分预览</h2>
                  <div className="previewGrid">
                    {preview ? (
                      <>
                        {PREVIEW_LABELS.map(([key, label]) => (
                          <div key={key} className="previewMetric">
                            <span>{label}</span>
                            <strong>{preview.metrics[key]}</strong>
                          </div>
                        ))}
                        <div className="previewMetric overall">
                          <span>综合评分（预览）</span>
                          <strong>{preview.overall}</strong>
                        </div>
                      </>
                    ) : (
                      <p className="editorMuted">修改字段后会自动刷新评分预览。</p>
                    )}
                  </div>
                  <div className="editorJsonActions">
                    <button type="button" className="ghostBtn" onClick={applyJsonToDraft}>
                      应用 JSON 到表单
                    </button>
                    <button type="button" className="ghostBtn" onClick={resetJsonFromDraft}>
                      用表单覆盖 JSON
                    </button>
                  </div>
                  <label className="editorJsonLabel">
                    当前学校高级 JSON
                    <textarea
                      className="editorJson"
                      value={schoolJsonText}
                      onChange={(event) => {
                        setSchoolJsonText(event.target.value);
                        setJsonDirty(true);
                      }}
                    />
                  </label>
                </section>
              </div>
            )}

            {activeTab === "dataset" && (
              <section className="editorCard">
                <h2>数据集 metadata</h2>
                <p className="editorMuted">
                  这里可以直接修改数据集级别的元信息，例如 `generatedAt`、`sources`、`notes`。
                  `count` 会在保存时自动校正为当前学校总数，避免和真实数据不一致。
                </p>
                <div className="editorButtonRow">
                  <button type="button" className="ghostBtn active" onClick={handleSaveMetadata} disabled={working}>
                    保存 metadata
                  </button>
                  <button
                    type="button"
                    className="ghostBtn"
                    onClick={() => setMetadataText(prettyJson(state.metadata ?? {}))}
                    disabled={working}
                  >
                    重置为当前值
                  </button>
                </div>
                <textarea
                  className="logViewer"
                  value={metadataText}
                  onChange={(event) => setMetadataText(event.target.value)}
                />
              </section>
            )}

            {activeTab === "algorithms" && (
              <section className="editorCard">
                <h2>算法配置</h2>
                <p className="editorMuted">
                  这里可以直接编辑六维评分算法、综合评分算法、匹配算法。保存后会自动全量重算六维评分，并重建主 app 的运行资源。
                </p>
                <div className="algorithmGrid">
                  <label>
                    六维评分算法
                    <textarea
                      className="algorithmEditor"
                      value={algorithmDrafts.metricScores}
                      onChange={(event) =>
                        setAlgorithmDrafts((prev) => ({ ...prev, metricScores: event.target.value }))
                      }
                    />
                  </label>
                  <label>
                    综合评分算法
                    <textarea
                      className="algorithmEditor"
                      value={algorithmDrafts.overallScore}
                      onChange={(event) =>
                        setAlgorithmDrafts((prev) => ({ ...prev, overallScore: event.target.value }))
                      }
                    />
                  </label>
                  <label>
                    匹配算法
                    <textarea
                      className="algorithmEditor"
                      value={algorithmDrafts.matching}
                      onChange={(event) =>
                        setAlgorithmDrafts((prev) => ({ ...prev, matching: event.target.value }))
                      }
                    />
                  </label>
                </div>
              </section>
            )}

            {activeTab === "logs" && (
              <section className="editorCard">
                <h2>构建日志</h2>
                <textarea className="logViewer" value={buildLog || "最近还没有新的构建日志。"} readOnly />
              </section>
            )}
          </div>
        </section>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <EditorApp />
  </StrictMode>,
);
