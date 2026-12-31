// 全站中英文双语模块（window.LetterI18n）
// 零外部依赖，支持 URL 参数、localStorage 持久化、DOM 自动翻译与模板双语元数据映射

(function (globalScope) {
  "use strict";

  var STORAGE_KEY = "year_letter_ui_lang";

  // 7 套内置信纸模板中英双语展示信息
  var TEMPLATE_META = {
    "cn-guofeng": {
      zh: {
        name: "国风宣纸笺",
        badge: "中国风 · 艺术行楷",
        description: "温润熟宣肌理、朱红双线乌栏与四角中式回纹，配竖排朱砂阳文方印。",
      },
      en: {
        name: "Imperial Rice Paper",
        badge: "Chinese Classic · Brush Script",
        description: "Warm Xuan rice paper texture, vermilion double borders, corner motifs, and vertical cinnabar seal.",
      },
    },
    "cn-gaozhi": {
      zh: {
        name: "经典方格稿纸",
        badge: "中国风 · 钢笔手稿",
        description: "淡米白稿纸底与精准对齐行高的豆沙青绿方格，带页眉格栏，如伏案长书。",
      },
      en: {
        name: "Classic Grid Manuscript",
        badge: "Chinese Grid · Fountain Pen",
        description: "Soft cream manuscript sheet with celadon square grids aligned to every line, like a quiet desk draft.",
      },
    },
    "cn-classic": {
      zh: {
        name: "素雅横线信纸",
        badge: "经典书信 · 宋楷",
        description: "象牙白纸面、与字行精准贴合的浅青灰横线与左侧双朱红竖线，素净端方。",
      },
      en: {
        name: "Ivory Ruled Letterhead",
        badge: "Classic Letter · Serif",
        description: "Crisp ivory ruled stationery with line-locked ink rules and slender crimson margin lines.",
      },
    },
    "cn-handwriting": {
      zh: {
        name: "手写墨笺",
        badge: "中文手写体 · 墨韵",
        description: "淡暖灰手揉棉宣肌理、微暗纸边与舒展中文手写笔迹，如深夜案头倾诉。",
      },
      en: {
        name: "Ink Brush Note",
        badge: "Handwritten · Cotton Paper",
        description: "Soft warm-grey cotton paper with deckled edges and flowing calligraphic ink strokes.",
      },
    },
    "en-parchment": {
      zh: {
        name: "羊皮纸手札",
        badge: "欧美古典 · 羊皮纸",
        description: "做旧焦边羊皮纸、古典双线烫棕边框、手写花体与 3D 立体火漆蜡印。",
      },
      en: {
        name: "Aged Parchment Folio",
        badge: "Western Classic · Parchment",
        description: "Aged vellum with scorched edges, double gilt-brown borders, flowing script, and 3D wax seal.",
      },
    },
    "en-kraft": {
      zh: {
        name: "复古牛皮纸信笺",
        badge: "复古牛皮纸 · 手写体",
        description: "温暖纤维牛皮纸肌理、深咖浓缩墨色、缝线边框与自然英文手写笔迹。",
      },
      en: {
        name: "Vintage Kraft Stationery",
        badge: "Vintage Kraft · Handwriting",
        description: "Warm fibrous kraft paper, espresso ink, stitched borders, Caveat handwriting, and bronze seal.",
      },
    },
    "en-linen": {
      zh: {
        name: "简约亚麻信纸",
        badge: "高定亚麻 · 优雅花体",
        description: "微织亚麻纸肌理、深藏青钢笔墨水、精致英文花体标题与极简留白。",
      },
      en: {
        name: "Tailored Linen Letter",
        badge: "Minimal Linen · Script",
        description: "Cross-woven fine linen paper, deep navy fountain ink, refined cursive headings, and monogram seal.",
      },
    },
  };

  // 全站中英双语词典（zh 与 en 键集合 100% 严格对等）
  var DICT = {
    zh: {
      // 应用基础与顶栏
      "app.pageTitle": "2026 岁末来信 · 私人手札工坊",
      "app.brandTitle": "2026 岁末来信",
      "app.brandSub": "私人手札工坊 · AI 记忆档案",
      "app.exitFocus": "退出专注 · ESC",
      "app.statusReady": "就绪",
      "app.statusRunning": "写作中",
      "app.statusDone": "已完成",
      "app.statusError": "异常",

      // 顶栏 6 个导航 Tab 与操作按钮
      "nav.letter": "阅读长信",
      "nav.recap": "一键回顾",
      "nav.imports": "手动导入",
      "nav.archive": "记忆档案",
      "nav.history": "历史信件",
      "nav.integrations": "Skill / MCP",
      "nav.settings": "设置",
      "nav.guide": "引导",
      "nav.guideTitle": "重新打开双语欢迎引导页",
      "nav.newLetter": "生成新长信",
      "nav.langSwitchAria": "界面语言切换",

      // 双语欢迎引导页
      "welcome.badge": "2026 私人 AI 记忆档案 · 本地优先",
      "welcome.title": "见字如面，把这一年写给未来的自己",
      "welcome.subtitle": "只读汇总本机多款 AI 助手的 2026 对话记忆，经 15 项本地隐私脱敏，化作一封有温度、有洞察的岁末长信与艺术手写信纸。",
      "welcome.langHeading": "选择语言与首选信纸风格",
      "welcome.langZhTitle": "简体中文",
      "welcome.langZhDesc": "国风宣纸笺 · 经典方格稿纸 · 素雅横线 · 手写墨笺",
      "welcome.langEnTitle": "English",
      "welcome.langEnDesc": "Aged Parchment · Vintage Kraft · Tailored Linen",
      "welcome.step1Num": "01",
      "welcome.step1Title": "全盘扫描或手动导入",
      "welcome.step1Desc": "自动只读扫描 20+ 本机 AI 工具，豆包/ChatGPT 等加密或云端记录可一键复制引导提示词补全，全程 15 项本地脱敏。",
      "welcome.step2Num": "02",
      "welcome.step2Title": "艺术信纸 · AI 配图 · 零 API Key",
      "welcome.step2Desc": "7 套中英文手写信纸实时切换，支持 AI 制模与专属插画；不懂配 API 也能直接通过 Skill / MCP 借宿主 AI 写作。",
      "welcome.step3Num": "03",
      "welcome.step3Title": "生成并珍藏 2026 定论长信",
      "welcome.step3Desc": "告别工具次数排行榜与周报腔，用 Map-Reduce 贯穿全年项目与生活切片，导出可打印 PDF 信纸并长久归档。",
      "welcome.enterBtn": "进入手札工坊 · 阅读 2026 长信",
      "welcome.integrationsBtn": "零 API Key 接入（Skill / MCP）",
      "welcome.dontShowAgain": "下次打开不再自动显示引导页（随时可点顶栏「引导」重新查看）",
      "welcome.close": "关闭引导",

      // Tab 1：阅读长信工具栏与信纸
      "letter.loadingBadge": "正在展开信笺...",
      "letter.defaultMeta": "2026 年度长信",
      "letter.backLatest": "返回最新信件",
      "letter.langZhChip": "中文信",
      "letter.langEnChip": "EN Letter",
      "letter.langVersionAria": "切换长信语言版本",
      "letter.fontSizeTitle": "字号舒适度",
      "letter.sizeSm": "小",
      "letter.sizeMd": "中",
      "letter.sizeLg": "大",
      "letter.fontModeTitle": "艺术手写体与清晰阅读体切换",
      "letter.modeArt": "手写艺术",
      "letter.modeSerif": "清晰衬线",
      "letter.illustrate": "配图",
      "letter.illustrateTitle": "调用插画生图 AI 为当前长信生成 2 张专属插图",
      "letter.illustrating": "绘图中...",
      "letter.focusMode": "专注读信",
      "letter.focusModeTitle": "进入沉浸专注读信模式",
      "letter.copy": "复制",
      "letter.downloadMd": ".md",
      "letter.printView": "打印版",
      "letter.paperHeadLeft": "2026 · 岁末致信",
      "letter.paperLoading": "正在为你铺开 2026 年的信纸...",
      "letter.paperEmpty": "尚未生成该语言的 2026 年度长信，点击右上角「生成新长信」或通过 Skill / MCP 立刻开始。",
      "letter.sourceLocalZh": "本地定版 · 中文长信",
      "letter.sourceLocalEn": "本地定版 · 英文长信",
      "letter.sourceArchive": "历史归档 #{id}",
      "letter.charCountZh": "约 {count} 字",
      "letter.wordCountEn": "{count} 词",

      // 生成新长信抽屉
      "drawer.title": "撰写新的 2026 年度长信",
      "drawer.subtitle": "自定义信纸、语言、扫描范围与提示词，采用全盘 Map-Reduce 架构深度写作。",
      "drawer.collapse": "收起",
      "drawer.templateLabel": "本次信纸模板",
      "drawer.langLabel": "长信输出语言",
      "drawer.langZhOpt": "中文长信（3000～5000 字）",
      "drawer.langEnOpt": "English Letter（1800～3000 words）",
      "drawer.modelLabel": "写信模型覆盖（可选）",
      "drawer.modelPlaceholder": "留空按「设置」中写作 AI 执行",
      "drawer.rescanCheck": "重新全盘扫描本机 AI 记忆（取消勾选则直接复用现有语料快速重写）",
      "drawer.illustCheck": "写信后自动绘制 2 张专属插图（使用「设置」中的插画生图 AI）",
      "drawer.sourceFilterTitle": "扫描数据源筛选",
      "drawer.pickAll": "全选",
      "drawer.pickCoding": "仅代码工具",
      "drawer.pickChat": "仅对话助手",
      "drawer.pickImport": "仅手动导入",
      "drawer.sourcesLoading": "正在加载数据源清单...",
      "drawer.sourcesEmpty": "暂无已扫描数据源，点击开始将执行首次全盘扫描。",
      "drawer.promptLabel": "写信提示词（已预置 2026 岁末来信默认灵魂，可微调）",
      "drawer.resetPrompt": "恢复默认提示词",
      "drawer.startBtn": "开始全盘扫描并写信",
      "drawer.privacyNote": "全流程本地正则脱敏，完成后自动刷新信纸并归档至 Postgres。",
      "drawer.collabSummary": "不懂配 API？一键借豆包 / WorkBuddy / ChatGPT 免费写信再套信纸排版",
      "drawer.collabDesc": "适合没有配置任何 API Key 的朋友：先点「一键复制全年记忆与写信包」发给豆包、WorkBuddy 或网页版 ChatGPT，等它写完后再粘贴回下方，即可立刻套用所有手写体信纸、方格稿纸、重点高亮与打印版 PDF！",
      "drawer.exportPackBtn": "一键复制全年记忆与写信包",
      "drawer.exportPackHint": "已通过本地 15 项隐私脱敏",
      "drawer.extSourceLabel": "外部写作工具名称",
      "drawer.extSourcePlaceholder": "例如 豆包 / WorkBuddy / Kimi",
      "drawer.importExtBtn": "导入为当前长信并套用信纸排版",
      "drawer.extLetterPlaceholder": "把豆包 / WorkBuddy 写好的 2026 长信正文粘贴到这里...",

      // 进度条与阶段
      "progress.stepExtract": "1. 全盘扫描",
      "progress.stepMapProjects": "2. 项目建档",
      "progress.stepMapMonths": "3. 月度建档",
      "progress.stepReduce": "4. 撰写长信",
      "progress.stepExport": "5. 归档导出",
      "progress.preparing": "准备中...",
      "progress.viewLogs": "查看实时执行日志",
      "progress.elapsed": "已耗时 {sec}s",
      "stage.idle": "空闲",
      "stage.starting": "正在启动任务",
      "stage.extract": "全盘只读扫描与脱敏",
      "stage.map": "记忆建档",
      "stage.map_projects": "项目记忆建档",
      "stage.map_months": "月度记忆建档",
      "stage.map_done": "记忆建档完成",
      "stage.reduce": "撰写 2026 年度长信",
      "stage.reduce_fallback": "自动切换回退模型",
      "stage.illustrate": "绘制专属氛围插图",
      "stage.export": "渲染信纸与归档",
      "stage.save": "写入数据库与报告",
      "stage.done": "生成完成",
      "stage.error": "执行出错",

      // Tab 2：手动导入
      "imports.step1Title": "复制引导提示词",
      "imports.step1Desc": "发给豆包、ChatGPT、Claude 等加密或云端工具",
      "imports.step2Title": "上传或粘贴记忆",
      "imports.step2Desc": "支持拖拽官方 JSON / Markdown / TXT / CSV",
      "imports.step3Title": "重扫并入长信",
      "imports.step3Desc": "自动经 15 项本地脱敏并与本机记录融合",
      "imports.guideTitle": "步骤 01 · 选择加密或云端工具引导提示词",
      "imports.guideSub": "一键复制下方提示词发给对应 AI，再把回复复制回来即可补全本地无法直读的记忆盲区。",
      "imports.previewPrompt": "预览提示词",
      "imports.copyPrompt": "复制提示词",
      "imports.copied": "已复制 ✓",
      "imports.uploadTitle": "步骤 02 · 上传导出文件或粘贴总结内容",
      "imports.dropTitle": "点击选择或拖拽导出文件到此处",
      "imports.dropSub": "支持 .json / .jsonl / .md / .txt / .csv，单文件 ≤ 5 MB",
      "imports.sourceLabel": "来源工具标签",
      "imports.sourcePlaceholder": "例如 Doubao / WorkBuddy / ChatGPT",
      "imports.filenameLabel": "保存文件名（含扩展名）",
      "imports.filenamePlaceholder": "例如 doubao__2026-summary.md",
      "imports.projectLabel": "关联主题或项目（可选）",
      "imports.projectPlaceholder": "留空自动识别",
      "imports.contentLabel": "文件内容（选文件后自动填入，或直接粘贴 Markdown/纯文本）",
      "imports.contentPlaceholder": "粘贴豆包、WorkBuddy、ChatGPT、Claude、Gemini、Kimi 等导出的 2026 年度记忆总结...",
      "imports.saveBtn": "保存到导入目录",
      "imports.saveTip": "保存后回到「阅读长信 → 生成新长信」重新扫描即可合并入信。",
      "imports.listTitle": "已导入记忆文件（imports/）",
      "imports.refresh": "刷新列表",
      "imports.emptyList": "尚未导入外部文件。可从上方复制引导提示词，或直接拖拽 ChatGPT / Claude 导出包上传。",
      "imports.entriesCount": "约 {count} 行/项",
      "imports.delete": "删除",

      // Tab 3：记忆档案
      "archive.kpiSources": "已提取数据源",
      "archive.kpiProjects": "识别真实项目",
      "archive.kpiItems": "去重有效记忆",
      "archive.kpiSpan": "记忆时间跨度",
      "archive.monthsTitle": "2026 月度记忆活跃轨迹",
      "archive.monthsSub": "全年不同月份沉淀下来的有效对话与思考片段分布",
      "archive.refresh": "刷新档案",
      "archive.projectsTitle": "项目记忆脉络与年度记忆卡",
      "archive.projectsSub": "融合全盘项目与 Map 阶段提炼的深度记忆卡片，点击展开细节",
      "archive.searchPlaceholder": "搜索项目名称或关键词...",
      "archive.blindSpotsPrefix": "诚实记忆盲区提示：",
      "archive.sourcesTitle": "已扫描数据源明细",
      "archive.noCorpus": "尚未执行全盘扫描，请先在「阅读长信」中点击「生成新长信」。",
      "archive.noMatchProjects": "没有匹配该关键词的项目。",
      "archive.colSource": "数据源",
      "archive.colCategory": "分类",
      "archive.colStatus": "状态",
      "archive.colSessions": "会话",
      "archive.colItems": "有效条数",
      "archive.colRange": "时间范围",
      "archive.colNote": "说明",
      "archive.catCoding": "代码工具",
      "archive.catChat": "对话助手",
      "archive.catImport": "手动导入",
      "archive.catEncrypted": "加密/云端",
      "archive.statusExtracted": "已提取",
      "archive.statusSupplemented": "已手动补全",
      "archive.statusEncrypted": "加密/需导入",
      "archive.statusEmpty": "空源",
      "archive.itemCount": "{count} 条记忆",
      "archive.whatBuilt": "做了什么",
      "archive.hardProblems": "啃过的难点",
      "archive.characterTraits": "性格与执念",
      "archive.highlights": "鲜活细节",
      "archive.samplePrompts": "代表提问片段",
      "archive.expandDetail": "展开详情",

      // Tab 4：历史信件
      "history.title": "岁末信件档案柜",
      "history.subtitle": "来自 Postgres 的历次 2026 年度长信归档，点击任意信封即可在信纸舞台展开阅读。",
      "history.refresh": "刷新档案",
      "history.empty": "Postgres 中暂无历史信件归档，生成新长信后将自动珍藏于此。",
      "history.openEnvelope": "展信阅读",
      "history.metaLine": "{sources} 源 · {projects} 项目 · {items} 条记忆",

      // Tab 5：Skill / MCP 零门槛集成中心
      "integrations.badgeZeroKey": "零 API Key 方案",
      "integrations.badgeProto": "标准 Agent Skill + MCP 协议",
      "integrations.badgePrivacy": "本机只读 · 15 项本地脱敏",
      "integrations.heroTitle": "免配密钥与中转站，直接借用本机已登录 AI 帮你写年度长信",
      "integrations.heroDesc": "无论你平时用豆包、WorkBuddy、Claude Code、Cursor、Codex、Antigravity 还是 OpenCode，只要安装下方标准 Agent Skill 或接入 MCP Server，即可让当前宿主 AI 自动扫描记忆、标准化导入导出，甚至直接由它执笔撰写并渲染 7 套中英文艺术手写体信纸。",
      "integrations.downloadZip": "下载 Skill 压缩包 (.zip)",
      "integrations.refresh": "刷新状态",
      "integrations.skillTitle": "Agent Skill 本机一键安装（year-in-ai-letter）",
      "integrations.skillSub": "自动探测本机常见 Agent Skill 目录；安装时安全写入 SKILL.md、规范参考与项目路径，不污染其他文件。",
      "integrations.installAll": "一键安装到全部已检测客户端",
      "integrations.detecting": "正在探测本机 Agent Skill 目录...",
      "integrations.statusInstalled": "已安装 ✓",
      "integrations.statusNotInstalled": "未安装",
      "integrations.statusDirMissing": "目录未创建",
      "integrations.installBtn": "安装",
      "integrations.reinstallBtn": "重新安装",
      "integrations.uninstallBtn": "卸载",
      "integrations.promptsTitle": "发给豆包 / WorkBuddy / 通用 Agent 的一键提示词",
      "integrations.promptsSub": "复制即用，让对方的 AI 助手按标准流程完成记忆导出或零 API Key 写信排版。",
      "integrations.mcpTitle": "标准 MCP Server 接入与在线自检（JSON-RPC 2.0 over stdio）",
      "integrations.mcpSub": "支持 WorkBuddy、Claude Desktop、Claude Code、Cursor、Windsurf 与 Codex 原生工具调用。",
      "integrations.mcpUntested": "尚未自检",
      "integrations.mcpTesting": "握手中...",
      "integrations.mcpOk": "握手正常 · {ms}ms · {count} 工具",
      "integrations.mcpFail": "自检失败",
      "integrations.testMcpBtn": "自检 MCP Server 握手",
      "integrations.cfgDesktop": "WorkBuddy / Claude Desktop / Cursor (JSON)",
      "integrations.cfgClaude": "Claude Code CLI",
      "integrations.cfgCodex": "Codex (TOML)",
      "integrations.copyConfig": "复制配置",
      "integrations.loadingConfig": "正在加载 MCP 配置...",
      "integrations.toolsHeading": "已暴露的 6 个标准 MCP 工具能力",
      "integrations.mcpDetailOk": "已连接 {server}（耗时 {ms}ms），可用工具：{tools}",

      // Tab 6：设置（模板工坊 + AI 制模 + 4 角色配置 + 开发者面板）
      "settings.galleryTitle": "信纸模板工坊",
      "settings.gallerySub": "内置 7 套中英文艺术手写体与实体纸张质感模板，支持设为默认或用 AI 现场设计新信纸。",
      "settings.refreshTemplates": "刷新模板",
      "settings.badgeDefault": "当前默认",
      "settings.badgeBuiltin": "内置",
      "settings.badgeCustom": "自定义",
      "settings.previewBtn": "预览",
      "settings.setDefaultBtn": "设为默认",
      "settings.deleteBtn": "删除",
      "settings.magicTitle": "AI 信纸模板魔法工作室",
      "settings.magicSub": "点选灵感胶囊或自由描述你偏爱的纸张、墨色与时代气质，由「制作模板 AI」即时生成并安全清洗。",
      "settings.chip1": "敦煌暗金宣纸",
      "settings.chip2": "京都樱花和纸",
      "settings.chip3": "维多利亚打字机档案",
      "settings.chip4": "极简黑胶暗夜",
      "settings.aiDescLabel": "描述你想要的信纸风格",
      "settings.aiDescPlaceholder": "例如：宋代冷金笺宣纸、莫兰迪青灰手写信纸、巴黎复古咖啡馆手札...",
      "settings.aiLocaleLabel": "适用语言",
      "settings.aiLocaleZh": "中文（含中文艺术手写体）",
      "settings.aiLocaleEn": "English（含英文花体/手写体）",
      "settings.generateTplBtn": "让 AI 生成新模板",
      "settings.generatingTpl": "正在设计信纸...",
      "settings.generateTplHint": "生成后将自动加入上方模板工坊与信纸切换栏。",
      "settings.providersTitle": "多模型 AI Provider 配置",
      "settings.providersSub": "四个角色可自由混搭 Neon AI Gateway、本机已登录 CLI（零配置）、火山方舟豆包、DeepSeek、OpenAI、Anthropic 或任意中转站；密钥以 0600 本地保存，绝不回传明文。",
      "settings.saveAll": "保存全部设置",
      "settings.detectingClis": "正在探测本机可用的零配置 AI CLI...",
      "settings.clisDetected": "本机已检测到零配置 CLI：",
      "settings.clisNone": "未检测到本机已登录 CLI，可使用 Neon AI Gateway 或 API Key。",
      "settings.defaultTemplateLabel": "默认信纸模板",
      "settings.defaultLangLabel": "默认写作语言",
      "settings.defaultLangZh": "中文（zh）",
      "settings.defaultLangEn": "English（en）",
      "settings.fallbackModelLabel": "Neon 主写信超时回退模型",
      "settings.firstTokenTimeoutLabel": "首 token 超时上限（秒，范围 30–600）",
      "settings.enableIllustLabel": "生成长信时默认调用「插画生图 AI」绘制 2 张专属插图（可随时在阅读工具栏手动点击「配图」）",
      "settings.roleWriter": "写作 AI",
      "settings.roleWriterDesc": "负责执笔撰写整封深度年度长信",
      "settings.roleMapper": "记忆建档 AI",
      "settings.roleMapperDesc": "Map 阶段并行提炼项目与月度记忆卡",
      "settings.roleTemplate": "制作模板 AI",
      "settings.roleTemplateDesc": "按描述现场设计定制信纸与配色",
      "settings.roleIllustrator": "插画生图 AI",
      "settings.roleIllustratorDesc": "为长信绘制专属氛围插画",
      "settings.providerLabel": "服务商（Provider）",
      "settings.baseUrlLabel": "Base URL（可选/中转站地址）",
      "settings.apiKeyLabel": "API Key（留空保留原密钥）",
      "settings.modelLabel": "模型 ID",
      "settings.keyConfigured": "已配置密钥：{masked}",
      "settings.keyUnset": "未配置自定义密钥",
      "settings.clearKey": "清空密钥",
      "settings.testConn": "测试连通性",
      "settings.testingConn": "测试中...",
      "settings.connOk": "连通正常 · {ms}ms",
      "settings.connFail": "失败：{err}",
      "settings.relayUrlLabel": "中转站地址（OpenAI 兼容）",
      "settings.relayUrlExample": "例如 https://relay.example.com 或 https://relay.example.com/v1",
      "settings.relayKeyLabel": "中转站 Key（留空保留已保存密钥）",
      "settings.relayTestBtn": "连通性测试",
      "settings.relayFetchBtn": "获取全部模型",
      "settings.relayTesting": "正在测试连通性...",
      "settings.relayFetching": "正在获取全部模型...",
      "settings.relayOk": "连接成功 · 共 {count} 个模型，可在下方搜索选择",
      "settings.relayEmpty": "连接成功，但未返回任何模型",
      "settings.relayFail": "连接失败：{err}",
      "settings.relayBackendDown": "无法连接本机工坊服务：请确认服务仍在运行（端口 3000），然后刷新页面重试",
      "settings.relayPicked": "已填入模型：{id}（保存后生效）",
      "settings.relaySearchLabel": "选择模型（可搜索）",
      "settings.relaySearchPlaceholder": "搜索模型 ID（不区分大小写）",
      "settings.relayCount": "共 {total} 个模型 · 当前显示 {filtered} 个",
      "settings.relayNoMatch": "没有匹配的模型",
      "settings.relayModelsAria": "可用模型列表",
      "settings.devSummary": "开发者调试：Neon AI Gateway 对话测试（/api/chat）与调用日志（/api/logs）",
      "settings.devBadge": "展开调试",
      "settings.chatModelLabel": "测试模型 ID",
      "settings.chatSend": "发送 /api/chat",
      "settings.checkHealth": "检查 /health",
      "settings.refreshLogs": "刷新 /api/logs",
      "settings.chatWaiting": "等待测试...",

      // Toast 与通用提示
      "toast.langSwitched": "已切换为简体中文界面",
      "toast.copied": "已复制到剪贴板",
      "toast.copyFailed": "复制失败，请手动选中复制",
      "toast.downloaded": "已下载 {name}",
      "toast.templateSwitched": "已切换信纸：{name}",
      "toast.templateDefaultSet": "已设为默认模板：{name}",
      "toast.templateCreated": "新模板已生成：{name}",
      "toast.templateDeleted": "模板已删除",
      "toast.settingsSaved": "设置已保存（密钥 0600 本地加密权限）",
      "toast.importSaved": "已保存导入文件：{name}",
      "toast.importDeleted": "已删除导入文件：{name}",
      "toast.skillInstalled": "已安装 Skill 到 {count} 个客户端",
      "toast.skillUninstalled": "已从该客户端卸载 Skill",
      "toast.mcpOk": "MCP Server 握手通过（{count} 个工具，{ms}ms）",
      "toast.reviewStarted": "已启动 2026 年度长信生成任务",
      "toast.reviewDone": "2026 年度长信已生成并自动更新信纸！",
      "toast.illustDone": "已为当前长信绘制 {count} 张专属插图！",
      "toast.packCopied": "全年脱敏记忆与写信包已复制，直接粘贴给豆包 / WorkBuddy 即可！",
      "toast.extLetterImported": "外部长信已导入并套用当前艺术信纸排版！",
      "toast.needContent": "请先填写或粘贴有效内容",
      "toast.needTplDesc": "请先描述你想要的信纸风格",
      "toast.opFailed": "操作失败：{err}",
      "common.loading": "加载中...",
      "common.confirmDelete": "确认删除？",

      // 金句分享海报工坊
      "poster.openBtn": "金句海报",
      "poster.openBtnTitle": "把长信中最动人的金句生成 2x 高清分享海报",
      "poster.modalTitle": "金句分享海报工坊",
      "poster.modalSub": "选择长信金句、画幅比例与信纸质感，一键导出 2x 高清 PNG 分享至小红书、朋友圈或 X。",
      "poster.closeBtn": "关闭",
      "poster.quotesLabel": "精选金句候选（点击一键填入）",
      "poster.quotesEmpty": "暂无自动提取金句，可直接在下方输入任意句子。",
      "poster.customQuoteLabel": "自定义海报金句正文",
      "poster.customQuotePlaceholder": "输入或编辑你想印在信纸海报上的一段话...",
      "poster.ratioLabel": "海报比例",
      "poster.ratioPortrait": "3:4 竖卡（小红书）",
      "poster.ratioSquare": "1:1 复古方卡",
      "poster.ratioLandscape": "16:9 横版封面",
      "poster.skinLabel": "信纸质感皮肤",
      "poster.includeImageLabel": "融合当前长信的 AI 插画",
      "poster.noImageHint": "当前长信尚未生成插画，可先点击工具栏「配图」",
      "poster.authorLabel": "底部署名 / 落款",
      "poster.authorPlaceholder": "例如：摘自我的 2026 年度长信",
      "poster.downloadBtn": "下载高清 PNG (2x)",
      "poster.copyBtn": "复制图片",
      "poster.quoteAction": "制海报",
      "poster.toastDownloaded": "已下载高清金句海报 PNG！",
      "poster.toastCopied": "高清海报图片已复制到剪贴板！",
      "poster.toastCopyFallback": "当前浏览器限制图片剪贴板，请直接点击「下载高清 PNG」",
      "poster.toastRenderFail": "海报渲染失败：{err}",

      // 复古火漆信封拆封仪式
      "envelope.openBtn": "拆封",
      "envelope.openBtnTitle": "重温复古火漆信封拆封仪式",
      "envelope.eyebrow": "岁末亲启 · 私人火漆封缄",
      "envelope.toLine": "致 2026 年认真走过四季的你",
      "envelope.subLine": "这一年的项目、困惑、深夜灵感与温柔提醒，已悉数封存于此。",
      "envelope.tapHint": "轻触火漆印章 · 启封长信",
      "envelope.sealLabel": "封",
      "envelope.skipBtn": "跳过 · ESC",
      "envelope.openingText": "正在启封 2026 岁末手札...",

      // 2027 回信时间胶囊
      "capsule.composerBadge": "致 2027 的回信 · 时间胶囊",
      "capsule.composerTitle": "读完这封信，给一年后的自己写一封回信",
      "capsule.composerSub": "写下此刻的决定、想放下的执念或对 2027 年的约定，用火漆封存在本地与 Postgres，等来年岁末亲启。",
      "capsule.titleLabel": "回信标题（可选）",
      "capsule.titlePlaceholder": "例如：致 2027 冬夜的我",
      "capsule.contentLabel": "回信正文",
      "capsule.contentPlaceholder": "写给 2027 年的自己：这一刻我最想记住什么，最想改掉什么，又希望明年的你已经做到什么...",
      "capsule.moodLabel": "此刻心境标签",
      "capsule.moodCalm": "沉静笃定",
      "capsule.moodGrateful": "心怀感恩",
      "capsule.moodHopeful": "满怀期待",
      "capsule.moodDetermined": "破局重生",
      "capsule.moodReflective": "坦诚自省",
      "capsule.unlockDateLabel": "约定开启日期",
      "capsule.sealBtn": "火漆封存回信",
      "capsule.sealingBtn": "封存中...",
      "capsule.vaultTitle": "2027 回信时间胶囊收藏柜",
      "capsule.vaultSub": "已用火漆封存的未来回信，将在约定开启日如期解锁。",
      "capsule.emptyVault": "尚未封存回信时间胶囊。可在「阅读长信」底部提笔写下致 2027 的第一封回信。",
      "capsule.countdown": "距启封还有 {days} 天（{date}）",
      "capsule.unlocked": "已到启封日 · 可展开重读",
      "capsule.expandBtn": "展信查看",
      "capsule.deleteBtn": "删除",
      "capsule.toastSealed": "回信已用火漆封存，将于 {date} 启封！",
      "capsule.toastDeleted": "已删除该时间胶囊",
      "capsule.toastNeedText": "请至少写下 4 个字的回信内容再封存",

      // 2026 年度灵魂画像与好奇心标本馆
      "portrait.badge": "2026 年度灵魂画像 · 零工具次数统计",
      "portrait.title": "这一年，你长成了什么样的人",
      "portrait.sub": "从全年真实项目与跨界提问中提炼的年度特质原型、关键词云、好奇心标本馆与月度节奏轨迹。",
      "portrait.archetypesTitle": "年度特质原型",
      "portrait.keywordsTitle": "2026 年度关键词云",
      "portrait.keywordsHint": "点击任意关键词，可直接在下方筛选对应项目记忆卡",
      "portrait.cabinetTitle": "跨界好奇心标本馆",
      "portrait.cabinetSub": "那些跳出日常工作、最能体现你生命力与想象力的提问切片",
      "portrait.makePosterBtn": "制成海报",
      "portrait.timelineTitle": "月度情绪与节奏时间轴",
      "portrait.timelineSub": "工作与生活的摇摆、阶段焦点与隐秘张力",
      "portrait.focusLabel": "阶段焦点",
      "portrait.rhythmLabel": "情绪与节奏",
      "portrait.shiftLabel": "工作与生活切换",
      "portrait.tensionLabel": "张力与提醒",
      "portrait.empty": "完成全盘记忆扫描与建档后，将在此呈现你的 2026 年度灵魂画像。",
    },

    en: {
      // App base & header
      "app.pageTitle": "2026 Year-End Letter · Private Stationery Workshop",
      "app.brandTitle": "2026 Year-End Letter",
      "app.brandSub": "Stationery Workshop · AI Memory Archive",
      "app.exitFocus": "Exit Focus · ESC",
      "app.statusReady": "Ready",
      "app.statusRunning": "Writing",
      "app.statusDone": "Done",
      "app.statusError": "Error",

      // Header 6 Tabs & actions
      "nav.letter": "Letter",
      "nav.recap": "Year in AI",
      "nav.imports": "Import",
      "nav.archive": "Archive",
      "nav.history": "History",
      "nav.integrations": "Skill / MCP",
      "nav.settings": "Settings",
      "nav.guide": "Guide",
      "nav.guideTitle": "Reopen Bilingual Welcome Guide",
      "nav.newLetter": "New Letter",
      "nav.langSwitchAria": "Switch interface language",

      // Bilingual Welcome Overlay
      "welcome.badge": "2026 Private AI Memory Archive · Local-First",
      "welcome.title": "A Year Remembered, Written on Paper",
      "welcome.subtitle": "Read-only synthesis of your 2026 conversations across local AI assistants, scrubbed with 15 privacy redaction rules and crafted into a deeply personal letter on art stationery.",
      "welcome.langHeading": "Choose Language & Signature Stationery",
      "welcome.langZhTitle": "简体中文",
      "welcome.langZhDesc": "Imperial Rice Paper · Grid Manuscript · Ruled Ivory · Ink Brush",
      "welcome.langEnTitle": "English",
      "welcome.langEnDesc": "Aged Parchment · Vintage Kraft · Tailored Linen",
      "welcome.step1Num": "01",
      "welcome.step1Title": "Scan Locally or Import Easily",
      "welcome.step1Desc": "Safely scans 20+ local AI tools read-only; supplement encrypted or cloud chats (Doubao, ChatGPT, Claude) via guided prompts with 15-rule local redaction.",
      "welcome.step2Num": "02",
      "welcome.step2Title": "Art Stationery · Illustrations · Zero-Key",
      "welcome.step2Desc": "Switch across 7 handwritten Chinese & Western stationeries, craft custom styles with AI, or let your host AI write directly via Skill / MCP with zero API keys.",
      "welcome.step3Num": "03",
      "welcome.step3Title": "Craft & Keep Your Definitive 2026 Letter",
      "welcome.step3Desc": "No tool leaderboards or cold KPI reports—Map-Reduce weaves your projects, detours, and quiet turning points into a printable keepsake.",
      "welcome.enterBtn": "Enter Workshop & Read 2026 Letter",
      "welcome.integrationsBtn": "Zero-Key Setup (Skill / MCP)",
      "welcome.dontShowAgain": "Don't show automatically next time (reopen anytime via Guide)",
      "welcome.close": "Close guide",

      // Tab 1: Letter toolbar & paper
      "letter.loadingBadge": "Unfolding letter...",
      "letter.defaultMeta": "2026 Year-End Letter",
      "letter.backLatest": "Latest Letter",
      "letter.langZhChip": "中文信",
      "letter.langEnChip": "EN Letter",
      "letter.langVersionAria": "Switch letter language edition",
      "letter.fontSizeTitle": "Reading text size",
      "letter.sizeSm": "S",
      "letter.sizeMd": "M",
      "letter.sizeLg": "L",
      "letter.fontModeTitle": "Toggle handwritten script vs crisp serif",
      "letter.modeArt": "Script",
      "letter.modeSerif": "Serif",
      "letter.illustrate": "Illustrate",
      "letter.illustrateTitle": "Generate 2 bespoke editorial illustrations for the current letter",
      "letter.illustrating": "Painting...",
      "letter.focusMode": "Focus",
      "letter.focusModeTitle": "Enter distraction-free reading mode",
      "letter.copy": "Copy",
      "letter.downloadMd": ".md",
      "letter.printView": "Print",
      "letter.paperHeadLeft": "2026 · Year-End Letter",
      "letter.paperLoading": "Unfolding your 2026 stationery...",
      "letter.paperEmpty": "No 2026 letter in this language yet. Click New Letter above or use Skill / MCP to craft one.",
      "letter.sourceLocalZh": "Local Edition · Chinese Letter",
      "letter.sourceLocalEn": "Local Edition · English Letter",
      "letter.sourceArchive": "Archive #{id}",
      "letter.charCountZh": "~{count} chars",
      "letter.wordCountEn": "{count} words",

      // Generate New Letter drawer
      "drawer.title": "Craft a New 2026 Year-End Letter",
      "drawer.subtitle": "Choose stationery, output language, memory sources, and prompt for a full-year Map-Reduce letter.",
      "drawer.collapse": "Close",
      "drawer.templateLabel": "Stationery Template",
      "drawer.langLabel": "Letter Language",
      "drawer.langZhOpt": "Chinese Letter (3,000-5,000 chars)",
      "drawer.langEnOpt": "English Letter (1,800-3,000 words)",
      "drawer.modelLabel": "Writer Model Override (Optional)",
      "drawer.modelPlaceholder": "Leave blank to use Writer AI in Settings",
      "drawer.rescanCheck": "Rescan all local AI memories (uncheck to reuse existing corpus faster)",
      "drawer.illustCheck": "Auto-paint 2 bespoke illustrations after writing (uses Illustrator AI)",
      "drawer.sourceFilterTitle": "Memory Source Filter",
      "drawer.pickAll": "Select All",
      "drawer.pickCoding": "Coding Only",
      "drawer.pickChat": "Chat Only",
      "drawer.pickImport": "Imports Only",
      "drawer.sourcesLoading": "Loading scanned sources...",
      "drawer.sourcesEmpty": "No sources scanned yet. Starting will run an initial local scan.",
      "drawer.promptLabel": "Writing Prompt (Pre-tuned for 2026 Year-End Letter, editable)",
      "drawer.resetPrompt": "Reset Default Prompt",
      "drawer.startBtn": "Scan & Write Letter",
      "drawer.privacyNote": "All local memories pass 15 privacy redaction checks before writing and archiving.",
      "drawer.collabSummary": "No API Key? Let Doubao / WorkBuddy / ChatGPT write for free & render here",
      "drawer.collabDesc": "No API configuration needed: copy your redacted 2026 Memory & Writing Pack, paste it into Doubao, WorkBuddy, or ChatGPT, then paste the finished letter below to apply handwritten stationery and print-ready PDF styling.",
      "drawer.exportPackBtn": "Copy 2026 Memory & Writing Pack",
      "drawer.exportPackHint": "Protected by 15 local privacy redaction rules",
      "drawer.extSourceLabel": "External AI Tool Name",
      "drawer.extSourcePlaceholder": "e.g., Doubao / WorkBuddy / ChatGPT",
      "drawer.importExtBtn": "Import & Render on Stationery",
      "drawer.extLetterPlaceholder": "Paste the finished 2026 letter from Doubao / WorkBuddy / ChatGPT here...",

      // Progress & stages
      "progress.stepExtract": "1. Scan",
      "progress.stepMapProjects": "2. Projects",
      "progress.stepMapMonths": "3. Months",
      "progress.stepReduce": "4. Write",
      "progress.stepExport": "5. Archive",
      "progress.preparing": "Preparing...",
      "progress.viewLogs": "View live execution logs",
      "progress.elapsed": "Elapsed {sec}s",
      "stage.idle": "Idle",
      "stage.starting": "Starting pipeline",
      "stage.extract": "Scanning & redacting local memories",
      "stage.map": "Building memory dossier",
      "stage.map_projects": "Synthesizing project memory cards",
      "stage.map_months": "Synthesizing monthly timelines",
      "stage.map_done": "Memory dossier ready",
      "stage.reduce": "Writing 2026 Year-End Letter",
      "stage.reduce_fallback": "Switching to fallback model",
      "stage.illustrate": "Painting bespoke illustrations",
      "stage.export": "Rendering stationery & archiving",
      "stage.save": "Saving report & database",
      "stage.done": "Completed",
      "stage.error": "Failed",

      // Tab 2: Manual Import
      "imports.step1Title": "Copy Guide Prompt",
      "imports.step1Desc": "Send to Doubao, ChatGPT, Claude, or cloud assistants",
      "imports.step2Title": "Upload or Paste",
      "imports.step2Desc": "Drop official JSON / Markdown / TXT / CSV files",
      "imports.step3Title": "Merge Into Letter",
      "imports.step3Desc": "Auto-redacted with 15 rules & blended with local logs",
      "imports.guideTitle": "Step 01 · Guided Export Prompts for Cloud & Encrypted Tools",
      "imports.guideSub": "Copy a tailored prompt into any encrypted or cloud AI assistant, then paste its Markdown summary below to close memory blind spots.",
      "imports.previewPrompt": "Preview Prompt",
      "imports.copyPrompt": "Copy Prompt",
      "imports.copied": "Copied ✓",
      "imports.uploadTitle": "Step 02 · Upload Export File or Paste Summary",
      "imports.dropTitle": "Click to choose or drop an export file here",
      "imports.dropSub": "Supports .json / .jsonl / .md / .txt / .csv up to 5 MB",
      "imports.sourceLabel": "Source Label",
      "imports.sourcePlaceholder": "e.g., Doubao / WorkBuddy / ChatGPT",
      "imports.filenameLabel": "Filename (with extension)",
      "imports.filenamePlaceholder": "e.g., doubao__2026-summary.md",
      "imports.projectLabel": "Project or Theme (Optional)",
      "imports.projectPlaceholder": "Leave blank to auto-detect",
      "imports.contentLabel": "File Content (auto-filled on upload, or paste Markdown/text directly)",
      "imports.contentPlaceholder": "Paste your 2026 memory summary exported from Doubao, WorkBuddy, ChatGPT, Claude, Gemini, or Kimi...",
      "imports.saveBtn": "Save to imports/",
      "imports.saveTip": "After saving, return to Letter -> New Letter and rescan to merge into your archive.",
      "imports.listTitle": "Imported Memory Files (imports/)",
      "imports.refresh": "Refresh",
      "imports.emptyList": "No imported files yet. Copy a guided prompt above or drop an official ChatGPT / Claude JSON export.",
      "imports.entriesCount": "~{count} lines/items",
      "imports.delete": "Delete",

      // Tab 3: Memory Archive
      "archive.kpiSources": "Extracted Sources",
      "archive.kpiProjects": "Real Projects",
      "archive.kpiItems": "Unique Memories",
      "archive.kpiSpan": "Date Span",
      "archive.monthsTitle": "2026 Monthly Memory Cadence",
      "archive.monthsSub": "Distribution of meaningful conversations and fragments across the year",
      "archive.refresh": "Refresh Archive",
      "archive.projectsTitle": "Project Threads & Memory Dossier Cards",
      "archive.projectsSub": "Full-year projects blended with Map-stage insight cards—click any card to expand",
      "archive.searchPlaceholder": "Filter projects or keywords...",
      "archive.blindSpotsPrefix": "Honest Memory Blind Spots: ",
      "archive.sourcesTitle": "Scanned Sources Breakdown",
      "archive.noCorpus": "No local scan data yet. Open Letter -> New Letter to run your first scan.",
      "archive.noMatchProjects": "No projects match that filter.",
      "archive.colSource": "Source",
      "archive.colCategory": "Category",
      "archive.colStatus": "Status",
      "archive.colSessions": "Sessions",
      "archive.colItems": "Items",
      "archive.colRange": "Date Range",
      "archive.colNote": "Notes",
      "archive.catCoding": "Coding",
      "archive.catChat": "Chat",
      "archive.catImport": "Import",
      "archive.catEncrypted": "Encrypted",
      "archive.statusExtracted": "Extracted",
      "archive.statusSupplemented": "Imported",
      "archive.statusEncrypted": "Encrypted",
      "archive.statusEmpty": "Empty",
      "archive.itemCount": "{count} memories",
      "archive.whatBuilt": "What Was Built",
      "archive.hardProblems": "Hard Hurdles",
      "archive.characterTraits": "Traits & Persistence",
      "archive.highlights": "Vivid Moments",
      "archive.samplePrompts": "Representative Prompts",
      "archive.expandDetail": "Expand details",

      // Tab 4: Letter History
      "history.title": "Year-End Letter Cabinet",
      "history.subtitle": "Archived 2026 letters stored in Postgres—click any envelope to unfold and read.",
      "history.refresh": "Refresh",
      "history.empty": "No archived letters in Postgres yet. Generated letters are saved here automatically.",
      "history.openEnvelope": "Unfold Letter",
      "history.metaLine": "{sources} sources · {projects} projects · {items} items",

      // Tab 5: Skill / MCP Integration Center
      "integrations.badgeZeroKey": "Zero API Key",
      "integrations.badgeProto": "Standard Agent Skill + MCP",
      "integrations.badgePrivacy": "Read-Only · 15-Rule Local Redaction",
      "integrations.heroTitle": "No API Keys Needed—Let Your Signed-In AI Write & Render Your Letter",
      "integrations.heroDesc": "Whether you use Doubao, WorkBuddy, Claude Code, Cursor, Codex, Antigravity, or OpenCode, install the standard Agent Skill or connect our MCP Server so your host AI can scan memories, import summaries, and render all 7 art stationeries directly.",
      "integrations.downloadZip": "Download Skill Bundle (.zip)",
      "integrations.refresh": "Refresh",
      "integrations.skillTitle": "One-Click Local Agent Skill Installer (year-in-ai-letter)",
      "integrations.skillSub": "Auto-detects local Agent Skill folders and safely writes SKILL.md, schema references, and APP_ROOT without touching other files.",
      "integrations.installAll": "Install to All Detected Clients",
      "integrations.detecting": "Detecting local Agent Skill directories...",
      "integrations.statusInstalled": "Installed ✓",
      "integrations.statusNotInstalled": "Not Installed",
      "integrations.statusDirMissing": "Folder Missing",
      "integrations.installBtn": "Install",
      "integrations.reinstallBtn": "Reinstall",
      "integrations.uninstallBtn": "Uninstall",
      "integrations.promptsTitle": "Ready-to-Use Prompts for Doubao / WorkBuddy / Agents",
      "integrations.promptsSub": "Copy and paste directly to trigger standardized exports or zero-API-key letter crafting.",
      "integrations.mcpTitle": "Standard MCP Server & Live Handshake Check (JSON-RPC 2.0 stdio)",
      "integrations.mcpSub": "Native tool calling for WorkBuddy, Claude Desktop, Claude Code, Cursor, Windsurf, and Codex.",
      "integrations.mcpUntested": "Not Tested",
      "integrations.mcpTesting": "Testing...",
      "integrations.mcpOk": "Healthy · {ms}ms · {count} tools",
      "integrations.mcpFail": "Check Failed",
      "integrations.testMcpBtn": "Test MCP Handshake",
      "integrations.cfgDesktop": "WorkBuddy / Claude Desktop / Cursor (JSON)",
      "integrations.cfgClaude": "Claude Code CLI",
      "integrations.cfgCodex": "Codex (TOML)",
      "integrations.copyConfig": "Copy Config",
      "integrations.loadingConfig": "Loading MCP config...",
      "integrations.toolsHeading": "6 Exposed Standard MCP Tools",
      "integrations.mcpDetailOk": "Connected to {server} ({ms}ms). Available tools: {tools}",

      // Tab 6: Settings
      "settings.galleryTitle": "Stationery Template Gallery",
      "settings.gallerySub": "7 built-in Chinese & Western handwritten stationeries—set your default or design bespoke paper with AI.",
      "settings.refreshTemplates": "Refresh",
      "settings.badgeDefault": "Default",
      "settings.badgeBuiltin": "Built-in",
      "settings.badgeCustom": "Custom",
      "settings.previewBtn": "Preview",
      "settings.setDefaultBtn": "Set Default",
      "settings.deleteBtn": "Delete",
      "settings.magicTitle": "AI Stationery Magic Studio",
      "settings.magicSub": "Pick an inspiration chip or describe paper texture, ink tone, and era—Template AI will craft and sanitize it live.",
      "settings.chip1": "Dunhuang Gilt Rice Paper",
      "settings.chip2": "Kyoto Sakura Washi",
      "settings.chip3": "Victorian Typewriter Dossier",
      "settings.chip4": "Midnight Vinyl Minimal",
      "settings.aiDescLabel": "Describe Your Ideal Stationery",
      "settings.aiDescPlaceholder": "e.g., Song dynasty gold-flecked paper, Parisian cafe notebook, warm terracotta script...",
      "settings.aiLocaleLabel": "Target Language",
      "settings.aiLocaleZh": "Chinese (with Chinese calligraphic fonts)",
      "settings.aiLocaleEn": "English (with English script/handwriting)",
      "settings.generateTplBtn": "Generate New Template",
      "settings.generatingTpl": "Crafting stationery...",
      "settings.generateTplHint": "Newly crafted templates appear immediately in the gallery and reading bar.",
      "settings.providersTitle": "Multi-Provider AI Role Configuration",
      "settings.providersSub": "Mix and match Neon AI Gateway, signed-in local CLIs (zero config), Volcengine Doubao, DeepSeek, OpenAI, Anthropic, or any compatible proxy; keys are stored locally at 0600 and never returned in plaintext.",
      "settings.saveAll": "Save All Settings",
      "settings.detectingClis": "Detecting zero-config local AI CLIs...",
      "settings.clisDetected": "Detected zero-config local CLIs:",
      "settings.clisNone": "No signed-in local CLI detected; use Neon AI Gateway or an API key.",
      "settings.defaultTemplateLabel": "Default Stationery Template",
      "settings.defaultLangLabel": "Default Writing Language",
      "settings.defaultLangZh": "Chinese (zh)",
      "settings.defaultLangEn": "English (en)",
      "settings.fallbackModelLabel": "Neon Writer Fallback Model",
      "settings.firstTokenTimeoutLabel": "First-token timeout cap (sec, 30–600)",
      "settings.enableIllustLabel": "Auto-generate 2 bespoke illustrations when writing (or click Illustrate anytime)",
      "settings.roleWriter": "Writer AI",
      "settings.roleWriterDesc": "Drafts the full-year personal letter",
      "settings.roleMapper": "Mapper AI",
      "settings.roleMapperDesc": "Synthesizes project & monthly memory cards",
      "settings.roleTemplate": "Template AI",
      "settings.roleTemplateDesc": "Crafts custom stationery & palettes on demand",
      "settings.roleIllustrator": "Illustrator AI",
      "settings.roleIllustratorDesc": "Paints bespoke editorial letter illustrations",
      "settings.providerLabel": "Provider",
      "settings.baseUrlLabel": "Base URL (Optional / Proxy)",
      "settings.apiKeyLabel": "API Key (leave blank to keep existing)",
      "settings.modelLabel": "Model ID",
      "settings.keyConfigured": "Key saved: {masked}",
      "settings.keyUnset": "No custom key saved",
      "settings.clearKey": "Clear Key",
      "settings.testConn": "Test Connection",
      "settings.testingConn": "Testing...",
      "settings.connOk": "Connected · {ms}ms",
      "settings.connFail": "Failed: {err}",
      "settings.relayUrlLabel": "Relay URL (OpenAI compatible)",
      "settings.relayUrlExample": "e.g. https://relay.example.com or https://relay.example.com/v1",
      "settings.relayKeyLabel": "Relay Key (leave blank to keep saved key)",
      "settings.relayTestBtn": "Test connection",
      "settings.relayFetchBtn": "Fetch all models",
      "settings.relayTesting": "Testing connection...",
      "settings.relayFetching": "Fetching all models...",
      "settings.relayOk": "Connected · {count} models — search and pick below",
      "settings.relayEmpty": "Connected, but the relay returned no models",
      "settings.relayFail": "Failed: {err}",
      "settings.relayBackendDown": "Cannot reach the local workshop service. Make sure it is still running on port 3000, then reload the page.",
      "settings.relayPicked": "Filled model: {id} (save to apply)",
      "settings.relaySearchLabel": "Choose a model (searchable)",
      "settings.relaySearchPlaceholder": "Search model IDs (case-insensitive)",
      "settings.relayCount": "{filtered} of {total} models shown",
      "settings.relayNoMatch": "No matching models",
      "settings.relayModelsAria": "Available models",
      "settings.devSummary": "Developer Tools: Neon AI Gateway Chat Test (/api/chat) & Logs (/api/logs)",
      "settings.devBadge": "Expand",
      "settings.chatModelLabel": "Test Model ID",
      "settings.chatSend": "Send /api/chat",
      "settings.checkHealth": "Check /health",
      "settings.refreshLogs": "Refresh /api/logs",
      "settings.chatWaiting": "Waiting for test...",

      // Toasts & common
      "toast.langSwitched": "Switched interface to English",
      "toast.copied": "Copied to clipboard",
      "toast.copyFailed": "Copy failed—please select and copy manually",
      "toast.downloaded": "Downloaded {name}",
      "toast.templateSwitched": "Stationery switched: {name}",
      "toast.templateDefaultSet": "Default stationery set: {name}",
      "toast.templateCreated": "New template created: {name}",
      "toast.templateDeleted": "Template deleted",
      "toast.settingsSaved": "Settings saved (keys protected with 0600 permissions)",
      "toast.importSaved": "Saved import file: {name}",
      "toast.importDeleted": "Deleted import file: {name}",
      "toast.skillInstalled": "Installed Skill to {count} client(s)",
      "toast.skillUninstalled": "Uninstalled Skill from client",
      "toast.mcpOk": "MCP handshake passed ({count} tools, {ms}ms)",
      "toast.reviewStarted": "Started 2026 Year-End Letter pipeline",
      "toast.reviewDone": "Your 2026 Year-End Letter is ready!",
      "toast.illustDone": "Painted {count} bespoke illustration(s)!",
      "toast.packCopied": "Redacted 2026 Memory & Writing Pack copied—paste into Doubao / WorkBuddy / ChatGPT!",
      "toast.extLetterImported": "External letter imported and rendered on stationery!",
      "toast.needContent": "Please enter or paste valid content first",
      "toast.needTplDesc": "Please describe the stationery style you want",
      "toast.opFailed": "Action failed: {err}",
      "common.loading": "Loading...",
      "common.confirmDelete": "Confirm delete?",

      // Quote Sharing Poster Studio
      "poster.openBtn": "Poster",
      "poster.openBtnTitle": "Turn resonant quotes from your letter into 2x HD shareable posters",
      "poster.modalTitle": "Quote Poster Studio",
      "poster.modalSub": "Pick a resonant line, canvas ratio, and stationery skin to export a crisp 2x PNG keepsake.",
      "poster.closeBtn": "Close",
      "poster.quotesLabel": "Curated Quotes (Click to Fill)",
      "poster.quotesEmpty": "No auto-extracted quotes yet—type any line directly below.",
      "poster.customQuoteLabel": "Poster Quote Text",
      "poster.customQuotePlaceholder": "Edit or paste a line you want printed on the stationery poster...",
      "poster.ratioLabel": "Aspect Ratio",
      "poster.ratioPortrait": "3:4 Portrait",
      "poster.ratioSquare": "1:1 Square",
      "poster.ratioLandscape": "16:9 Landscape",
      "poster.skinLabel": "Stationery Skin",
      "poster.includeImageLabel": "Blend current letter's AI illustration",
      "poster.noImageHint": "No illustration yet—click Illustrate in the toolbar first",
      "poster.authorLabel": "Footer Signature",
      "poster.authorPlaceholder": "e.g., From My 2026 Year-End Letter",
      "poster.downloadBtn": "Download HD PNG (2x)",
      "poster.copyBtn": "Copy Image",
      "poster.quoteAction": "Poster",
      "poster.toastDownloaded": "HD quote poster PNG downloaded!",
      "poster.toastCopied": "HD poster image copied to clipboard!",
      "poster.toastCopyFallback": "Clipboard image write is restricted here—click Download HD PNG instead",
      "poster.toastRenderFail": "Failed to render poster: {err}",

      // Vintage Wax-Seal Envelope Unsealing Ritual
      "envelope.openBtn": "Envelope",
      "envelope.openBtnTitle": "Replay the vintage wax-seal envelope unsealing ritual",
      "envelope.eyebrow": "Personal & Confidential · Wax Sealed",
      "envelope.toLine": "To You, Who Walked Through All Four Seasons of 2026",
      "envelope.subLine": "Your projects, late-night questions, quiet doubts, and honest reminders—sealed inside.",
      "envelope.tapHint": "Tap the Wax Seal · Unseal Letter",
      "envelope.sealLabel": "2026",
      "envelope.skipBtn": "Skip · ESC",
      "envelope.openingText": "Unsealing your 2026 Year-End Letter...",

      // 2027 Reply Time Capsule
      "capsule.composerBadge": "Reply to 2027 · Time Capsule",
      "capsule.composerTitle": "Write a Reply to Yourself One Year From Now",
      "capsule.composerSub": "Capture today's promise, what you want to let go of, or a note for 2027—sealed locally & synced to Postgres until unlock day.",
      "capsule.titleLabel": "Reply Title (Optional)",
      "capsule.titlePlaceholder": "e.g., To Myself on a Winter Night in 2027",
      "capsule.contentLabel": "Message to Future You",
      "capsule.contentPlaceholder": "Dear 2027 me: what do I want to remember from right now, what habit am I leaving behind, and what do I hope we've built...",
      "capsule.moodLabel": "Current Mood Tag",
      "capsule.moodCalm": "Grounded",
      "capsule.moodGrateful": "Grateful",
      "capsule.moodHopeful": "Hopeful",
      "capsule.moodDetermined": "Determined",
      "capsule.moodReflective": "Reflective",
      "capsule.unlockDateLabel": "Unlock Date",
      "capsule.sealBtn": "Seal for 2027",
      "capsule.sealingBtn": "Sealing...",
      "capsule.vaultTitle": "2027 Time Capsule Vault",
      "capsule.vaultSub": "Wax-sealed replies waiting quietly for their unlock date.",
      "capsule.emptyVault": "No sealed time capsules yet. Scroll to the end of your 2026 letter to write your first reply to 2027.",
      "capsule.countdown": "{days} days until unlock ({date})",
      "capsule.unlocked": "Unlocked · Ready to Revisit",
      "capsule.expandBtn": "Unfold",
      "capsule.deleteBtn": "Delete",
      "capsule.toastSealed": "Time capsule wax-sealed for {date}!",
      "capsule.toastDeleted": "Time capsule deleted",
      "capsule.toastNeedText": "Write at least 4 characters before sealing your capsule",

      // 2026 Soul Portrait & Curiosity Cabinet
      "portrait.badge": "2026 Soul Portrait · Zero Tool Leaderboards",
      "portrait.title": "Who You Became Across 2026",
      "portrait.sub": "Archetype cards, interactive keyword cloud, curiosity cabinet, and monthly cadence distilled from your real year.",
      "portrait.archetypesTitle": "Year Archetypes",
      "portrait.keywordsTitle": "2026 Keyword Cloud",
      "portrait.keywordsHint": "Click any keyword to filter project memory cards below",
      "portrait.cabinetTitle": "Curiosity Cabinet",
      "portrait.cabinetSub": "Cross-domain questions and creative detours that reveal your brightest curiosity",
      "portrait.makePosterBtn": "Make Poster",
      "portrait.timelineTitle": "Monthly Cadence & Rhythm Timeline",
      "portrait.timelineSub": "How focus, energy, work-life shifts, and inner tensions evolved month by month",
      "portrait.focusLabel": "Focus Themes",
      "portrait.rhythmLabel": "Mood & Rhythm",
      "portrait.shiftLabel": "Work-Life Shift",
      "portrait.tensionLabel": "Tensions & Notes",
      "portrait.empty": "Run a full memory scan and dossier build to unlock your 2026 Soul Portrait.",
    },
  };

  var listeners = [];

  // Older workshop strings still fall back to the Chinese dictionary.
  DICT["zh-TW"] = Object.assign({}, DICT.zh, {
    "app.pageTitle": "2026 歲末來信 · 私人手札工坊",
    "app.brandTitle": "2026 歲末來信",
    "app.brandSub": "私人手札工坊 · AI 記憶檔案",
    "app.statusReady": "就緒",
    "nav.letter": "閱讀長信",
    "nav.recap": "一鍵回顧",
    "nav.imports": "手動匯入",
    "nav.archive": "記憶檔案",
    "nav.history": "歷史信件",
    "nav.settings": "設定",
    "nav.guide": "引導",
    "nav.newLetter": "產生新長信",
    "nav.langSwitchAria": "切換介面語言",
    "settings.relayUrlLabel": "中轉站網址（OpenAI 相容）",
    "settings.relayUrlExample": "例如 https://relay.example.com 或 https://relay.example.com/v1",
    "settings.relayKeyLabel": "中轉站 Key（留空保留已儲存金鑰）",
    "settings.relayTestBtn": "連線性測試",
    "settings.relayFetchBtn": "取得全部模型",
    "settings.relayTesting": "正在測試連線性...",
    "settings.relayFetching": "正在取得全部模型...",
    "settings.relayOk": "連線成功 · 共 {count} 個模型，可在下方搜尋選擇",
    "settings.relayEmpty": "連線成功，但未回傳任何模型",
    "settings.relayFail": "連線失敗：{err}",
    "settings.relayBackendDown": "無法連線本機工坊服務：請確認服務仍在執行（連接埠 3000），然後重新整理頁面再試",
    "settings.relayPicked": "已填入模型：{id}（儲存後生效）",
    "settings.relaySearchLabel": "選擇模型（可搜尋）",
    "settings.relaySearchPlaceholder": "搜尋模型 ID（不分大小寫）",
    "settings.relayCount": "共 {total} 個模型 · 目前顯示 {filtered} 個",
    "settings.relayNoMatch": "沒有符合的模型",
    "settings.relayModelsAria": "可用模型列表",
    "settings.firstTokenTimeoutLabel": "首 token 逾時上限（秒，範圍 30–600）"
  });

  var voiceText = {
    saveProviders: ["Save provider settings", "保存模型服务设置", "儲存模型服務設定"],
    title: ["Recap voice", "回顾语音模型", "回顧語音模型"],
    intro: ["Choose one narrator and how the recap plays. The default is silent with captions only; narration falls back to expanded on-screen text if unavailable.", "选择播报音源和回顾播放方式。默认静音仅显示字幕；人声不可用时自动改用完整画面文字。", "選擇播報音源和回顧播放方式。預設靜音僅顯示字幕；人聲不可用時自動改用完整畫面文字。"],
    mode: ["Recap narration mode", "回顾配音模式", "回顧配音模式"],
    modeSilent: ["Silent · captions only (default)", "静音（仅字幕，默认）", "靜音（僅字幕，預設）"],
    modeVoice: ["Local voice narration · with soft background music", "本地人声旁白 · 配轻柔背景音乐", "本機人聲旁白 · 配輕柔背景音樂"],
    modeMusic: ["Background music only · no voice, expanded on-screen text", "仅背景音乐 · 无人声，画面文字更完整", "僅背景音樂 · 無人聲，畫面文字更完整"],
    save: ["Save voice", "保存语音设置", "儲存語音設定"],
    browser: ["Local browser speech", "浏览器本地语音", "瀏覽器本機語音"],
    download: ["Download", "下载", "下載"],
    retry: ["Retry", "重试", "重試"],
    downloadSource: ["Model download source", "模型下载源", "模型下載來源"],
    sourceOfficial: ["Official · huggingface.co (default)", "官方源 · huggingface.co（默认）", "官方來源 · huggingface.co（預設）"],
    sourceMirror: ["Mirror · hf-mirror.com (optional)", "镜像源 · hf-mirror.com（可选）", "鏡像來源 · hf-mirror.com（可選）"],
    repository: ["Model source", "模型来源", "模型來源"],
    repoHint: ["Hugging Face repository ID · defaults to official bgub/pokka", "Hugging Face 仓库 ID · 默认官方 bgub/pokka", "Hugging Face 儲存庫 ID · 預設官方 bgub/pokka"],
    requiredRepo: ["Hugging Face repository ID · defaults to official neuphonic/neutts-mini-1 (compatible export can override)", "Hugging Face 仓库 ID · 默认官方 neuphonic/neutts-mini-1（可填写兼容导出仓库覆盖）", "Hugging Face 儲存庫 ID · 預設官方 neuphonic/neutts-mini-1（可填寫相容匯出儲存庫覆蓋）"],
    paused: ["Download interrupted", "下载中断", "下載中斷"],
    resume: ["Resume", "继续下载", "繼續下載"],
    missing: ["Not downloaded", "未下载", "未下載"],
    downloading: ["Downloading", "下载中", "下載中"],
    installed: ["Downloaded", "已下载", "已下載"],
    failed: ["Download failed. Check the repository and format.", "下载失败，请核对仓库和格式。", "下載失敗，請核對儲存庫和格式。"],
    unknown: ["Enter a trusted repository ID to download.", "请填写可信仓库 ID 后下载。", "請填寫可信儲存庫 ID 後下載。"],
    runtime: ["Both models download from the official Hugging Face source by default (Pokka Mini: bgub/pokka; NeuTTS Mini 1: neuphonic/neutts-mini-1); the optional mirror source can be switched above. For local narration, install a compatible runtime in the app’s Python environment with python -m pip install pokka-tts. Piper exports use piper-tts. The official NeuTTS Mini 1 repository requires Hugging Face authorization and uses GGUF files, so use a trusted compatible export under Model source for local narration.", "两个模型默认从 Hugging Face 官方源下载（Pokka Mini：bgub/pokka；NeuTTS Mini 1：neuphonic/neutts-mini-1），也可在上方切换可选镜像源。请在应用的 Python 环境运行 python -m pip install pokka-tts 安装兼容运行时。Piper 导出包使用 piper-tts。NeuTTS Mini 1 官方仓库需在 Hugging Face 授权且为 GGUF 格式，本地播报请在模型来源填写可信的兼容导出仓库。", "兩個模型預設從 Hugging Face 官方來源下載（Pokka Mini：bgub/pokka；NeuTTS Mini 1：neuphonic/neutts-mini-1），也可在上方切換可選鏡像來源。請在應用程式的 Python 環境執行 python -m pip install pokka-tts 安裝相容執行環境。Piper 匯出套件使用 piper-tts。NeuTTS Mini 1 官方儲存庫需在 Hugging Face 授權且為 GGUF 格式，本機播報請在模型來源填寫可信的相容匯出儲存庫。"],
    custom: ["Custom TTS · OpenAI compatible", "第三方自定义 TTS · 兼容 OpenAI", "第三方自訂 TTS · 相容 OpenAI"],
    name: ["Name", "名称", "名稱"],
    endpoint: ["Endpoint · HTTPS or localhost", "接口地址 · HTTPS 或本机地址", "介面網址 · HTTPS 或本機位址"],
    secret: ["API key · stored on this device only", "密钥 · 仅保存在本机", "金鑰 · 僅儲存在本機"],
    savedKey: ["Saved · leave blank to keep", "已保存 · 留空保留", "已儲存 · 留空保留"],
    clear: ["Remove saved key", "删除已保存的密钥", "刪除已儲存的金鑰"],
    voiceId: ["Voice ID", "音色 ID", "音色 ID"],
    privacy: ["Local models work offline after download. If you choose a third party and confirm in the preview, the service receives narration text and the key for authentication. Audio stays in memory.", "本地模型下载后可离线播报。选择第三方并在预览中确认后，旁白文本和用于认证的密钥会发往该服务。音频只保留在内存中。", "本機模型下載後可離線播報。選擇第三方並在預覽中確認後，旁白文字和用於驗證的金鑰會傳送給該服務。音訊只保留在記憶體中。"],
    saved: ["Voice saved. Reopen Year in AI to use it.", "语音设置已保存，重新打开回顾即可使用。", "語音設定已儲存，重新開啟回顧即可使用。"],
    error: ["Could not save. Check the fields. If the endpoint changed, replace or remove the saved key.", "保存失败，请核对填写内容。更换地址时请重新输入或删除原密钥。", "儲存失敗，請核對欄位。變更網址時請重新輸入或刪除原金鑰。"],
    unavailable: ["Voice settings unavailable. Reload the local app to retry.", "语音设置不可用，请刷新本机应用重试。", "語音設定無法使用，請重新整理本機應用程式再試。"]
  };
  Object.keys(voiceText).forEach(function (key) {
    ["en", "zh", "zh-TW"].forEach(function (lang, index) {
      DICT[lang]["voice." + key] = voiceText[key][index];
    });
  });

  function normalizeLang(raw) {
    if (!raw) return null;
    var s = String(raw).trim().toLowerCase();
    if (/^zh[-_](tw|hk|mo|hant)\b/.test(s)) return "zh-TW";
    if (s === "en" || s.indexOf("en-") === 0 || s.indexOf("en_") === 0) return "en";
    if (s === "zh" || s.indexOf("zh-") === 0 || s.indexOf("zh_") === 0) return "zh";
    return null;
  }

  function readUrlLang() {
    try {
      if (typeof window !== "undefined" && window.location && window.location.search) {
        var params = new URLSearchParams(window.location.search);
        return normalizeLang(params.get("lang"));
      }
    } catch (_e) {
      // 忽略异常
    }
    return null;
  }

  function readStoredLang() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return normalizeLang(window.localStorage.getItem(STORAGE_KEY));
      }
    } catch (_e) {
      // 忽略无痕模式或存储受限
    }
    return null;
  }

  var currentLang = readUrlLang() || readStoredLang() || "en";

  function getLang() {
    return currentLang;
  }

  function t(key, vars) {
    var table = DICT[currentLang] || DICT.zh;
    var text = Object.prototype.hasOwnProperty.call(table, key)
      ? table[key]
      : Object.prototype.hasOwnProperty.call(DICT.zh, key)
        ? DICT.zh[key]
        : String(key || "");
    if (vars && typeof vars === "object") {
      text = text.replace(/\{([a-zA-Z0-9_]+)\}/g, function (match, name) {
        return Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match;
      });
    }
    return text;
  }

  function applyDomTranslations(root) {
    if (typeof document === "undefined") return;
    var scope = root || document;
    var nodes;

    nodes = scope.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      var key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    }

    nodes = scope.querySelectorAll("[data-i18n-html]");
    for (var j = 0; j < nodes.length; j += 1) {
      var hel = nodes[j];
      var hkey = hel.getAttribute("data-i18n-html");
      if (hkey) hel.innerHTML = t(hkey);
    }

    nodes = scope.querySelectorAll("[data-i18n-placeholder]");
    for (var k = 0; k < nodes.length; k += 1) {
      var pel = nodes[k];
      var pkey = pel.getAttribute("data-i18n-placeholder");
      if (pkey) pel.setAttribute("placeholder", t(pkey));
    }

    nodes = scope.querySelectorAll("[data-i18n-title]");
    for (var m = 0; m < nodes.length; m += 1) {
      var tel = nodes[m];
      var tkey = tel.getAttribute("data-i18n-title");
      if (tkey) tel.setAttribute("title", t(tkey));
    }

    nodes = scope.querySelectorAll("[data-i18n-aria]");
    for (var n = 0; n < nodes.length; n += 1) {
      var ael = nodes[n];
      var akey = ael.getAttribute("data-i18n-aria");
      if (akey) ael.setAttribute("aria-label", t(akey));
    }
  }

  function syncDocumentMeta() {
    if (typeof document === "undefined") return;
    if (document.documentElement) {
      document.documentElement.lang = currentLang === "zh" ? "zh-CN" : currentLang;
      document.documentElement.setAttribute("data-ui-lang", currentLang);
    }
    document.title = t("app.pageTitle");
  }

  function setLang(nextLang) {
    var normalized = normalizeLang(nextLang) || "en";
    currentLang = normalized;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, currentLang);
      }
    } catch (_e) {
      // 忽略存储受限
    }
    syncDocumentMeta();
    applyDomTranslations();
    var snapshot = listeners.slice();
    for (var i = 0; i < snapshot.length; i += 1) {
      try {
        snapshot[i](currentLang);
      } catch (_err) {
        // 避免单个监听者阻断其他更新
      }
    }
  }

  function onChange(fn) {
    if (typeof fn !== "function") {
      return function () {};
    }
    listeners.push(fn);
    return function unsubscribe() {
      var idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }

  function getTemplateMeta(tpl) {
    if (!tpl || typeof tpl !== "object") {
      return { name: "", description: "", badge: "" };
    }
    var preset = tpl.id && TEMPLATE_META[tpl.id];
    var templateLang = currentLang === "zh-TW" ? "zh" : currentLang;
    if (preset && preset[templateLang]) {
      return {
        name: preset[templateLang].name,
        description: preset[templateLang].description,
        badge: preset[templateLang].badge,
      };
    }
    var fallbackBadge = tpl.category || (currentLang === "en" ? "Custom Stationery" : "自定义信纸");
    return {
      name: String(tpl.name || tpl.id || ""),
      description: String(tpl.description || ""),
      badge: String(fallbackBadge),
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    DICT: DICT,
    TEMPLATE_META: TEMPLATE_META,
    getLang: getLang,
    setLang: setLang,
    t: t,
    applyDomTranslations: applyDomTranslations,
    onChange: onChange,
    getTemplateMeta: getTemplateMeta,
  };

  if (typeof window !== "undefined") {
    window.LetterI18n = api;
    // DOM 就绪时自动同步文档语言与标题
    if (typeof document !== "undefined") {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", function () {
          syncDocumentMeta();
          applyDomTranslations();
        });
      } else {
        syncDocumentMeta();
      }
    }
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
