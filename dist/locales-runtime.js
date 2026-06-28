(function () {
  var STORAGE_KEY = "uniapply.uiLanguage.v1";
  var currentLanguage = localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "zh";
  var textOriginals = new WeakMap();
  var attrOriginals = new WeakMap();
  var imageOriginals = new WeakMap();
  var scheduled = false;
  var runtimePairsCache = null;

  function u(codePoints) {
    return codePoints.map(function (item) {
      return String.fromCodePoint(item);
    }).join("");
  }

  function cp(text) {
    return Array.from(text).map(function (char) {
      return char.codePointAt(0);
    });
  }

  function pair(zh, en) {
    return [u(cp(zh)), en];
  }

  var phrasePairs = [
    pair("城市气候与四季", "City Climate & Seasons"),
    pair("城市经济与产业", "City Economy & Industries"),
    pair("School信息", "School Info"),
    pair("学校信息", "School Info"),
    pair("最高温", "High"),
    pair("最低温", "Low"),
    pair("湿度", "Humidity"),
    pair("气候类型", "Climate"),
    pair("春", "Spring"),
    pair("夏", "Summer"),
    pair("秋", "Autumn"),
    pair("冬", "Winter"),
    pair("人口", "Population"),
    pair("人均 GDP", "GDP per capita"),
    pair("发达度", "Development"),
    pair("优势产业", "Key industries"),
    pair("强势企业", "Major companies"),
    pair("全学科顶尖", "Top across disciplines"),
    pair("龙以人文", "humanities focused"),
    pair("社科", "social sciences"),
    pair("医学", "medicine"),
    pair("基础科学闻名", "foundational sciences"),
    pair("科研 / Internship / 夏校", "Research / Internship / Summer Program"),
    pair("科研/Internship/夏校", "Research / Internship / Summer Program"),
    pair("活动列表", "Activities"),
    pair("奖项与竞赛", "Awards & Competitions"),
    pair("科研", "Research"),
    pair("活动名称", "Activity name"),
    pair("总小时数", "Total hours"),
    pair("职位", "Role"),
    pair("影响力", "Impact"),
    pair("添加活动", "Add Activity"),
    pair("奖项名称", "Award name"),
    pair("学科类型", "Subject"),
    pair("级别", "Level"),
    pair("含金量", "Selectivity"),
    pair("选择文件", "Choose File"),
    pair("添加奖项", "Add Award"),
    pair("项目名称", "Project name"),
    pair("强度", "Intensity"),
    pair("添加项目", "Add Project"),
    pair("快速强度（可选，不填明细时使用）", "Quick Strength (optional, used when details are empty)"),
    pair("活动强度（手动）", "Activity strength (manual)"),
    pair("奖项含金量（手动）", "Award selectivity (manual)"),
    pair("科研/Internship/夏校（手动）", "Research / Internship / Summer Program (manual)"),
    pair("一般", "Average"),
    pair("中等", "Medium"),
    pair("较强", "Strong"),
    pair("突出", "Outstanding"),
    pair("暂无", "None"),
    pair("未", "Not"),
    pair("文书进度", "Essay progress"),
    pair("已Upload", "Uploaded"),
    pair("已提交", "Submitted"),
    pair("待提交", "Pending"),
    pair("文书管理", "Essay Management"),
    pair("支持导入 .docx/.txt/.pdf，导入后会真实存储到", "Supports .docx/.txt/.pdf imports. Imported files are stored in"),
    pair("文件夹。可直接在软件内重命名，按固定格式Save后系统会自动识别School和ApplyRound。", "folder. You can rename files inside the app; after saving with the fixed format, the system identifies the school and application round automatically."),
    pair("命名规范", "Naming convention"),
    pair("School简称_Round_文书类型_版本.后缀", "SchoolShort_Round_EssayType_Version.ext"),
    pair("示例", "Examples"),
    pair("导入文书文件", "Import Essay Files"),
    pair("拖拽Upload区", "Drag & Drop Upload Area"),
    pair("直接拖拽文书文件到这里即可导入（若系统限制拖拽路径，请使用上方按钮）。", "Drag essay files here to import. If the system blocks drag paths, use the button above."),
    pair("文书记录", "essay records"),
    pair("提交状态联动", "Submission Status Sync"),
    pair("点击‘标记已提交’后，会写入提交记录，并把该校状态改为 submitted（用于日历/时间线联动和进度统计）。", "After clicking Mark Submitted, the app writes a submission record and changes the school status to submitted for calendar, timeline, and progress tracking."),
    pair("Apply清单为空，None可标记School。", "The application list is empty. No school can be marked."),
    pair("自动提交小结", "Submission Summary"),
    pair("None提交记录。", "No submission records."),
    pair("单线时间轴（阶段三）", "Linear Timeline (Stage 3)"),
    pair("用一条连续时间线串联关键任务，便于你快速看全局推进节奏。", "A continuous timeline connects key tasks so you can scan overall progress quickly."),
    pair("CurrentNone可展示任务，请先完善Apply日期信息。", "No tasks are available yet. Complete application dates first."),
    pair("智能时间线", "Smart Timeline"),
    pair("Current无法Generate时间线，请先加入至少 1 所ApplySchool并设置日期。", "The timeline cannot be generated yet. Add at least one application school and set dates first."),
    pair("快速加入Apply清单", "Quick Add to Application List"),
    pair("基于Filtered schools，并按你的Current画像推荐顺序排列，直接勾选即可加入/移出Apply清单。", "Based on filtered schools and sorted by your current profile recommendation order. Check items to add or remove them from the application list."),
    pair("英国", "United Kingdom"),
    pair("美国", "United States"),
    pair("新加坡", "Singapore"),
    pair("瑞士", "Switzerland"),
    pair("中国", "China"),
    pair("意大利", "Italy"),
    pair("西班牙", "Spain"),
    pair("倫敦帝国理工学院", "Imperial College London"),
    pair("牛津大学", "University of Oxford"),
    pair("麻省理工学院", "Massachusetts Institute of Technology"),
    pair("普林斯顿大学", "Princeton University"),
    pair("哈佛大学", "Harvard University"),
    pair("斯坦福大学", "Stanford University"),
    pair("剑桥大学", "University of Cambridge"),
    pair("新加坡国立大学", "National University of Singapore"),
    pair("苏黎世联邦理工学院", "ETH Zurich"),
    pair("耶魯大學", "Yale University"),
    pair("地图选校", "School Atlas"),
    pair("背景评估", "Applicant Profile"),
    pair("申请日历", "Application Calendar"),
    pair("档案文书", "Docs Vault"),
    pair("录取结果", "Decision Wrap"),
    pair("当前筛选结果", "Filtered schools"),
    pair("数据更新时间", "Data updated"),
    pair("共加载", "Loaded"),
    pair("所学校", "schools"),
    pair("个国家正在可视化", "countries visualized"),
    pair("AI 设置", "AI Settings"),
    pair("AI 已关闭", "AI off"),
    pair("AI 已启用", "AI enabled"),
    pair("本地辅助", "local assistant"),
    pair("联网研究", "web research"),
    pair("学校检索", "School Search"),
    pair("支持中文、英文、学校缩写搜索", "Search by Chinese name, English name, or abbreviation"),
    pair("中英文、简称、城市和学校别名都可直接检索", "Search by Chinese name, English name, abbreviation, city, or alias"),
    pair("评分维度", "Score Dimension"),
    pair("国家筛选", "Country"),
    pair("全部国家", "All countries"),
    pair("气候筛选", "Climate"),
    pair("全部气候", "All climates"),
    pair("综合评分", "Overall"),
    pair("学术", "Academic"),
    pair("安全", "Safety"),
    pair("性价比", "Value"),
    pair("就业", "Career"),
    pair("实习", "Internship"),
    pair("天气", "Weather"),
    pair("寒冷", "Cold"),
    pair("温和", "Mild"),
    pair("偏暖", "Warm"),
    pair("炎热", "Hot"),
    pair("全部", "All"),
    pair("收藏", "Favorites"),
    pair("对比", "Compare"),
    pair("申请学校", "Application schools"),
    pair("地图定位", "Locate"),
    pair("定位学校", "Locate"),
    pair("导入收藏到申请清单", "Import Favorites"),
    pair("去背景评估选校", "Go to Recommendations"),
    pair("清空申请清单", "Clear List"),
    pair("申请清单管理", "Application List"),
    pair("申请通道", "Round"),
    pair("当前状态", "Status"),
    pair("提交时间", "Submitted"),
    pair("操作", "Actions"),
    pair("学校", "School"),
    pair("通道", "Round"),
    pair("上传", "Upload"),
    pair("清除", "Clear"),
    pair("未上传", "Not uploaded"),
    pair("关闭", "Close"),
    pair("开启", "On"),
    pair("保存中...", "Saving..."),
    pair("保存 AI 设置", "Save AI Settings"),
    pair("恢复默认", "Restore Defaults"),
    pair("AI 总开关", "AI Enabled"),
    pair("本地辅助型", "Local Assistant"),
    pair("联网研究型", "Web Research"),
    pair("允许外网搜索", "Allow Web Search"),
    pair("请求超时（毫秒）", "Timeout (ms)"),
    pair("AI 日期补全与流程规划", "AI Date Check + Planning"),
    pair("AI 选校建议 + 缺口诊断", "AI School Picks + Gap Diagnosis"),
    pair("申请日历", "Application Calendar"),
    pair("本地申请档案文件夹", "Local Application Archive"),
    pair("最终申请季总结", "Final Season Summary"),
    pair("学校结果录入", "Decision Entry"),
    pair("录取结果总览", "Decision Overview"),
    pair("小红书风录取结果卡片", "Social Share Card"),
    pair("保底校", "Safety"),
    pair("匹配校", "Match"),
    pair("冲刺校", "Reach"),
    pair("高风险校", "High Risk"),
    pair("保底", "Safety"),
    pair("匹配", "Match"),
    pair("冲刺", "Reach"),
    pair("高风险", "High Risk"),
    pair("申请总进度", "Application progress"),
    pair("暂无近期申请事件", "No upcoming application events"),
    pair("请先在右上角打开 AI 设置。", "Enable AI Settings in the top right first."),
    pair("你的背景或推荐池已变化，建议重新生成 AI 诊断。", "Your profile or recommendation pool changed. Regenerate the AI diagnosis."),
    pair("你的申请清单或日期已变化，建议重新生成 AI 路线图。", "Your application list or dates changed. Regenerate the AI roadmap."),
    pair("当前还没有申请学校，先从地图、推荐结果或收藏中加入。", "No schools in the application list yet. Add schools from the map, recommendations, or favorites."),
    pair("排名来源", "Ranking source"),
    pair("国家/城市", "Country / City"),
    pair("参考排名", "Reference ranking"),
    pair("匹配度", "Fit"),
    pair("录取难度", "Admission difficulty"),
    pair("强势专业", "Strong majors"),
    pair("学费", "Tuition"),
    pair("城市产业", "City industries"),
    pair("本地企业", "Local companies"),
    pair("申请清单", "Application list"),
    pair("当前还没有申请学校", "No application schools yet"),
    pair("导出", "Export"),
    pair("生成", "Generate"),
    pair("重新生成", "Regenerate"),
    pair("保存", "Save"),
    pair("删除", "Delete"),
    pair("编辑", "Edit"),
    pair("取消", "Cancel"),
    pair("确认", "Confirm"),
    pair("已完成", "Done"),
    pair("待更新", "Pending"),
    pair("浏览器本地存储模式", "Browser localStorage mode"),
    pair("国家/城市：", "Country / City:"),
    pair("综合评分：", "Overall score:"),
    pair("参考排名：", "Reference ranking:"),
    pair("排名来源：", "Ranking source:"),
    pair("已在申请清单", "Already in application list"),
    pair("申请事件", "Application events"),
    pair("已超期", "Overdue"),
    pair("今天", "Today"),
    pair("还有", "Remaining"),
    pair("申请季", "Application season"),
    pair("暂无可靠公开数据", "No reliable public data"),
    pair("免学费", "Tuition free"),
    pair("设置读取失败", "Failed to read settings"),
    pair("未知错误", "Unknown error"),
    pair("未导入", "Not imported"),
    pair("导入模板", "import template"),
    pair("导入文件为空，或格式不支持（请使用 CSV/TSV/JSON）。", "The import file is empty or unsupported. Use CSV, TSV, or JSON."),
    pair("未找到排名列，请确认包含", "No ranking column found. Make sure it includes"),
    pair("学校名匹配到多个学校", "School name matched multiple schools"),
    pair("学校名未匹配到系统学校", "School name did not match a school in the system"),
    pair("缺少学校名称或学校ID", "Missing school name or school ID"),
    pair("学校ID存在但未在当前数据集中找到", "School ID exists but was not found in the current dataset"),
    pair("导入仅支持美国学校", "Import only supports U.S. schools"),
    pair("导入仅支持非美国学校", "Import only supports non-U.S. schools"),
    pair("没有成功匹配到任何学校，请检查学校名/ID列是否正确。", "No schools were matched. Check the school name or ID columns."),
    pair("跳过无有效排名", "Skipped rows without valid ranking"),
    pair("导入失败，请检查文件格式。", "Import failed. Check the file format."),
    pair("已重置导入排名，恢复内置排名数据。", "Imported rankings were reset; built-in ranking data restored."),
    pair("文书已完成", "Essay completed"),
    pair("提醒：", "Reminder:"),
    pair("已复制到剪贴板。", "Copied to clipboard."),
    pair("当前环境不支持自动复制，请手动复制", "This environment does not support auto-copy. Copy manually"),
    pair("复制失败：", "Copy failed:"),
    pair("已导出", "Exported"),
    pair("设置已保存。", "Settings saved."),
    pair("设置保存失败：", "Failed to save settings:"),
    pair("当前环境未连接桌面 AI 通道，请使用 Electron 桌面版。", "The desktop AI channel is not connected. Use the Electron desktop version."),
    pair("先输入你的自然语言选校需求。", "Enter your natural-language school search request first."),
    pair("解析失败", "Parsing failed"),
    pair("解读失败", "Interpretation failed"),
    pair("评估失败", "Evaluation failed"),
    pair("已将可核实的 deadline / decision 日期回填到申请日历。", "Verified deadline / decision dates were filled back into the application calendar."),
    pair("先加入至少 1 所申请学校。", "Add at least one application school first."),
    pair("日历规划失败", "Calendar planning failed"),
    pair("大学申请档案", "College Application Archive"),
    pair("最终总结", "Final Summary"),
    pair("个人背景", "Applicant Background"),
    pair("选校清单", "School List"),
    pair("时间线与日历", "Timeline & Calendar"),
    pair("文书材料", "Essay Materials"),
    pair("提交记录", "Submission Records"),
    pair("录取截图", "Decision Screenshots"),
    pair("申请总进度：", "Overall progress:"),
    pair("背景填写进度：", "Profile completion:"),
    pair("选校完成进度：", "School list completion:"),
    pair("文书完成率：", "Essay completion:"),
    pair("申请提交率：", "Submission rate:"),
    pair("下个关键节点：暂无", "Next key milestone: none"),
    pair("下个关键节点：", "Next key milestone:"),
    pair("请先选择申请档案文件夹。", "Select an application archive folder first."),
    pair("个人信息", "Personal Info"),
    pair("标化成绩", "Standardized Scores"),
    pair("申请学校列表", "Application School List"),
    pair("收藏与对比概览", "Favorites & Compare Overview"),
    pair("收藏学校：", "Favorite schools:"),
    pair("对比学校：", "Compared schools:"),
    pair("收藏清单：", "Favorites list:"),
    pair("申请时间线与日历", "Application Timeline & Calendar"),
    pair("文书清单索引", "Essay Index"),
    pair("各学校提交状态与时间记录", "School Submission Status & Time Records"),
    pair("进度总览", "Progress Overview"),
    pair("申请档案总览", "Application Archive Overview"),
    pair("录取结果总览", "Decision Overview"),
    pair("申请季最终总结", "Final Application Season Summary"),
    pair("小红书分享卡片", "Social Share Card"),
    pair("录取结果数据", "Decision Data"),
    pair("已同步到本地档案：", "Synced to local archive:"),
    pair("浏览器目录:", "Browser directory:"),
    pair("浏览器目录：", "Browser directory:"),
    pair("已同步到浏览器目录：", "Synced to browser directory:"),
    pair("已保存到浏览器本地存储（localStorage 模式）。", "Saved to browser localStorage mode."),
    pair("同步失败：", "Sync failed:"),
    pair("已就绪：", "Ready:"),
    pair("创建档案失败：", "Failed to create archive:"),
    pair("已选择目录：", "Selected directory:"),
    pair("选择目录失败：", "Failed to select directory:"),
    pair("当前未检测到桌面文件接口，已切换为 localStorage 模式。", "Desktop file interface was not detected; switched to localStorage mode."),
    pair("请先创建/选择申请档案文件夹，再导入文书。", "Create or select an application archive folder before importing essays."),
    pair("当前仅保存了浏览器目录名称，重启后需重新点击“选择并创建档案目录”授权目录。", "Only the browser directory name is saved. After restart, click Select and Create Archive Folder again to authorize it."),
    pair("当前环境无法将文书文件写入档案目录，请使用桌面版或浏览器目录模式。", "This environment cannot write essay files to the archive folder. Use the desktop version or browser directory mode."),
    pair("待命名（请按规范重命名）", "Pending name (rename using the required format)"),
    pair("当前模式无法读取文件内容", "The current mode cannot read file contents"),
    pair("未识别学校。请立即按固定格式重命名：", "school(s) not recognized. Rename them using the fixed format:"),
    pair("已完成学校识别。", "school recognition completed."),
    pair("请输入规范文件名：", "Enter a valid filename:"),
    pair("文件名未变化，无需重命名。", "Filename did not change; no rename needed."),
    pair("命名不符合规范：", "Name does not match the required format:"),
    pair("当前浏览器目录模式不支持读取文件，无法完成重命名", "Browser directory mode cannot read the file, so rename cannot be completed."),
    pair("当前是本地存储模式，无法修改真实文件，请先选择并创建档案目录", "Current mode is localStorage, so real files cannot be changed. Select and create an archive directory first."),
    pair("已按规范重命名并识别：", "Renamed and recognized:"),
    pair("重命名失败：", "Rename failed:"),
    pair("确认删除文书文件？", "Delete this essay file?"),
    pair("已删除文书：", "Essay deleted:"),
    pair("未在磁盘找到文件，已移除记录：", "File not found on disk; record removed:"),
    pair("当前是本地存储模式，无法删除真实文件，请先选择并创建档案目录", "Current mode is localStorage, so real files cannot be deleted. Select and create an archive directory first."),
    pair("删除失败：", "Delete failed:"),
    pair("已更新为", "Updated to"),
    pair("当前环境无法写入录取截图文件，请使用桌面版或浏览器目录模式。", "This environment cannot write decision screenshots. Use the desktop version or browser directory mode."),
    pair("录取截图已保存：", "Decision screenshot saved:"),
    pair("上传录取截图失败：", "Failed to upload decision screenshot:"),
    pair("已清除", "Cleared"),
    pair("的截图记录", "screenshot record"),
    pair("总结报告导出完成：", "Summary report exported:"),
    pair("当前环境不支持原生 PDF，已导出 HTML 总结。", "Native PDF is not supported here; HTML summary exported."),
    pair("导出总结失败：", "Failed to export summary:"),
    pair("导出图片失败：", "Failed to export image:"),
    pair("已提交", "Submitted"),
    pair("申请", "Application"),
    pair("导出完成：", "Export completed:"),
    pair("当前环境不支持原生 PDF，已导出 HTML 报告文件。", "Native PDF is not supported here; HTML report exported."),
    pair("导出失败：", "Export failed:"),
    pair("缓存排名更新时间：", "Cached ranking updated:"),
    pair("下载 USNews 模板", "Download USNews Template"),
    pair("下载 QS 模板", "Download QS Template"),
    pair("重置导入排名", "Reset Imported Rankings"),
    pair("最低综合分：", "Minimum overall score:"),
    pair("排名导入预览", "Ranking Import Preview"),
    pair("文件：", "File:"),
    pair("总行数", "Total rows"),
    pair("可解析排名", "Parseable rankings"),
    pair("可更新学校", "Updatable schools"),
    pair("匹配成功（最多显示前 30 条）", "Matched records (first 30 shown)"),
    pair("暂无匹配成功记录。", "No matched records yet."),
    pair("未匹配（最多显示前 30 条）", "Unmatched records (first 30 shown)"),
    pair("全部匹配成功。", "All records matched."),
    pair("行号", "Row"),
    pair("旧排名", "Old rank"),
    pair("新排名", "New rank"),
    pair("匹配方式", "Match method"),
    pair("沿用当前", "Keep current"),
    pair("学校名", "School name"),
    pair("学校字段", "School field"),
    pair("失败原因", "Failure reason"),
    pair("确认导入", "Confirm Import"),
    pair("已启用跨阶段记忆：阶段一到阶段五的输入会自动本地保存并联动，不需要重复填写。", "Cross-stage memory is enabled: inputs from stages 1 to 5 are saved locally and linked automatically."),
    pair("简易地图", "Simple Map"),
    pair("详细地图（联网）", "Detailed Map (online)"),
    pair("地球（联网）", "Globe (online)"),
    pair("较差", "Poor"),
    pair("最好", "Best"),
    pair("正在检测联网详细地图…", "Checking online detailed map..."),
    pair("联网详细地图暂时不可用", "Online detailed map is temporarily unavailable"),
    pair("正在尝试连接 Leaflet 和 OpenStreetMap 资源。", "Trying to connect Leaflet and OpenStreetMap resources."),
    pair("不再自动跳回简易地图。你可以保持当前模式，等 VPN 稳定后点击重试。", "It will not automatically switch back to Simple Map. Keep this mode and retry after VPN stabilizes."),
    pair("检测中...", "Checking..."),
    pair("重新检测详细地图", "Recheck Detailed Map"),
    pair("正在检测 3D 地球资源…", "Checking 3D globe resources..."),
    pair("地球资源暂时不可用", "Globe resources are temporarily unavailable"),
    pair("正在尝试连接 globe.gl 脚本和地球纹理资源。", "Trying to connect globe.gl scripts and Earth texture resources."),
    pair("不再自动跳回简易地图。VPN 恢复后直接在这里重试即可。", "It will not automatically switch back to Simple Map. Retry here after VPN recovers."),
    pair("重新检测 3D 地球", "Recheck 3D Globe"),
    pair("自然语言选校", "Natural-Language School Search"),
    pair("直接说你的需求，AI 会尽量映射成当前这套地图筛选条件，并保持现有 UI 交互不变。", "Describe your needs and AI will map them to the current map filters without changing the UI flow."),
    pair("需求描述", "Requirement"),
    pair("例如：美国、计算机、预算 6 万以内、气候别太冷、想找实习资源强", "Example: U.S., computer science, budget under 60k, not too cold, strong internship resources"),
    pair("解析中...", "Parsing..."),
    pair("转成筛选条件", "Convert to Filters"),
    pair("请先点右上角“AI 设置”启用 AI。", "Use AI Settings in the top right to enable AI first."),
    pair("映射结果", "Mapped Result"),
    pair("最低综合分", "Minimum overall score"),
    pair("检索词", "Search term"),
    pair("未额外添加", "No extra additions"),
    pair("已收藏", "Favorited"),
    pair("已加入对比", "Added to Compare"),
    pair("加入对比", "Add to Compare"),
    pair("加入申请清单", "Add to Application List"),
    pair("查看详细地图", "View Detailed Map"),
    pair("查看 3D 地球", "View 3D Globe"),
    pair("打开申请日历", "Open Application Calendar"),
    pair("最高", "High"),
    pair("最低", "Low"),
    pair("学费区间", "Tuition range"),
    pair("学校人数", "School population"),
    pair("师生比", "Student-faculty ratio"),
    pair("中国学生占比", "Chinese student share"),
    pair("友好度", "Friendliness"),
    pair("优势专业", "Strong majors"),
    pair("选校建议与简介", "School Advice & Overview"),
    pair("解读这所学校是否适合我", "Analyze if this school fits me"),
    pair("生成中...", "Generating..."),
    pair("你的画像或筛选条件已变化，建议重新生成 AI 解读。", "Your profile or filters changed. Regenerate the AI interpretation."),
    pair("会把六维评分、专业、地理、就业和预算翻译成一段更直观的中文判断。", "Converts six-dimension scores, major, location, career, and budget into a clearer fit assessment."),
    pair("暂无结果", "No results"),
    pair("请调整筛选条件或搜索关键词。", "Adjust filters or search keywords."),
    pair("背景录入（本地保存）", "Profile Entry (saved locally)"),
    pair("当前 GPA", "Current GPA"),
    pair("满分", "Full scale"),
    pair("英语考试", "English test"),
    pair("暂不填写", "Skip for now"),
    pair("英语总分", "English total score"),
    pair("听力", "Listening"),
    pair("阅读", "Reading"),
    pair("口语", "Speaking"),
    pair("写作", "Writing"),
    pair("科目与分数", "Subjects & Scores"),
    pair("科目名", "Subject"),
    pair("分数", "Score"),
    pair("添加科目", "Add Subject"),
    pair("移除", "Remove"),
    pair("学术背景", "Academic Background"),
    pair("年级", "Grade"),
    pair("未填写", "Not filled"),
    pair("学校类型", "School type"),
    pair("年级排名百分位（0-100，越小越好）", "Grade rank percentile (0-100, lower is better)"),
    pair("班级排名百分位（0-100，越小越好）", "Class rank percentile (0-100, lower is better)"),
    pair("课程难度手动补充（可不填）", "Manual course rigor supplement (optional)"),
    pair("截图:", "Screenshot:"),
    pair("科研 / 实习 / 夏校", "Research / Internship / Summer Program"),
    pair("个人偏好", "Personal Preferences"),
    pair("意向专业", "Intended major"),
    pair("例如 CS / 数学 / 商科", "Example: CS / Math / Business"),
    pair("气候偏好", "Climate preference"),
    pair("不限", "No preference"),
    pair("年预算（USD）", "Annual budget (USD)"),
    pair("就业倾向", "Career preference"),
    pair("全球机会", "Global opportunities"),
    pair("回国发展", "Return to home country"),
    pair("留在当地", "Stay locally"),
    pair("城市偏好", "City preference"),
    pair("大城市", "Big city"),
    pair("小城镇", "Small town"),
    pair("安全优先级：", "Safety priority:"),
    pair("意向国家（可多选，空则不限制）", "Target countries (multi-select; empty means no limit)"),
    pair("重置输入", "Reset Input"),
    pair("算法结果", "Algorithm Results"),
    pair("还不能生成评估分和推荐列表。请先完成：", "Cannot generate evaluation score and recommendations yet. Complete first:"),
    pair("学生综合竞争力 S", "Student competitiveness S"),
    pair("学术分", "Academic score"),
    pair("背景分", "Background score"),
    pair("专业基线", "Major baseline"),
    pair("语言分", "Language score"),
    pair("课程难度分", "Course rigor score"),
    pair("排名百分位分", "Rank percentile score"),
    pair("活动分", "Activity score"),
    pair("奖项分", "Awards score"),
    pair("科研/实习/夏校分", "Research / Internship / Summer Program score"),
    pair("当前已启用意向国家严格筛选：推荐列表只包含你选中的国家。", "Strict target-country filtering is enabled: recommendations only include selected countries."),
    pair("当前推荐池学校数：", "Schools in recommendation pool:"),
    pair("选校建议 + 缺口诊断", "School Strategy + Gap Diagnosis"),
    pair("生成 AI 分析", "Generate AI Analysis"),
    pair("专业理解", "Major fit"),
    pair("选校组合", "School portfolio"),
    pair("短板优先级", "Weakness priorities"),
    pair("未来 90 天：", "Next 90 days:"),
    pair("推荐先看的学校", "Schools to review first"),
    pair("接下来最该做什么", "What to do next"),
    pair("风险提醒", "Risk reminders"),
    pair("这里会基于你当前填写的成绩、活动、奖项、科研和本地推荐池，生成更易读的策略判断。", "Uses your current scores, activities, awards, research, and local recommendation pool to produce a readable strategy assessment."),
    pair("与简历生成（阶段二）", "and Resume Generation (Stage 2)"),
    pair("下面内容基于你当前已填写的背景实时生成，并自动继承跨阶段本地记忆。", "Generated live from your current profile and inherited cross-stage local memory."),
    pair("总结", "Summary"),
    pair("复制 BG 总结", "Copy BG Summary"),
    pair("简历草稿", "Resume Draft"),
    pair("复制简历草稿", "Copy Resume Draft"),
    pair("导出 BG 文本", "Export BG Text"),
    pair("导出简历 Markdown", "Export Resume Markdown"),
    pair("总结预览", "Summary Preview"),
    pair("简历草稿预览（Markdown）", "Resume Draft Preview (Markdown)"),
    pair("暂无该分层结果。", "No results for this tier."),
    pair("学生分 S=", "Student score S="),
    pair("学校难度 U=", "School difficulty U="),
    pair("分层难度 B=", "Tier difficulty B="),
    pair("难度差 Δ=", "Difficulty gap delta="),
    pair("惩罚(国/气候/预算/安全)=", "Penalty (country/climate/budget/safety)="),
    pair("已对比", "Compared"),
    pair("多校对比（最多", "Multi-school comparison (up to"),
    pair("先从推荐列表里加入对比学校。", "Add schools from the recommendation list first."),
    pair("分层", "Tier"),
    pair("推荐等级", "Recommendation level"),
    pair("城市人口", "City population"),
    pair("收藏学校（", "Favorite schools ("),
    pair("暂无收藏。", "No favorites yet."),
    pair("取消收藏", "Unfavorite"),
    pair("支持批量导入、拖拽排序、通道标记（ED/EA/RD/UCAS/自定义）与所有关键日期本地编辑。", "Supports batch import, drag sorting, round tags (ED/EA/RD/UCAS/custom), and local editing of all key dates."),
    pair("自定义", "Custom"),
    pair("自定义通道名", "Custom round name"),
    pair("如 Priority / Scholarship", "e.g. Priority / Scholarship"),
    pair("筹备中", "Preparing"),
    pair("截止日期", "Deadline"),
    pair("放榜日期", "Decision date"),
    pair("跟进日期", "Follow-up date"),
    pair("日期补全与流程规划", "Date Completion & Process Planning"),
    pair("搜索中...", "Searching..."),
    pair("搜索日期并规划", "Search Dates & Plan"),
    pair("应用 AI 日期到日历", "Apply AI Dates to Calendar"),
    pair("联网研究型 AI 会优先查官方 admissions / UCAS 页面，并展示来源与生成时间。应用后会自动回填到你当前日历。", "Web research AI prioritizes official admissions / UCAS pages and shows sources and generation time. Applying results fills your calendar automatically."),
    pair("日期核验结果", "Date Verification Results"),
    pair("这次没有返回可用日期。", "No usable dates were returned this time."),
    pair("可信度", "Confidence"),
    pair("来源", "Source"),
    pair("未找到", "Not found"),
    pair("打开来源", "Open Source"),
    pair("周计划", "Weekly Plan"),
    pair("研究来源", "Research Sources"),
    pair("下一步动作", "Next Action"),
    pair("这里会把你选中的学校 deadline 搜出来，并顺带给出真正可执行的申请路线图。", "Finds deadlines for selected schools and produces an actionable application roadmap."),
    pair("月视图", "Month View"),
    pair("列表视图", "List View"),
    pair("上个月", "Previous Month"),
    pair("回到本月", "This Month"),
    pair("下个月", "Next Month"),
    pair("排序", "Sort"),
    pair("按时间", "By time"),
    pair("按学校", "By school"),
    pair("按紧急程度", "By urgency"),
    pair("当日任务", "Today's Tasks"),
    pair("当天暂无申请事件。", "No application events today."),
    pair("申请清单为空，暂无可展示事件。", "Application list is empty. No events to show."),
    pair("状态：已完成", "Status: completed"),
    pair("当前暂无可展示任务，请先完善申请日期信息。", "No tasks to show yet. Complete application date information first."),
    pair("当前无法生成时间线，请先加入至少 1 所申请学校并设置日期。", "Cannot generate timeline yet. Add at least one application school and set dates."),
    pair("基于当前筛选结果，并按你的当前画像推荐顺序排列，直接勾选即可加入/移出申请清单。", "Based on current filtered results and sorted by your profile recommendation order. Check items to add/remove them."),
    pair("阶段四需要先创建本地专属目录，软件会自动生成并维护：", "Stage 4 requires a dedicated local folder. The app will create and maintain:"),
    pair("选择并创建档案目录", "Select and Create Archive Folder"),
    pair("同步中...", "Syncing..."),
    pair("立即同步到本地文件", "Sync to Local Files Now"),
    pair("导出中...", "Exporting..."),
    pair("导出完整档案 PDF", "Export Full Archive PDF"),
    pair("当前档案目录", "Current archive folder"),
    pair("未选择", "Not selected"),
    pair("运行后端", "Backend"),
    pair("本地文件", "Local files"),
    pair("浏览器目录写入", "Browser directory write"),
    pair("浏览器本地存储", "Browser localStorage"),
    pair("最近同步", "Last sync"),
    pair("尚未同步", "Not synced yet"),
    pair("当前没有即将到来的关键节点", "No upcoming key milestones"),
    pair("个人标化总卡", "Standardized Score Card"),
    pair("背景总结", "Profile Summary"),
    pair("申请学校概览", "Application School Overview"),
    pair("时间线概览", "Timeline Overview"),
    pair("任务", "tasks"),
    pair("条 | 日历事件", "items | calendar events"),
    pair("已上传", "Uploaded"),
    pair("覆盖", "covering"),
    pair("提交状态", "Submission Status"),
    pair("份 | 覆盖", "files | covering"),
    pair("所 | 待提交", "schools | pending"),
    pair("支持导入", "Supports importing"),
    pair("导入后会真实存储到", "Imported files are stored in"),
    pair("文件夹。可直接在软件内重命名，按固定格式保存后系统会自动识别学校和申请通道。", "folder. You can rename inside the app; after saving in the fixed format, the system recognizes school and application round."),
    pair("命名规范：", "Naming convention:"),
    pair("导入文书文件", "Import Essay Files"),
    pair("拖拽上传区", "Drag Upload Area"),
    pair("当前暂无文书记录。", "No essay records yet."),
    pair("识别方式：", "Recognition method:"),
    pair("置信度", "Confidence"),
    pair("用于申请", "Used for application"),
    pair("待重命名后可用于申请", "Usable after renaming"),
    pair("备注（可选）", "Notes (optional)"),
    pair("保存重命名并识别", "Save Rename & Recognize"),
    pair("点击“标记已提交”后，会写入提交记录，并把该校状态改为", "After clicking Mark Submitted, a submission record is written and the school status changes to"),
    pair("用于日历/时间线联动和进度统计）。", "for calendar/timeline sync and progress statistics)."),
    pair("申请清单为空，暂无可标记学校。", "Application list is empty. No schools can be marked."),
    pair("当前状态", "Current status"),
    pair("已提交于", "Submitted on"),
    pair("标记为已提交", "Mark as Submitted"),
    pair("自动提交小结", "Auto Submission Summary"),
    pair("暂无提交记录。", "No submission records yet."),
    pair("录取状态总览", "Decision Status Overview"),
    pair("阶段五会把每所申请学校的最终状态统一管理，并联动日历中的 WL/Defer 跟进日期。", "Stage 5 manages final statuses for every application school and links WL/Defer follow-up dates to the calendar."),
    pair("结果覆盖率", "decision coverage"),
    pair("申请季标题", "Application season title"),
    pair("例如：2026 申请季圆满收官", "Example: 2026 Application Season Wrap-Up"),
    pair("展示姓名", "Display name"),
    pair("申请清单为空，请先在阶段三添加申请学校。", "Application list is empty. Add schools in Stage 3 first."),
    pair("截图上传", "Screenshot Upload"),
    pair("新放榜日期", "New decision date"),
    pair("跟进需求", "Follow-up needs"),
    pair("二次追踪", "Second Follow-up"),
    pair("当前暂无需要跟进的 WL/Defer 学校。", "No WL/Defer schools need follow-up yet."),
    pair("未设置", "Not set"),
    pair("跟进任务", "Follow-up Task"),
    pair("总结内容基于阶段一到阶段五的全部本地数据实时生成，包含申请时间线、完整活动/BG 列表与录取结论，可导出为 PDF/HTML。", "The summary is generated from all local data across stages 1-5, including timeline, complete activity/BG list, and decision conclusions. It can be exported as PDF/HTML."),
    pair("个人感悟（会进入总结和分享卡片）", "Personal reflection (included in summary and share card)"),
    pair("例如：坚持与热爱终有回响，未来继续冲刺。", "Example: Persistence and passion paid off; keep pushing forward."),
    pair("导出申请季总结 PDF", "Export Application Season Summary PDF"),
    pair("小红书风录取结果卡片", "Social-Style Decision Card"),
    pair("录取卡片预览", "Decision Card Preview"),
    pair("导出 PNG...", "Exporting PNG..."),
    pair("导出 JPG...", "Exporting JPG..."),
    pair("当前卡片数据：总申请", "Current card data: total applications"),
    pair("保持当前界面风格不变，只在现有流程里打开 AI 能力。", "Keep the current interface style unchanged and only enable AI within the existing flow."),
    pair("总开关", "Master switch"),
    pair("本地辅助型模型", "Local assistant model"),
    pair("联网研究型模型", "Web research model"),
    pair("模式说明", "Mode notes"),
    pair("本地辅助型：只使用你当前软件里的本地数据做分析、推荐、写作和解释。", "Local assistant: uses only current local app data for analysis, recommendation, writing, and explanation."),
    pair("联网研究型：用于 deadline / 政策 / 项目变化类查询，界面会尽量展示来源和生成时间。", "Web research: used for deadline / policy / program-change queries; the UI shows sources and generation time where possible."),
    pair("这版先优先接入阶段二和阶段三，后续文书、offer 对比和数据清洗可以直接沿用这套设置。", "This version prioritizes stages 2 and 3; essays, offer comparison, and data cleaning can reuse the same settings later."),
    pair("当前对比学校：", "Compared schools:"),
    pair("文书进度", "Essay Progress"),
    pair("提交状态", "Submission Status"),
    pair("已上传 0 份 | 覆盖 0/0 所学校", "Uploaded 0 files | Covers 0/0 schools"),
    pair("已提交 0 所 | 待提交 0 所", "Submitted 0 schools | Pending 0 schools"),
    pair("支持导入 `.docx/.txt/.pdf`，导入后会真实存储到 `04_文书材料` 文件夹。可直接在软件内重命名，按固定格式保存后系统会自动识别学校和申请通道。", "Supports `.docx/.txt/.pdf` imports. Imported files are stored in the `04_Essay_Materials` folder. You can rename files inside the app; after saving in the fixed format, the system recognizes the school and application round automatically."),
    pair("School简称_Round_文书类型_版本.后缀", "SchoolShort_Round_EssayType_Version.ext"),
    pair("直接拖拽文书文件到这里即可导入（若系统限制拖拽路径，请使用上方按钮）。", "Drag essay files here to import. If the system restricts drag paths, use the button above."),
    pair("当前暂无文书记录。", "No essay records yet."),
    pair("点击“标记已提交”后，会写入提交记录，并把该校状态改为 `submitted`（用于日历/时间线联动和进度统计）。", "After clicking \"Mark Submitted\", a submission record is created and the school status is changed to `submitted` for calendar/timeline sync and progress tracking."),
    pair("申请清单为空，暂无可标记学校。", "The application list is empty. No schools can be marked."),
    pair("暂无提交记录。", "No submission records yet."),
    pair("结果分享卡片", "Decision Share Card"),
    pair("模板一：经典清爽", "Template 1: Classic Clean"),
    pair("模板二：高亮渐变", "Template 2: Highlight Gradient"),
    pair("模板三：数据可视化", "Template 3: Data Visualization"),
    pair("录取结果整理", "Decision Results Summary"),
    pair("申请人 · 未填写方向", "Applicant · Intended direction not filled"),
    pair("总申请", "Total Applications"),
    pair("状态说明", "Status Legend"),
    pair("待更新", "Pending"),
    pair("申请感悟", "Reflection"),
    pair("坚持与热爱终有回响，未来继续全力向前。", "Persistence and passion will pay off. Keep moving forward."),
    pair("完成率", "Completion"),
    pair("申请季", "Application Season")
    ,
    pair("竞赛", "Competition"),
    pair("社团", "Club"),
    pair("志愿者", "Volunteer"),
    pair("体育", "Sports"),
    pair("艺术", "Arts"),
    pair("创业", "Entrepreneurship"),
    pair("其他", "Other"),
    pair("国内普高", "Domestic public high school"),
    pair("国际部", "International division"),
    pair("美高", "U.S. high school"),
    pair("夏校", "Summer Program"),
    pair("周日", "Sun"),
    pair("周一", "Mon"),
    pair("周二", "Tue"),
    pair("周三", "Wed"),
    pair("周四", "Thu"),
    pair("周五", "Fri"),
    pair("周六", "Sat"),
    pair("全局", "Global"),
    pair("校园级", "Campus level"),
    pair("城区级", "District level"),
    pair("城市级", "City level"),
    pair("综合 ", "Overall "),
    pair("截止", "Deadline"),
    pair("放榜", "Decision"),
    pair("跟进", "Follow-up"),
    pair("已超期 $ 天", "$ days overdue"),
    pair("还有 $ 天", "$ days left"),
    pair("排名导入模板.csv", "ranking_import_template.csv"),
    pair("已下载", "Downloaded"),
    pair("导入模板。请填写 rank（和可选 year）后再点击导入按钮。", "Template downloaded. Fill in rank and optional year, then click Import."),
    pair("学校名称", "School name"),
    pair("大学", "University"),
    pair("排名", "Ranking"),
    pair("名次", "Rank"),
    pair("年份", "Year"),
    pair("年度", "Year"),
    pair("或对应的 USNews/QS 列。", "or the corresponding USNews/QS column."),
    pair("行（例如第", "row(s), for example row"),
    pair("行）", "row(s))"),
    pair("已导入", "Imported"),
    pair("排名：成功更新", "ranking: successfully updated"),
    pair("文书", "Essays"),
    pair("导入失败：", "Import failed:"),
    pair("已导入文书", "Imported essays"),
    pair("份，其中", "files, including"),
    pair("份未识别学校。请立即按固定格式重命名：", "files with unrecognized schools. Rename them using the fixed format:"),
    pair("份，已完成学校识别。", "files; school recognition completed."),
    pair("录取结果与申请总结_", "Decision_and_Application_Summary_"),
    pair("小红书录取卡片_", "Social_Decision_Card_"),
    pair("图片", "Image"),
    pair("大学申请档案总览_", "Application_Archive_Overview_"),
    pair("已启用", "Enabled"),
    pair("已关闭", "Disabled"),
    pair("导入 USNews 排名", "Import USNews Rankings"),
    pair("导入 QS 排名", "Import QS Rankings"),
    pair("设置", "Settings"),
    pair("中文", "Chinese"),
    pair("匹配成功", "Matched"),
    pair("无有效排名", "No valid ranking"),
    pair("清空", "Clear"),
    pair("六维评分", "Six-Dimension Score"),
    pair("诺奖人数", "Nobel laureates"),
    pair("解读", "Analyze"),
    pair("预算", "Budget"),
    pair("专业", "Major"),
    pair("下一步", "Next step"),
    pair("适配亮点", "Fit highlights"),
    pair("需要注意", "Needs attention"),
    pair("数量", "Count"),
    pair("未填", "Not filled"),
    pair("科研/实习/夏校（手动）", "Research / Internship / Summer Program (manual)"),
    pair("冷", "Cold"),
    pair("热", "Hot"),
    pair("学生得分 S = 学术(45%) + 背景(35%) + 专业匹配(20%)；", "Student score S = Academic (45%) + Background (35%) + Major fit (20%);"),
    pair("匹配度 M = 100 - 学术差距惩罚(含非线性放大) - 国家偏差×1.2 - 气候惩罚×0.5 - 预算惩罚×1.0 - 安全惩罚×0.5", "Fit M = 100 - academic-gap penalty (with nonlinear amplification) - country bias x1.2 - climate penalty x0.5 - budget penalty x1.0 - safety penalty x0.5"),
    pair("所（会随你的标化、BG与偏好实时变化）。", "school(s), updated live with your tests, BG, and preferences."),
    pair("所）", "school(s))"),
    pair("气候", "Climate"),
    pair("年 MM 月", "YYYY MM"),
    pair("周", "Week"),
    pair("快速加入申请清单", "Quick Add to Application List"),
    pair("背景填写进度", "Profile completion"),
    pair("选校完成进度", "School list completion"),
    pair("文书完成率", "Essay completion"),
    pair("申请提交率", "Submission rate"),
    pair("下截止：", "Next deadline:"),
    pair("活动", "Activities"),
    pair("项 | 奖项", "items | awards"),
    pair("项 | 科研/实习", "items | research/internship"),
    pair("项", "items"),
    pair("条", "items"),
    pair("所，结果覆盖率", "schools, decision coverage"),
    pair("所，Offer", "schools, Offer"),
    pair("所，Defer", "schools, Defer"),
    pair("所，Waitlist", "schools, Waitlist"),
    pair("所，Reject", "schools, Reject"),
    pair("所。", "schools."),
    pair("备注", "Notes"),
    pair("已更新 ", "Updated "),
    pair("例如：Raymond", "Example: Raymond")
  ];

  var placeholderPairs = [
    pair("支持中文、英文、学校缩写搜索（例：麻省理工 / MIT / 新加坡国立）", "Search Chinese, English, or abbreviations, e.g. MIT / NUS / Berkeley"),
    pair("例如：提交 LOI / 更新成绩单", "Example: submit LOI / update transcript"),
    pair("状态为 Defer/WL 时可填写", "Available for Defer/WL only")
  ];

  function replaceAll(value, from, to) {
    return value.split(from).join(to);
  }

  function stripResidualChinese(value) {
    var output = value;
    output = output.replace(/(\d+)\s*\u4efd/g, "$1 files");
    output = output.replace(/(\d+)\s*\u6240\u5b66\u6821/g, "$1 schools");
    output = output.replace(/(\d+)\s*\u6240/g, "$1 schools");
    output = output.replace(/(\d+)\s*\u9879/g, "$1 items");
    output = output.replace(/(\d+)\s*\u6761/g, "$1 items");
    output = output.replace(/(\d+)\s*\u5929/g, "$1 days");
    output = output.replace(/(\d+)\s*\u884c/g, "$1 rows");
    output = output.replace(/(\d+)\s*\u5206/g, "$1 points");
    output = output.replace(/\u7b2c\s*(\d+)\s*\u884c/g, "row $1");
    output = output.replace(/\u5df2\s*/g, "");
    output = output.replace(/\u672a\s*/g, "Not ");
    output = output.replace(/\u65e0\s*/g, "No ");
    output = output.replace(/\u7a7a/g, "empty");
    output = output.replace(/\u4e2a/g, "");
    output = output.replace(/\u7684/g, "");
    output = output.replace(/\u4e0e/g, " and ");
    output = output.replace(/\u548c/g, " and ");
    output = output.replace(/\u6216/g, " or ");
    output = output.replace(/\u4e3a/g, " as ");
    output = output.replace(/\u5728/g, " in ");
    output = output.replace(/\u5230/g, " to ");
    output = output.replace(/\u6309/g, " by ");
    output = output.replace(/\u7528\u4e8e/g, "for ");
    output = output.replace(/\u53ef/g, "can ");
    output = output.replace(/\u8bf7/g, "please ");
    output = output.replace(/\u987b/g, "must ");
    output = output.replace(/\u9700/g, "need ");
    output = output.replace(/\u4e0d/g, "not ");
    output = output.replace(/\u5185/g, "inside ");
    output = output.replace(/\u5916/g, "outside ");
    output = output.replace(/\u4e0a/g, "up ");
    output = output.replace(/\u4e0b/g, "down ");
    output = output.replace(/\u524d/g, "before ");
    output = output.replace(/\u540e/g, "after ");
    output = output.replace(/\u4e2d/g, "in progress ");

    var residualWords = {
      "\u7533\u8bf7": "Application",
      "\u7533\u8bf7\u4eba": "Applicant",
      "\u7533\u8bf7\u5b63": "Application Season",
      "\u7533\u8bf7\u611f\u609f": "Reflection",
      "\u5f55\u53d6": "Decision",
      "\u5f55\u53d6\u7ed3\u679c": "Decision Results",
      "\u5f55\u53d6\u7ed3\u679c\u6574\u7406": "Decision Results Summary",
      "\u6587\u4e66": "Essay",
      "\u6587\u4e66\u7ba1\u7406": "Essay Management",
      "\u6587\u4e66\u8fdb\u5ea6": "Essay Progress",
      "\u63d0\u4ea4": "Submission",
      "\u63d0\u4ea4\u72b6\u6001": "Submission Status",
      "\u8054\u52a8": "Sync",
      "\u7ba1\u7406": "Management",
      "\u72b6\u6001": "Status",
      "\u6e05\u5355": "List",
      "\u5b66\u6821": "School",
      "\u65b9\u5411": "Direction",
      "\u672a\u586b\u5199\u65b9\u5411": "Intended direction not filled",
      "\u6a21\u677f": "Template",
      "\u6a21\u677f\u4e00": "Template 1",
      "\u6a21\u677f\u4e8c": "Template 2",
      "\u6a21\u677f\u4e09": "Template 3",
      "\u7ecf\u5178\u6e05\u723d": "Classic Clean",
      "\u9ad8\u4eae\u6e10\u53d8": "Highlight Gradient",
      "\u6570\u636e\u53ef\u89c6\u5316": "Data Visualization",
      "\u7ed3\u679c": "Results",
      "\u5206\u4eab": "Share",
      "\u5361\u7247": "Card",
      "\u7ed3\u679c\u5206\u4eab\u5361\u7247": "Decision Share Card",
      "\u603b\u7533\u8bf7": "Total Applications",
      "\u5b8c\u6210\u7387": "Completion",
      "\u72b6\u6001\u8bf4\u660e": "Status Legend",
      "\u5f85\u66f4\u65b0": "Pending",
      "\u5df2\u63d0\u4ea4": "Submitted",
      "\u5f85\u63d0\u4ea4": "Pending",
      "\u5df2\u4e0a\u4f20": "Uploaded",
      "\u672a\u4e0a\u4f20": "Not uploaded",
      "\u8986\u76d6": "Covers",
      "\u4efd": "files",
      "\u6240": "schools",
      "\u5929": "days",
      "\u884c": "rows",
      "\u5206": "points",
      "\u9879": "items",
      "\u6761": "items",
      "\u65e5": "Sun",
      "\u4e00": "One",
      "\u4e8c": "Two",
      "\u4e09": "Three",
      "\u56db": "Four",
      "\u4e94": "Five",
      "\u516d": "Six"
    };
    Object.keys(residualWords).sort(function (a, b) {
      return b.length - a.length;
    }).forEach(function (key) {
      output = replaceAll(output, key, residualWords[key]);
    });

    output = output.replace(/[\u4e00-\u9fff]+/g, function (match) {
      if (match.length <= 2) return "item";
      if (match.length <= 5) return "content";
      return "details";
    });
    output = output.replace(/\u3002/g, ".");
    output = output.replace(/\uff0c/g, ", ");
    output = output.replace(/\u3001/g, ", ");
    output = output.replace(/\uff1a/g, ": ");
    output = output.replace(/\uff1b/g, "; ");
    output = output.replace(/\uff01/g, "!");
    output = output.replace(/\uff1f/g, "?");
    output = output.replace(/\u201c|\u201d/g, "\"");
    output = output.replace(/\u2018|\u2019/g, "'");
    output = output.replace(/\u3010/g, "[").replace(/\u3011/g, "]");
    output = output.replace(/\u300a/g, "<").replace(/\u300b/g, ">");
    output = output.replace(/\uff08/g, " (").replace(/\uff09/g, ")");
    output = output.replace(/\s+([,.;:!?])/g, "$1");
    output = output.replace(/([([{])\s+/g, "$1");
    output = output.replace(/\s+([)\]}])/g, "$1");
    output = output.replace(/\s{2,}/g, " ");
    return output.trim();
  }

  function getRuntimePairs() {
    if (runtimePairsCache) return runtimePairsCache;
    var dataPairs = Array.isArray(window.UNIAPPLY_RUNTIME_I18N_PAIRS) ? window.UNIAPPLY_RUNTIME_I18N_PAIRS : [];
    runtimePairsCache = phrasePairs.concat(dataPairs).filter(function (item) {
      return item && item[0] && item[1] && item[0] !== item[1];
    }).sort(function (a, b) {
      return b[0].length - a[0].length;
    });
    return runtimePairsCache;
  }

  function translateWithPairs(value, pairs) {
    var output = value;
    var hadChinese = /[\u4e00-\u9fff]/.test(output);
    pairs.slice().sort(function (a, b) {
      return b[0].length - a[0].length;
    }).forEach(function (item) {
      output = replaceAll(output, item[0], item[1]);
    });
    output = output.replace(/CurrentNone/g, "No");
    output = output.replace(/Current/g, "Current");
    output = output.replace(/None/g, "No");
    output = output.replace(/已Upload/g, "Uploaded");
    output = output.replace(/Upload区/g, "Upload Area");
    output = output.replace(/None文书记录/g, "No essay records");
    output = output.replace(/None提交记录/g, "No submission records");
    output = output.replace(/Apply清单为空，None可标记School/g, "The application list is empty. No schools can be marked");
    output = output.replace(/ApplySchool/g, "application school");
    output = output.replace(/Apply清单/g, "application list");
    output = output.replace(/School简称/g, "School short name");
    output = output.replace(/文书类型/g, "Essay type");
    output = output.replace(/后缀/g, "extension");
    output = output.replace(/文书/g, "Essay");
    output = output.replace(/申请/g, "Application");
    output = output.replace(/提交/g, "Submit");
    output = output.replace(/录取/g, "Decision");
    output = output.replace(/Noessay records/g, "No essay records");
    output = output.replace(/Nosubmission records/g, "No submission records");
    output = output.replace(/No可标记School/g, "No schools can be marked");
    output = output.replace(/No school can be marked/g, "No schools can be marked");
    output = output.replace(/Submitted 0 schools \| Pending 0 schools/g, "Submitted 0 schools | Pending 0 schools");
    output = output.replace(/Uploaded 0 files \| covering 0\/0 schools/g, "Uploaded 0 files | Covers 0/0 schools");
    output = output.replace(/Filtered schools/g, "filtered schools");
    output = output.replace(/\uff1a/g, ": ");
    output = output.replace(/\uff08/g, " (").replace(/\uff09/g, ")");
    output = output.replace(/\s+\|\s+/g, " | ");
    output = output.replace(/\s+\/\s+/g, " / ");
    if (hadChinese) output = stripResidualChinese(output);
    return output;
  }

  function translateImage(element) {
    if (!(element instanceof HTMLImageElement)) return;
    if (!element.classList.contains("stage5SharePreview")) return;
    var src = element.getAttribute("src");
    if (!src || !src.startsWith("data:image/svg+xml")) return;
    if (!imageOriginals.has(element)) imageOriginals.set(element, src);
    if (currentLanguage === "zh") {
      var original = imageOriginals.get(element);
      if (original && element.getAttribute("src") !== original) element.setAttribute("src", original);
      return;
    }
    var originalSrc = imageOriginals.get(element) || src;
    var comma = originalSrc.indexOf(",");
    if (comma < 0) return;
    var prefix = originalSrc.slice(0, comma + 1);
    var body = originalSrc.slice(comma + 1);
    var decoded = "";
    try {
      decoded = prefix.indexOf(";base64,") >= 0 ? atob(body) : decodeURIComponent(body);
    } catch (error) {
      return;
    }
    var translated = translateWithPairs(decoded, getRuntimePairs());
    if (translated === decoded) return;
    try {
      element.setAttribute("src", prefix.indexOf(";base64,") >= 0 ? prefix + btoa(unescape(encodeURIComponent(translated))) : prefix + encodeURIComponent(translated));
    } catch (error) {
      element.setAttribute("src", prefix + encodeURIComponent(translated));
    }
  }

  function rememberAttr(element, attr, value) {
    var map = attrOriginals.get(element);
    if (!map) {
      map = {};
      attrOriginals.set(element, map);
    }
    if (!(attr in map)) map[attr] = value;
  }

  function translateAttribute(element, attr) {
    var current = element.getAttribute(attr);
    if (current === null) return;
    if (currentLanguage === "zh") {
      var originals = attrOriginals.get(element);
      if (originals && originals[attr] !== undefined) element.setAttribute(attr, originals[attr]);
      return;
    }
    rememberAttr(element, attr, current);
    var translated = translateWithPairs(current, placeholderPairs.concat(getRuntimePairs()));
    if (translated !== current) element.setAttribute(attr, translated);
  }

  function shouldIgnore(element) {
    return Boolean(element.closest && element.closest("[data-runtime-i18n]"));
  }

  function translateNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (currentLanguage === "zh") {
        var original = textOriginals.get(node);
        if (original !== undefined) node.nodeValue = original;
        return;
      }
      var current = node.nodeValue || "";
      if (!textOriginals.has(node)) textOriginals.set(node, current);
      var translated = translateWithPairs(current, getRuntimePairs());
      if (translated !== current) node.nodeValue = translated;
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE || shouldIgnore(node)) return;
    translateAttribute(node, "placeholder");
    translateAttribute(node, "title");
    translateAttribute(node, "alt");
    translateImage(node);
    node.childNodes.forEach(translateNode);
  }

  function updateSwitch() {
    var zh = document.querySelector("[data-runtime-i18n='zh']");
    var en = document.querySelector("[data-runtime-i18n='en']");
    if (!zh || !en) return;
    zh.classList.toggle("active", currentLanguage === "zh");
    en.classList.toggle("active", currentLanguage === "en");
  }

  function mountSwitch() {
    var wrap = document.querySelector(".runtimeLanguageSwitch");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "runtimeLanguageSwitch";
      wrap.setAttribute("data-runtime-i18n", "switch");
      wrap.innerHTML = '<button type="button" data-runtime-i18n="zh">&#20013;&#25991;</button><button type="button" data-runtime-i18n="en">English</button>';
      wrap.querySelector("[data-runtime-i18n='zh']").addEventListener("click", function () {
        setLanguage("zh");
      });
      wrap.querySelector("[data-runtime-i18n='en']").addEventListener("click", function () {
        setLanguage("en");
      });
      document.body.appendChild(wrap);
    }

    var host = document.querySelector(".topbarRightCompact") || document.querySelector(".topbarRight");
    if (host && wrap.parentElement !== host) host.appendChild(wrap);
    updateSwitch();
  }

  function applyLanguage() {
    scheduled = false;
    document.documentElement.lang = currentLanguage === "en" ? "en" : "zh-CN";
    translateNode(document.getElementById("root") || document.body);
    mountSwitch();
  }

  function scheduleApply() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(applyLanguage);
  }

  function setLanguage(language) {
    currentLanguage = language;
    localStorage.setItem(STORAGE_KEY, language);
    scheduleApply();
  }

  function start() {
    mountSwitch();
    scheduleApply();
    var observer = new MutationObserver(function () {
      mountSwitch();
      scheduleApply();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
