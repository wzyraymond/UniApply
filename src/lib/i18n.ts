export type UiLanguage = "zh" | "en";

type ReplacementRule = {
  pattern: RegExp;
  replace: (match: RegExpMatchArray) => string;
};

const exactTextTranslations = new Map<string, string>([
  ["Offline admissions command deck", "Offline admissions command deck"],
  ["University Application Planner", "University Application Planner"],
  ["地图选校", "School Atlas"],
  ["背景评估", "Applicant Profile"],
  ["申请日历", "Application Calendar"],
  ["档案文书", "Docs Vault"],
  ["录取结果", "Decision Wrap"],
  ["当前筛选结果", "Filtered schools"],
  ["Local memory active", "Local memory active"],
  ["AI 设置", "AI Settings"],
  ["学校检索", "School Search"],
  ["中英文、简称、城市和学校别名都可直接检索", "Search by Chinese name, English name, abbreviation, city, or alias"],
  ["评分维度", "Score Dimension"],
  ["国家筛选", "Country"],
  ["全部国家", "All countries"],
  ["气候筛选", "Climate"],
  ["全部气候", "All climates"],
  ["综合评分", "Overall"],
  ["学术", "Academic"],
  ["安全", "Safety"],
  ["性价比", "Value"],
  ["就业", "Career"],
  ["实习", "Internship"],
  ["天气", "Weather"],
  ["寒冷", "Cold"],
  ["温和", "Mild"],
  ["偏暖", "Warm"],
  ["炎热", "Hot"],
  ["全部", "All"],
  ["收藏", "Favorites"],
  ["对比", "Compare"],
  ["申请", "Apply"],
  ["地图定位", "Locate"],
  ["定位学校", "Locate"],
  ["去背景评估选校", "Go to Recommendations"],
  ["导入收藏到申请清单", "Import Favorites"],
  ["清空申请清单", "Clear List"],
  ["申请通道", "Round"],
  ["当前状态", "Status"],
  ["提交时间", "Submitted"],
  ["操作", "Actions"],
  ["学校", "School"],
  ["通道", "Round"],
  ["上传", "Upload"],
  ["清除", "Clear"],
  ["未上传", "Not uploaded"],
  ["关闭", "Close"],
  ["开启", "On"],
  ["关闭", "Off"],
  ["保存中...", "Saving..."],
  ["保存 AI 设置", "Save AI Settings"],
  ["恢复默认", "Restore Defaults"],
  ["AI 总开关", "AI Enabled"],
  ["本地辅助型", "Local Assistant"],
  ["联网研究型", "Web Research"],
  ["允许外网搜索", "Allow Web Search"],
  ["请求超时（毫秒）", "Timeout (ms)"],
  ["申请清单管理", "Application List"],
  ["AI 日期补全与流程规划", "AI Date Check + Planning"],
  ["申请日历", "Application Calendar"],
  ["本地申请档案文件夹", "Local Application Archive"],
  ["最终申请季总结", "Final Season Summary"],
  ["学校结果录入", "Decision Entry"],
  ["录取结果总览", "Decision Overview"],
  ["小红书风录取结果卡片", "Social Share Card"],
  ["保底校", "Safety"],
  ["匹配校", "Match"],
  ["冲刺校", "Reach"],
  ["高风险校", "High Risk"],
  ["保底", "Safety"],
  ["匹配", "Match"],
  ["冲刺", "Reach"],
  ["高风险", "High Risk"],
  ["申请总进度", "Application progress"],
  ["暂无近期申请事件", "No upcoming application events"],
  ["请先在右上角打开 AI 设置。", "Enable AI Settings in the top right first."],
  ["你的背景或推荐池已变化，建议重新生成 AI 诊断。", "Your profile or recommendation pool changed. Regenerate the AI diagnosis."],
  ["你的申请清单或日期已变化，建议重新生成 AI 路线图。", "Your application list or dates changed. Regenerate the AI roadmap."],
  ["当前还没有申请学校，先从地图、推荐结果或收藏中加入。", "No schools in the application list yet. Add schools from the map, recommendations, or favorites."],
]);

const placeholderTranslations = new Map<string, string>([
  [
    "支持中文、英文、学校缩写搜索（例：麻省理工 / MIT / 新加坡国立）",
    "Search Chinese, English, or abbreviations, e.g. MIT / NUS / Berkeley",
  ],
  ["例如：提交 LOI / 更新成绩单", "Example: submit LOI / update transcript"],
  ["状态为 Defer/WL 时可填写", "Available for Defer/WL only"],
  ["sk-...", "sk-..."],
  ["https://api.openai.com/v1", "https://api.openai.com/v1"],
  ["gpt-4.1-mini", "gpt-4.1-mini"],
]);

const titleTranslations = new Map<string, string>([
  ["切换到英文", "Switch to English"],
  ["切换到中文", "Switch to Chinese"],
]);

const textRules: ReplacementRule[] = [
  {
    pattern: /^数据更新时间：(.+) \| 共加载\s+(\d+)\s+所学校$/,
    replace: (m) => `Data updated: ${m[1]} | ${m[2]} schools loaded`,
  },
  {
    pattern: /^(\d+)\s+个国家正在可视化$/,
    replace: (m) => `${m[1]} countries visualized`,
  },
  {
    pattern: /^AI 已关闭$/,
    replace: () => "AI off",
  },
  {
    pattern: /^AI 本地辅助$/,
    replace: () => "AI local assistant",
  },
  {
    pattern: /^AI 联网研究$/,
    replace: () => "AI web research",
  },
  {
    pattern: /^AI 本地辅助 \/ 联网研究$/,
    replace: () => "AI local / web research",
  },
  {
    pattern: /^AI 已启用$/,
    replace: () => "AI enabled",
  },
  {
    pattern: /^(.+) · 当前状态 (.+)$/,
    replace: (m) => `${m[1]} · Status ${m[2]}`,
  },
  {
    pattern: /^(.+) · 匹配度\s+(\d+)$/,
    replace: (m) => `${m[1]} · Fit ${m[2]}`,
  },
  {
    pattern: /^当前对比学校：(.+) \/ (.+)$/,
    replace: (m) => `Compare list: ${m[1]} / ${m[2]}`,
  },
];

const textOriginals = new WeakMap<Text, string>();
const attrOriginals = new WeakMap<Element, Map<string, string>>();

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function translateText(value: string): string | null {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  const exact = exactTextTranslations.get(normalized);
  if (exact) return value.replace(normalized, exact);
  for (const rule of textRules) {
    const match = normalized.match(rule.pattern);
    if (match) return value.replace(normalized, rule.replace(match));
  }
  return null;
}

function rememberAttr(element: Element, attr: string, value: string): void {
  let attrs = attrOriginals.get(element);
  if (!attrs) {
    attrs = new Map();
    attrOriginals.set(element, attrs);
  }
  if (!attrs.has(attr)) attrs.set(attr, value);
}

function translateAttribute(element: Element, attr: "placeholder" | "title", language: UiLanguage): void {
  const current = element.getAttribute(attr);
  if (current === null) return;
  if (language === "zh") {
    const original = attrOriginals.get(element)?.get(attr);
    if (original !== undefined && current !== original) element.setAttribute(attr, original);
    return;
  }

  rememberAttr(element, attr, current);
  const translated =
    attr === "placeholder"
      ? placeholderTranslations.get(current)
      : titleTranslations.get(current);
  if (translated && translated !== current) element.setAttribute(attr, translated);
}

function translateNode(node: Node, language: UiLanguage): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const textNode = node as Text;
    if (language === "zh") {
      const original = textOriginals.get(textNode);
      if (original !== undefined && textNode.nodeValue !== original) {
        textNode.nodeValue = original;
      }
      return;
    }

    const current = textNode.nodeValue ?? "";
    if (!textOriginals.has(textNode)) textOriginals.set(textNode, current);
    const translated = translateText(current);
    if (translated && translated !== current) textNode.nodeValue = translated;
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  if (element.closest("[data-i18n-ignore='true']")) return;

  translateAttribute(element, "placeholder", language);
  translateAttribute(element, "title", language);
  element.childNodes.forEach((child) => translateNode(child, language));
}

export function applyUiLanguage(root: HTMLElement | null, language: UiLanguage): void {
  if (!root) return;
  root.lang = language === "en" ? "en" : "zh-CN";
  root.dataset.uiLanguage = language;
  translateNode(root, language);
}

