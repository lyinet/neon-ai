// 内置 7 套中英文博物馆级艺术信纸模板预设（涵盖宣纸、方格稿纸、横线信纸、手写墨笺、羊皮纸、牛皮纸与高定亚麻）

export type TemplateLocale = "zh" | "en";
export type SealStyle = "chinese" | "wax" | "none";
export type OrnamentStyle =
  | "guofeng"
  | "gaozhi"
  | "classic"
  | "parchment"
  | "kraft"
  | "linen"
  | "minimal";

export interface LetterTemplate {
  id: string;
  name: string;
  locale: TemplateLocale;
  category: string;
  description: string;
  builtin: boolean;
  pageBg: string;
  paperBg: string;
  paperTexture: string;
  inkColor: string;
  accentColor: string;
  borderColor: string;
  borderStyle: string;
  fontFamily: string;
  headingFont: string;
  fontSize: string;
  lineHeight: string;
  fontUrl: string;
  sealText: string;
  sealStyle: SealStyle;
  customCss?: string;
  createdAt?: string;
  // 视觉增强可选字段（完全向后兼容旧自定义模板）
  previewSample?: string;
  textureSize?: string;
  ornamentStyle?: OrnamentStyle;
  paperShadow?: string;
}

// 7 套内置高质感艺术信纸模板
export const BUILTIN_TEMPLATES: LetterTemplate[] = [
  {
    id: "cn-guofeng",
    name: "国风宣纸笺",
    locale: "zh",
    category: "中国风 · 艺术行楷",
    description: "温润熟宣肌理、朱红双线乌栏与四角中式回纹，配竖排朱砂阳文方印。",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 18% 12%, rgba(255, 249, 236, 0.72) 0%, transparent 45%), radial-gradient(circle at 82% 88%, rgba(164, 128, 92, 0.28) 0%, transparent 50%), linear-gradient(155deg, #e8dcc8 0%, #d8c7ab 58%, #cbb695 100%)",
    paperBg: "#fcf5e6",
    paperTexture:
      "radial-gradient(circle at 20% 25%, rgba(178, 134, 82, 0.08) 0%, transparent 52%), radial-gradient(circle at 80% 78%, rgba(162, 114, 68, 0.09) 0%, transparent 48%), radial-gradient(rgba(128, 86, 48, 0.055) 1px, transparent 0), linear-gradient(90deg, rgba(168, 56, 48, 0.065) 1px, transparent 1px)",
    textureSize: "100% 100%, 100% 100%, 18px 18px, 60px 100%",
    inkColor: "#2b2017",
    accentColor: "#a63228",
    borderColor: "#b84438",
    borderStyle: "3px double #b84438",
    fontFamily: '"Ma Shan Zheng", "Zhi Mang Xing", "Kaiti SC", "STKaiti", "KaiTi", serif',
    headingFont: '"Zhi Mang Xing", "Ma Shan Zheng", "Kaiti SC", "STKaiti", serif',
    fontSize: "20px",
    lineHeight: "2.15",
    fontUrl:
      "https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=Zhi+Mang+Xing&display=swap",
    sealText: "岁末手札",
    sealStyle: "chinese",
    previewSample: "见字如面",
    ornamentStyle: "guofeng",
    paperShadow:
      "0 30px 70px rgba(56, 36, 18, 0.18), 0 8px 20px rgba(56, 36, 18, 0.09), inset 0 0 60px rgba(180, 140, 88, 0.12)",
    customCss: "",
  },
  {
    id: "cn-gaozhi",
    name: "经典方格稿纸",
    locale: "zh",
    category: "中国风 · 钢笔手稿",
    description: "淡米白稿纸底与精准对齐行高的豆沙青绿方格，带页眉格栏，如伏案长书。",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 15% 15%, rgba(255, 255, 248, 0.65) 0%, transparent 48%), linear-gradient(155deg, #e5ebe2 0%, #d4ddd0 55%, #c6d2c2 100%)",
    paperBg: "#fffdf5",
    // 正文采用真实“一字一格”稿纸单元格排版，底纸仅保留柔和纤维微纹避免双层格线打架
    paperTexture:
      "radial-gradient(rgba(78, 122, 89, 0.045) 1px, transparent 0), linear-gradient(180deg, rgba(255, 255, 248, 0.5), rgba(226, 236, 224, 0.14))",
    textureSize: "16px 16px, 100% 100%",
    inkColor: "#1f2e24",
    accentColor: "#386646",
    borderColor: "#6f9a78",
    borderStyle: "2px solid #6f9a78",
    fontFamily: '"LXGW WenKai", "Kaiti SC", "Long Cang", "STKaiti", serif',
    headingFont: '"LXGW WenKai", "Kaiti SC", "STKaiti", serif',
    fontSize: "17.5px",
    lineHeight: "2.17",
    fontUrl:
      "https://fonts.googleapis.com/css2?family=Long+Cang&family=Noto+Serif+SC:wght@400;600&display=swap",
    sealText: "二〇二六",
    sealStyle: "chinese",
    previewSample: "伏案书怀",
    ornamentStyle: "gaozhi",
    paperShadow:
      "0 26px 60px rgba(34, 52, 38, 0.15), 0 6px 16px rgba(34, 52, 38, 0.08), inset 0 0 36px rgba(108, 148, 118, 0.08)",
    customCss: "",
  },
  {
    id: "cn-classic",
    name: "素雅横线信纸",
    locale: "zh",
    category: "经典书信 · 宋楷",
    description: "象牙白纸面、与字行精准贴合的浅青灰横线与左侧双朱红竖线，素净端方。",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 22% 10%, rgba(255, 253, 248, 0.72) 0%, transparent 45%), linear-gradient(170deg, #f0ebe2 0%, #e1d9cb 60%, #d6ccbc 100%)",
    paperBg: "#fffdf9",
    // 横线由正文容器 (.paper-inner / .letter-body) 按行高严格绘制，底纸仅保留左侧双朱红竖线
    paperTexture:
      "linear-gradient(to right, transparent 44px, rgba(186, 78, 68, 0.28) 44px, rgba(186, 78, 68, 0.28) 45px, transparent 45px, transparent 48px, rgba(186, 78, 68, 0.16) 48px, rgba(186, 78, 68, 0.16) 49px, transparent 49px)",
    textureSize: "100% 100%",
    inkColor: "#26221e",
    accentColor: "#94483a",
    borderColor: "#d8cebe",
    borderStyle: "1px solid #d2c6b4",
    fontFamily: '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif',
    headingFont: '"Noto Serif SC", "Songti SC", "STSong", Georgia, serif',
    fontSize: "17px",
    lineHeight: "2.12",
    fontUrl: "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;600&display=swap",
    sealText: "亲启",
    sealStyle: "chinese",
    previewSample: "展信舒颜",
    ornamentStyle: "classic",
    paperShadow:
      "0 24px 58px rgba(48, 38, 28, 0.13), 0 5px 14px rgba(48, 38, 28, 0.06), inset 0 0 28px rgba(170, 152, 128, 0.07)",
    customCss: "",
  },
  {
    id: "cn-handwriting",
    name: "手写墨笺",
    locale: "zh",
    category: "中文手写体 · 墨韵",
    description: "淡暖灰手揉棉宣肌理、微暗纸边与舒展中文手写笔迹，如深夜案头倾诉。",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 75% 18%, rgba(246, 243, 237, 0.65) 0%, transparent 48%), linear-gradient(155deg, #dfdad0 0%, #cac4b8 55%, #b8b1a3 100%)",
    paperBg: "#f4efe5",
    paperTexture:
      "radial-gradient(circle at 22% 18%, rgba(255, 255, 255, 0.55) 0%, transparent 46%), radial-gradient(circle at 78% 82%, rgba(118, 102, 82, 0.14) 0%, transparent 50%), radial-gradient(rgba(46, 38, 30, 0.05) 1px, transparent 0), linear-gradient(135deg, rgba(255, 252, 245, 0.35), rgba(132, 118, 98, 0.08))",
    textureSize: "100% 100%, 100% 100%, 14px 14px, 100% 100%",
    inkColor: "#1f1d1a",
    accentColor: "#5e4835",
    borderColor: "#b8ae9e",
    borderStyle: "1px solid #afa493",
    fontFamily: '"Long Cang", "Zhi Mang Xing", "Xingkai SC", "Kaiti SC", cursive, serif',
    headingFont: '"Zhi Mang Xing", "Xingkai SC", "Kaiti SC", serif',
    fontSize: "21.5px",
    lineHeight: "2.1",
    fontUrl:
      "https://fonts.googleapis.com/css2?family=Long+Cang&family=Zhi+Mang+Xing&display=swap",
    sealText: "手书",
    sealStyle: "chinese",
    previewSample: "岁寒问安",
    ornamentStyle: "minimal",
    paperShadow:
      "0 28px 64px rgba(34, 28, 22, 0.18), 0 7px 18px rgba(34, 28, 22, 0.09), inset 0 0 54px rgba(108, 96, 80, 0.12)",
    customCss: "",
  },
  {
    id: "en-parchment",
    name: "羊皮纸手札",
    locale: "en",
    category: "Western Classic · Parchment",
    description: "Aged vellum with scorched edges, double gilt-brown borders, script ink & 3D wax seal.",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 48% 18%, rgba(226, 198, 152, 0.6) 0%, transparent 50%), radial-gradient(circle at 80% 85%, rgba(74, 48, 22, 0.38) 0%, transparent 52%), linear-gradient(150deg, #b8986a 0%, #8e6f44 58%, #6d5230 100%)",
    paperBg: "#f2dfB4",
    paperTexture:
      "radial-gradient(circle at 12% 14%, rgba(126, 78, 26, 0.22), transparent 46%), radial-gradient(circle at 88% 16%, rgba(114, 68, 22, 0.2), transparent 44%), radial-gradient(circle at 84% 86%, rgba(104, 58, 18, 0.26), transparent 48%), radial-gradient(circle at 16% 88%, rgba(120, 72, 24, 0.22), transparent 46%), radial-gradient(rgba(96, 62, 24, 0.06) 1px, transparent 0)",
    textureSize: "100% 100%, 100% 100%, 100% 100%, 100% 100%, 16px 16px",
    inkColor: "#332010",
    accentColor: "#85201a",
    borderColor: "#75522b",
    borderStyle: "3px double #75522b",
    fontFamily: '"Dancing Script", "Snell Roundhand", "Zapfino", cursive, serif',
    headingFont: '"Dancing Script", "Cormorant Garamond", "Snell Roundhand", cursive, serif',
    fontSize: "22px",
    lineHeight: "1.9",
    fontUrl:
      "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,400&family=Dancing+Script:wght@400;600&display=swap",
    sealText: "2026",
    sealStyle: "wax",
    previewSample: "Dear 2026",
    ornamentStyle: "parchment",
    paperShadow:
      "0 34px 76px rgba(34, 20, 8, 0.34), 0 9px 22px rgba(34, 20, 8, 0.18), inset 0 0 88px rgba(132, 82, 28, 0.28), inset 0 0 18px rgba(84, 48, 12, 0.2)",
    customCss: "",
  },
  {
    id: "en-kraft",
    name: "复古牛皮纸信笺",
    locale: "en",
    category: "Vintage Kraft · Handwriting",
    description: "Warm fibrous kraft stationery, espresso ink, stitched edge, Caveat penmanship & bronze seal.",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 22% 15%, rgba(164, 130, 96, 0.45) 0%, transparent 48%), linear-gradient(155deg, #6b543f 0%, #4d3b2b 58%, #382a1e 100%)",
    paperBg: "#d8bc94",
    paperTexture:
      "radial-gradient(circle at 18% 24%, rgba(255, 240, 214, 0.28), transparent 45%), radial-gradient(circle at 82% 76%, rgba(88, 56, 26, 0.22), transparent 50%), radial-gradient(rgba(68, 42, 18, 0.11) 1px, transparent 0), repeating-linear-gradient(115deg, rgba(96, 64, 34, 0.03) 0, rgba(96, 64, 34, 0.03) 2px, transparent 2px, transparent 7px)",
    textureSize: "100% 100%, 100% 100%, 12px 12px, 100% 100%",
    inkColor: "#26180d",
    accentColor: "#6d3218",
    borderColor: "#856038",
    borderStyle: "2px dashed #77532e",
    fontFamily: '"Caveat", "Bradley Hand", "Segoe Script", cursive, serif',
    headingFont: '"Caveat", "Bradley Hand", cursive, serif',
    fontSize: "23.5px",
    lineHeight: "1.78",
    fontUrl: "https://fonts.googleapis.com/css2?family=Caveat:wght@400;600;700&display=swap",
    sealText: "POST",
    sealStyle: "wax",
    previewSample: "Notes · 26",
    ornamentStyle: "kraft",
    paperShadow:
      "0 34px 72px rgba(18, 12, 6, 0.42), 0 8px 20px rgba(18, 12, 6, 0.24), inset 0 0 64px rgba(102, 68, 34, 0.22)",
    customCss: "",
  },
  {
    id: "en-linen",
    name: "简约亚麻信纸",
    locale: "en",
    category: "Minimal Linen · Script",
    description: "Tailored cross-woven linen texture, deep navy fountain ink, refined script headings & monogram seal.",
    builtin: true,
    pageBg:
      "radial-gradient(circle at 20% 10%, rgba(255, 255, 255, 0.72) 0%, transparent 46%), linear-gradient(165deg, #e5ebf2 0%, #d1dae5 58%, #c3cfdd 100%)",
    paperBg: "#fbfcfe",
    paperTexture:
      "repeating-linear-gradient(0deg, rgba(36, 58, 92, 0.032) 0, rgba(36, 58, 92, 0.032) 1px, transparent 1px, transparent 5px), repeating-linear-gradient(90deg, rgba(36, 58, 92, 0.032) 0, rgba(36, 58, 92, 0.032) 1px, transparent 1px, transparent 5px), linear-gradient(135deg, rgba(255, 255, 255, 0.6), rgba(188, 204, 224, 0.14))",
    textureSize: "5px 5px, 5px 5px, 100% 100%",
    inkColor: "#1a2842",
    accentColor: "#264677",
    borderColor: "#b4c3d6",
    borderStyle: "1px solid #aebfd4",
    fontFamily: '"Cormorant Garamond", "Palatino Linotype", Georgia, serif',
    headingFont: '"Sacramento", "Snell Roundhand", "Cormorant Garamond", cursive, serif',
    fontSize: "19.5px",
    lineHeight: "1.95",
    fontUrl:
      "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400&family=Sacramento&display=swap",
    sealText: "Y·26",
    sealStyle: "wax",
    previewSample: "With Warmth",
    ornamentStyle: "linen",
    paperShadow:
      "0 28px 66px rgba(28, 44, 68, 0.15), 0 6px 18px rgba(28, 44, 68, 0.08), inset 0 0 36px rgba(176, 194, 218, 0.1)",
    customCss: "",
  },
];
