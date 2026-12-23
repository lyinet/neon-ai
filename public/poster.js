// 2x 高清金句分享海报 Canvas 引擎（window.LetterPoster）
// 零外部依赖，支持 7 套内置信纸皮肤、3 种社交比例、中英文智能折行与长信插画融合

(function (globalScope) {
  "use strict";

  var RATIOS = {
    portrait: { width: 1080, height: 1440, labelZh: "3:4 小红书 / 朋友圈", labelEn: "3:4 Portrait Card" },
    square: { width: 1080, height: 1080, labelZh: "1:1 复古方卡", labelEn: "1:1 Square Keepsake" },
    landscape: { width: 1600, height: 900, labelZh: "16:9 横版封面", labelEn: "16:9 Landscape Cover" },
  };

  // 7 套内置信纸皮肤配色与纹理风格
  var SKINS = {
    "cn-guofeng": {
      kind: "guofeng",
      bgTop: "#f9f1df",
      bgBottom: "#f1e3c4",
      ink: "#2f241c",
      muted: "#7c6751",
      accent: "#a8422b",
      border: "#b8563c",
      sealStyle: "chinese",
      sealText: "岁末",
      fontZh: '"Kaiti SC", "STKaiti", "Songti SC", "PingFang SC", serif',
      fontEn: 'Georgia, "Times New Roman", serif',
      titleZh: "2026 · 岁末致信",
      titleEn: "2026 · Imperial Letter",
    },
    "cn-gaozhi": {
      kind: "gaozhi",
      bgTop: "#fcfaf2",
      bgBottom: "#f6f2e3",
      ink: "#2b2923",
      muted: "#6d7465",
      accent: "#5b7f62",
      border: "#7ba082",
      sealStyle: "chinese",
      sealText: "手稿",
      fontZh: '"Kaiti SC", "STKaiti", "Songti SC", serif',
      fontEn: 'Georgia, serif',
      titleZh: "2026 · 方格手稿",
      titleEn: "2026 · Grid Manuscript",
    },
    "cn-classic": {
      kind: "classic",
      bgTop: "#fffdf9",
      bgBottom: "#f7f3eb",
      ink: "#262626",
      muted: "#76726b",
      accent: "#a63d2d",
      border: "#d5cec2",
      sealStyle: "chinese",
      sealText: "见字",
      fontZh: '"Songti SC", "STSong", "Noto Serif SC", serif',
      fontEn: 'Georgia, "Times New Roman", serif',
      titleZh: "2026 · 素雅书信",
      titleEn: "2026 · Ivory Letter",
    },
    "cn-handwriting": {
      kind: "handwriting",
      bgTop: "#f1eee8",
      bgBottom: "#e5e0d7",
      ink: "#22211e",
      muted: "#6b665d",
      accent: "#7a3e2e",
      border: "#c4bcb0",
      sealStyle: "chinese",
      sealText: "墨笺",
      fontZh: '"Xingkai SC", "Kaiti SC", "STKaiti", serif',
      fontEn: 'Georgia, serif',
      titleZh: "2026 · 手写墨笺",
      titleEn: "2026 · Ink Brush Note",
    },
    "en-parchment": {
      kind: "parchment",
      bgTop: "#f3e5c3",
      bgBottom: "#e2cb9c",
      ink: "#3a2819",
      muted: "#74583c",
      accent: "#8f3224",
      border: "#8d6b43",
      sealStyle: "wax",
      sealText: "2026",
      fontZh: '"Songti SC", "Kaiti SC", serif',
      fontEn: '"Cormorant Garamond", Georgia, "Times New Roman", serif',
      titleZh: "2026 · 羊皮纸手札",
      titleEn: "2026 · Year-End Folio",
    },
    "en-kraft": {
      kind: "kraft",
      bgTop: "#d9bc94",
      bgBottom: "#c8a477",
      ink: "#2f1f14",
      muted: "#5f4531",
      accent: "#7a301e",
      border: "#6e4e35",
      sealStyle: "wax",
      sealText: "26",
      fontZh: '"Kaiti SC", "PingFang SC", serif',
      fontEn: 'Georgia, "Palatino Linotype", serif',
      titleZh: "2026 · 牛皮纸信笺",
      titleEn: "2026 · Kraft Keepsake",
    },
    "en-linen": {
      kind: "linen",
      bgTop: "#f7f6f2",
      bgBottom: "#eceae2",
      ink: "#1c2d42",
      muted: "#5d6c7e",
      accent: "#234066",
      border: "#b8c0cb",
      sealStyle: "wax",
      sealText: "26",
      fontZh: '"Songti SC", "PingFang SC", serif',
      fontEn: '"Cormorant Garamond", "Palatino Linotype", Georgia, serif',
      titleZh: "2026 · 简约亚麻信纸",
      titleEn: "2026 · Tailored Linen",
    },
  };

  function stripMarkdown(raw) {
    return String(raw || "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s*/gm, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function isLikelyCjk(text) {
    var m = String(text || "").match(/[\u4e00-\u9fff]/g);
    return !!(m && m.length >= 6);
  }

  // 从长信 Markdown 智能提取最多 10 条高观赏性金句（优先 > 引用、含 **加粗** 句、精选段首句）
  function extractQuotes(markdown, lang) {
    var md = String(markdown || "").trim();
    if (!md) return [];
    var isEn = lang === "en" || (!lang && !isLikelyCjk(md));
    var minLen = isEn ? 28 : 14;
    var maxLen = isEn ? 240 : 120;

    var candidates = [];
    var seen = Object.create(null);

    function pushCandidate(raw, score) {
      var text = stripMarkdown(raw);
      if (!text || text.length < minLen) return;
      if (/^(dear\s|亲爱的|此致|敬礼|sincerely|yours|warmly)/i.test(text)) return;
      if (text.length > maxLen) {
        var cut = isEn
          ? text.slice(0, maxLen).replace(/\s+\S*$/, "")
          : text.slice(0, maxLen);
        text = cut.replace(/[，,、；;：:\s]+$/, "") + "…";
      }
      var norm = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").slice(0, 64);
      if (!norm || seen[norm]) return;
      seen[norm] = true;
      candidates.push({ text: text, score: score });
    }

    var lines = md.split(/\r?\n/);
    // 1. 提取 > blockquote 金句（最高优先级）
    var quoteBuf = [];
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].trim();
      if (line.indexOf(">") === 0) {
        quoteBuf.push(line.replace(/^>\s*/, ""));
      } else {
        if (quoteBuf.length) {
          pushCandidate(quoteBuf.join(" "), 100);
          quoteBuf = [];
        }
      }
    }
    if (quoteBuf.length) pushCandidate(quoteBuf.join(" "), 100);

    // 2. 提取包含 **加粗** 洞察的精彩句子
    var paragraphs = md.split(/\n{2,}/);
    for (var p = 0; p < paragraphs.length; p += 1) {
      var para = paragraphs[p].trim();
      if (!para || para.indexOf("#") === 0 || para.indexOf("![") === 0 || para.indexOf(">") === 0) continue;
      if (/\*\*[^*]{4,}\*\*/.test(para)) {
        var sents = para.split(/(?<=[。！？.!?])\s+/);
        for (var s = 0; s < sents.length; s += 1) {
          if (/\*\*[^*]{4,}\*\*/.test(sents[s])) {
            pushCandidate(sents[s], 85 - Math.min(20, Math.abs(sents[s].length - (isEn ? 110 : 52)) / 6));
          }
        }
      }
    }

    // 3. 补充动人段落的首句/收束句
    for (var q = 0; q < paragraphs.length && candidates.length < 18; q += 1) {
      var rawP = paragraphs[q].trim();
      if (!rawP || rawP.indexOf("#") === 0 || rawP.indexOf("![") === 0 || rawP.indexOf("---") === 0) continue;
      var sentences = rawP.split(/(?<=[。！？.!?])\s*/);
      if (sentences.length > 0 && sentences[0]) {
        var ideal = isEn ? 105 : 46;
        var cleanLen = stripMarkdown(sentences[0]).length;
        var distPenalty = Math.min(35, Math.abs(cleanLen - ideal) / 4);
        pushCandidate(sentences[0], 65 - distPenalty);
      }
    }

    candidates.sort(function (a, b) {
      return b.score - a.score;
    });
    return candidates.slice(0, 10).map(function (c) {
      return c.text;
    });
  }

  // 中英文混合智能折行
  function wrapLines(ctx, text, maxWidth) {
    var paras = String(text || "").split(/\r?\n/);
    var result = [];
    for (var p = 0; p < paras.length; p += 1) {
      var para = paras[p].trim();
      if (!para) {
        if (result.length) result.push("");
        continue;
      }
      var tokens = para.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+\s*|\s+/g) || [para];
      var line = "";
      for (var i = 0; i < tokens.length; i += 1) {
        var tok = tokens[i];
        var next = line + tok;
        if (line && ctx.measureText(next.trimEnd()).width > maxWidth) {
          result.push(line.trimEnd());
          line = tok.replace(/^\s+/, "");
        } else {
          line = next;
        }
      }
      if (line.trim()) result.push(line.trimEnd());
    }
    return result;
  }

  // 确定性纸张细噪点纹理（不依赖外部图片，零跨域污染）
  function drawPaperGrain(ctx, w, h, seed, alpha) {
    ctx.save();
    var x = seed || 1337;
    var count = Math.min(4800, Math.floor((w * h) / 420));
    for (var i = 0; i < count; i += 1) {
      x = (x * 1664525 + 1013904223) >>> 0;
      var px = (x % w);
      x = (x * 1664525 + 1013904223) >>> 0;
      var py = (x % h);
      var dark = (i & 1) === 0;
      ctx.fillStyle = dark
        ? "rgba(60, 42, 24, " + (alpha || 0.035) + ")"
        : "rgba(255, 252, 245, " + ((alpha || 0.035) * 1.1) + ")";
      ctx.fillRect(px, py, (i % 3) + 1, 1);
    }
    ctx.restore();
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // 绘制 7 套信纸专属底纹与边框装饰
  function drawSkinBackdrop(ctx, w, h, skin, margin) {
    var grad = ctx.createLinearGradient(0, 0, w * 0.25, h);
    grad.addColorStop(0, skin.bgTop);
    grad.addColorStop(1, skin.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 纸面噪点
    drawPaperGrain(ctx, w, h, 2026, skin.kind === "kraft" ? 0.065 : 0.032);

    // 羊皮纸 / 墨笺 / 牛皮纸四角微焦暗晕
    if (skin.kind === "parchment" || skin.kind === "kraft" || skin.kind === "handwriting") {
      var vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.24, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, skin.kind === "parchment" ? "rgba(112, 74, 34, 0.24)" : "rgba(74, 52, 32, 0.16)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // 亚麻微织交叉肌理
    if (skin.kind === "linen") {
      ctx.save();
      ctx.strokeStyle = "rgba(35, 64, 102, 0.032)";
      ctx.lineWidth = 1;
      for (var lx = 0; lx < w; lx += 8) {
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, h);
        ctx.stroke();
      }
      for (var ly = 0; ly < h; ly += 8) {
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(w, ly);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 方格稿纸青绿格线
    if (skin.kind === "gaozhi") {
      ctx.save();
      ctx.strokeStyle = "rgba(105, 146, 112, 0.22)";
      ctx.lineWidth = 1;
      var step = 46;
      for (var gx = margin; gx <= w - margin; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, margin);
        ctx.lineTo(gx, h - margin);
        ctx.stroke();
      }
      for (var gy = margin; gy <= h - margin; gy += step) {
        ctx.beginPath();
        ctx.moveTo(margin, gy);
        ctx.lineTo(w - margin, gy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 素雅横线与左侧双朱红竖线
    if (skin.kind === "classic") {
      ctx.save();
      ctx.strokeStyle = "rgba(130, 142, 148, 0.24)";
      ctx.lineWidth = 1;
      for (var ry = margin + 96; ry <= h - margin - 80; ry += 52) {
        ctx.beginPath();
        ctx.moveTo(margin + 18, ry);
        ctx.lineTo(w - margin - 18, ry);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(166, 61, 45, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(margin + 46, margin);
      ctx.lineTo(margin + 46, h - margin);
      ctx.moveTo(margin + 52, margin);
      ctx.lineTo(margin + 52, h - margin);
      ctx.stroke();
      ctx.restore();
    }

    // 外框与内框装饰
    ctx.save();
    ctx.strokeStyle = skin.border;
    if (skin.kind === "kraft") {
      ctx.setLineDash([12, 8]);
      ctx.lineWidth = 2.4;
      ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);
      ctx.setLineDash([]);
    } else if (skin.kind === "guofeng" || skin.kind === "parchment") {
      ctx.lineWidth = 2.6;
      ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.72;
      ctx.strokeRect(margin + 11, margin + 11, w - (margin + 11) * 2, h - (margin + 11) * 2);
      // 四角回纹/古典角花
      var cs = 26;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2.4;
      var corners = [
        [margin + 11, margin + 11, 1, 1],
        [w - margin - 11, margin + 11, -1, 1],
        [margin + 11, h - margin - 11, 1, -1],
        [w - margin - 11, h - margin - 11, -1, -1],
      ];
      for (var c = 0; c < corners.length; c += 1) {
        var cx = corners[c][0];
        var cy = corners[c][1];
        var dx = corners[c][2];
        var dy = corners[c][3];
        ctx.beginPath();
        ctx.moveTo(cx + dx * cs, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * cs);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.75;
      ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);
    }
    ctx.restore();
  }

  // 绘制中式朱砂方印或欧美火漆蜡印
  function drawSeal(ctx, x, y, skin) {
    ctx.save();
    if (skin.sealStyle === "wax") {
      var r = 34;
      var g = ctx.createRadialGradient(x - 10, y - 10, 4, x, y, r);
      g.addColorStop(0, "#c85b42");
      g.addColorStop(0.65, skin.accent);
      g.addColorStop(1, "#551a12");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 232, 200, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, r - 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 240, 220, 0.92)";
      ctx.font = '700 18px Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(skin.sealText || "26", x, y + 1);
    } else {
      var sz = 58;
      var sx = x - sz / 2;
      var sy = y - sz / 2;
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 2.6;
      ctx.fillStyle = "rgba(168, 66, 43, 0.08)";
      drawRoundedRectPath(ctx, sx, sy, sz, sz, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = skin.accent;
      ctx.font = '700 22px "Kaiti SC", "STKaiti", "Songti SC", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      var label = String(skin.sealText || "岁末");
      if (label.length >= 2) {
        ctx.fillText(label.charAt(0), x, y - 12);
        ctx.fillText(label.charAt(1), x, y + 13);
      } else {
        ctx.fillText(label, x, y + 1);
      }
    }
    ctx.restore();
  }

  function loadImageSafe(url) {
    return new Promise(function (resolve) {
      if (!url || typeof Image === "undefined") {
        resolve(null);
        return;
      }
      var img = new Image();
      img.crossOrigin = "anonymous";
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 6000);
      img.onload = function () {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(img);
        }
      };
      img.onerror = function () {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      };
      img.src = url;
    });
  }

  // 在圆角画框中 cover 绘制插画
  function drawFramedImage(ctx, img, x, y, w, h, borderColor) {
    ctx.save();
    ctx.shadowColor = "rgba(38, 25, 14, 0.16)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    drawRoundedRectPath(ctx, x, y, w, h, 14);
    ctx.fillStyle = "#f7f1e5";
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 14);
    ctx.clip();
    var iw = img.naturalWidth || img.width || 1;
    var ih = img.naturalHeight || img.height || 1;
    var scale = Math.max(w / iw, h / ih);
    var dw = iw * scale;
    var dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 14);
    ctx.strokeStyle = borderColor;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // 异步渲染 2x 高清金句分享海报
  async function renderPosterCanvas(canvas, options) {
    if (!canvas || typeof canvas.getContext !== "function") {
      throw new Error("Invalid canvas element");
    }
    var opts = options || {};
    var ratioKey = RATIOS[opts.ratio] ? opts.ratio : "portrait";
    var dim = RATIOS[ratioKey];
    var w = dim.width;
    var h = dim.height;
    canvas.width = w;
    canvas.height = h;

    var ctx = canvas.getContext("2d");
    var baseSkin = SKINS[opts.templateId] || SKINS["cn-guofeng"];
    var custom = opts.customStyle && typeof opts.customStyle === "object" ? opts.customStyle : {};
    var skin = {
      kind: baseSkin.kind,
      bgTop: custom.bgTop || baseSkin.bgTop,
      bgBottom: custom.bgBottom || baseSkin.bgBottom,
      ink: custom.ink || baseSkin.ink,
      muted: custom.muted || baseSkin.muted,
      accent: custom.accent || baseSkin.accent,
      border: custom.border || baseSkin.border,
      sealStyle: custom.sealStyle || baseSkin.sealStyle,
      sealText: custom.sealText || baseSkin.sealText,
      fontZh: baseSkin.fontZh,
      fontEn: baseSkin.fontEn,
      titleZh: baseSkin.titleZh,
      titleEn: baseSkin.titleEn,
    };

    var quote = String(opts.quote || "").trim() ||
      (opts.lang === "en"
        ? "Every quiet question you asked this year left a lantern along the road."
        : "这一年你问过的每一个问题，都在不知不觉间替自己留了一盏灯。");
    var lang = opts.lang || (isLikelyCjk(quote) ? "zh" : "en");
    var isEn = lang === "en";
    var margin = ratioKey === "landscape" ? 56 : 64;

    drawSkinBackdrop(ctx, w, h, skin, margin);

    var img = opts.includeImage && opts.imageUrl ? await loadImageSafe(opts.imageUrl) : null;

    // 顶部眉题
    var headerY = margin + 54;
    ctx.save();
    ctx.fillStyle = skin.muted;
    ctx.font = '600 22px ' + (isEn ? skin.fontEn : skin.fontZh);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(opts.subtitle || (isEn ? skin.titleEn : skin.titleZh), margin + 46, headerY);
    ctx.textAlign = "right";
    ctx.fillText(opts.dateLabel || "2026 · YEAR-END", w - margin - 46, headerY);
    ctx.strokeStyle = skin.border;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(margin + 46, headerY + 26);
    ctx.lineTo(w - margin - 46, headerY + 26);
    ctx.stroke();
    ctx.restore();

    var contentTop = headerY + 56;
    var footerTop = h - margin - 118;
    var isLandscapeWithImg = ratioKey === "landscape" && !!img;

    var textLeft = margin + 62;
    var textWidth = w - (margin + 62) * 2;
    var textTop = contentTop;
    var textBottom = footerTop;

    if (isLandscapeWithImg) {
      var imgW = 540;
      var imgH = footerTop - contentTop - 26;
      drawFramedImage(ctx, img, w - margin - 52 - imgW, contentTop + 8, imgW, imgH, skin.border);
      textWidth = w - margin * 2 - 140 - imgW;
    } else if (img) {
      var boxW = w - (margin + 56) * 2;
      var boxH = ratioKey === "portrait" ? 410 : 285;
      drawFramedImage(ctx, img, margin + 56, contentTop + 4, boxW, boxH, skin.border);
      textTop = contentTop + boxH + 44;
    }

    // 装饰性大引号
    ctx.save();
    ctx.fillStyle = skin.accent;
    ctx.globalAlpha = 0.22;
    ctx.font = '700 124px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("“", textLeft - 14, textTop - 26);
    ctx.restore();

    // 自适应字号与智能折行，保证多行不溢出底部
    var availH = Math.max(160, textBottom - textTop - 24);
    var fontSize = isEn ? 42 : 46;
    if (ratioKey === "square" && img) fontSize = isEn ? 34 : 38;
    if (isLandscapeWithImg) fontSize = isEn ? 36 : 40;
    var lines = [];
    var lineHeight = Math.round(fontSize * 1.62);
    var quoteFontFamily = isEn ? skin.fontEn : skin.fontZh;

    while (fontSize >= 24) {
      ctx.font = "500 " + fontSize + "px " + quoteFontFamily;
      lineHeight = Math.round(fontSize * (isEn ? 1.54 : 1.68));
      lines = wrapLines(ctx, quote, textWidth);
      if (lines.length * lineHeight <= availH) break;
      fontSize -= 2;
    }

    var totalTextH = lines.length * lineHeight;
    var startY = textTop + Math.max(24, (availH - totalTextH) / 2);

    ctx.save();
    ctx.fillStyle = skin.ink;
    ctx.font = "500 " + fontSize + "px " + quoteFontFamily;
    ctx.textBaseline = "top";
    var centered = !isLandscapeWithImg && lines.length <= 4 && !img;
    ctx.textAlign = centered ? "center" : "left";
    var drawX = centered ? w / 2 : textLeft + 8;

    for (var li = 0; li < lines.length; li += 1) {
      if (startY + li * lineHeight > textBottom - 16) break;
      ctx.fillText(lines[li], drawX, startY + li * lineHeight);
    }
    ctx.restore();

    // 底部落款栏 + 印章
    ctx.save();
    ctx.strokeStyle = skin.border;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(margin + 46, footerTop);
    ctx.lineTo(w - margin - 46, footerTop);
    ctx.stroke();
    ctx.globalAlpha = 1;

    var authorText = String(opts.author || "").trim() || (isEn ? "From My 2026 AI Memory" : "摘自我的 2026 年度长信");
    ctx.fillStyle = skin.ink;
    ctx.font = '600 26px ' + (isEn ? skin.fontEn : skin.fontZh);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(authorText, margin + 48, footerTop + 22);

    ctx.fillStyle = skin.muted;
    ctx.font = '500 20px Georgia, "PingFang SC", serif';
    ctx.fillText("2026 Year-End Letter · Private Stationery Workshop", margin + 48, footerTop + 58);
    ctx.restore();

    drawSeal(ctx, w - margin - 78, footerTop + 52, skin);

    return { width: w, height: h, ratio: ratioKey, templateId: opts.templateId || "cn-guofeng" };
  }

  // 下载高清 PNG
  function downloadPng(canvas, filename) {
    if (!canvas || typeof document === "undefined") return false;
    var name = String(filename || "2026-letter-poster.png");
    if (!/\.png$/i.test(name)) name += ".png";
    var dataUrl = canvas.toDataURL("image/png");
    var link = document.createElement("a");
    link.href = dataUrl;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }

  // 复制高清 PNG 到剪贴板（优雅降级）
  async function copyPngToClipboard(canvas) {
    if (!canvas) return { ok: false, method: "none" };
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === "function" &&
        typeof ClipboardItem !== "undefined"
      ) {
        var blob = await new Promise(function (resolve) {
          canvas.toBlob(function (b) {
            resolve(b);
          }, "image/png");
        });
        if (blob) {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          return { ok: true, method: "clipboard-image" };
        }
      }
    } catch (_err) {
      // 浏览器受限时降级为自动下载提示
    }
    return { ok: false, method: "unsupported" };
  }

  var api = {
    RATIOS: RATIOS,
    SKINS: SKINS,
    extractQuotes: extractQuotes,
    renderPosterCanvas: renderPosterCanvas,
    downloadPng: downloadPng,
    copyPngToClipboard: copyPngToClipboard,
  };

  if (typeof window !== "undefined") {
    window.LetterPoster = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
