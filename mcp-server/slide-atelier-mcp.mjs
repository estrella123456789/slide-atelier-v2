#!/usr/bin/env node
/**
 * Slide Atelier MCP Server (Zero-Dependency, Node.js v22+, JSON-RPC 2.0 over stdio)
 *
 * Exposes 5 tools:
 *   1. list_design_system
 *   2. parse_source_file
 *   3. save_and_validate_deck
 *   4. suggest_layout_for_slide
 *   5. list_studio_decks
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const ENGINE_DIR = path.join(ROOT, "engine");
const EXAMPLES_DIR = path.join(ROOT, "examples");
const TOOLS_DIR = path.join(ROOT, "tools");

const PREVIEW_URL = "http://127.0.0.1:8765/index.html";
const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  "2025-06-18",
  "2025-03-26",
  "2024-11-05"
]);
const PARSEABLE_EXTENSIONS = new Set([".pdf", ".docx", ".pptx", ".md", ".markdown", ".txt"]);

const PRO_LAYOUT_CATALOG = [
  {
    id: "bento-hero-grid",
    cat: "卡片與網格",
    label: "Bento Hero 主從格線",
    desc: "左側大型焦點主卡搭配右側模組化副卡，適合 3–5 個要點與圖文混排",
    compatibleEngineId: "bento-1-3"
  },
  {
    id: "kpi-dashboard-pro",
    cat: "數據與表格",
    label: "KPI 儀表板圖卡",
    desc: "多指標數據卡與百分比長條／圓環並列，專注呈現核心量化成效",
    compatibleEngineId: "donut-kpi-cards"
  },
  {
    id: "swot-quadrant",
    cat: "對比與分析",
    label: "四象限矩陣分析",
    desc: "2×2 四象限對稱卡片，適合 SWOT、風險矩陣或 4 面向歸納",
    compatibleEngineId: "grid-2x2-headers"
  },
  {
    id: "process-chevron",
    cat: "流程與架構",
    label: "推進箭頭流程圖",
    desc: "水平推進階段色塊與底部重點說明，清楚交代步驟演進",
    compatibleEngineId: "chevron-pipeline"
  },
  {
    id: "split-fullbleed-photo",
    cat: "圖文與對比",
    label: "滿版切割圖文頁",
    desc: "半版出血攝影視覺搭配結構化重點清單，強化品牌與情境敘事",
    compatibleEngineId: "photo-story-split"
  }
];

function execFileAsync(command, args, options = {}) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        cwd: ROOT,
        encoding: "utf8",
        maxBuffer: 10 * 1024 * 1024,
        ...options
      },
      (error, stdout, stderr) => {
        resolve({
          exitCode: error ? (typeof error.code === "number" ? error.code : 1) : 0,
          stdout: stdout || "",
          stderr: stderr || "",
          errorMessage: error ? error.message : null
        });
      }
    );
  });
}

function loadDesignEngine() {
  const storage = new Map();
  const silentConsole = {
    log: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };
  const context = vm.createContext({
    window: {},
    localStorage: {
      getItem: (k) => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, v)
    },
    console: silentConsole
  });

  const candidateFiles = [
    "template-svgs.js",
    "content-state.js",
    "renderer.js",
    "themes-pro.js",
    "layouts-pro.js"
  ];
  const loadedFiles = [];

  for (const file of candidateFiles) {
    const fullPath = path.join(ENGINE_DIR, file);
    if (fs.existsSync(fullPath)) {
      const code = fs.readFileSync(fullPath, "utf8");
      vm.runInContext(code, context, { filename: fullPath });
      loadedFiles.push(`engine/${file}`);
    }
  }

  const renderer = context.window.SlideRenderer || {};
  const themesPro = context.window.ThemesPro || renderer.THEMES_PRO || renderer.PRO_THEMES || null;
  const layoutsPro = context.window.LayoutsPro || renderer.LAYOUTS_PRO || renderer.PRO_LAYOUTS || null;

  return {
    loadedFiles,
    renderer,
    themesPro,
    layoutsPro,
    hasThemesPro: loadedFiles.includes("engine/themes-pro.js"),
    hasLayoutsPro: loadedFiles.includes("engine/layouts-pro.js")
  };
}

function readRegisteredTopicFiles() {
  const topicsPath = path.join(ENGINE_DIR, "topics.js");
  if (!fs.existsSync(topicsPath)) return new Set();
  const content = fs.readFileSync(topicsPath, "utf8");
  const match = content.match(/for\s*\(\s*const\s+file\s+of\s*(\[[\s\S]*?\])\s*\)/);
  if (!match) return new Set();
  try {
    const list = Function(`"use strict"; return (${match[1]});`)();
    return Array.isArray(list) ? new Set(list) : new Set();
  } catch {
    return new Set();
  }
}

function resolveUserPath(inputPath) {
  if (path.isAbsolute(inputPath)) return path.resolve(inputPath);
  const fromCwd = path.resolve(process.cwd(), inputPath);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(ROOT, inputPath);
}

function handleListDesignSystem(args = {}) {
  const engine = loadDesignEngine();
  const sr = engine.renderer;
  const includeTokens = args.includeTokens !== false;
  const categoryFilter = typeof args.category === "string" ? args.category.trim() : "";

  let compoundLayouts = Array.isArray(sr.COMPOUND_LAYOUTS) ? [...sr.COMPOUND_LAYOUTS] : [];
  if (categoryFilter) {
    compoundLayouts = compoundLayouts.filter(
      (l) => l.cat && l.cat.includes(categoryFilter)
    );
  }

  const catalog = {
    loadedFiles: engine.loadedFiles,
    proExtensions: {
      hasThemesPro: engine.hasThemesPro,
      hasLayoutsPro: engine.hasLayoutsPro,
      themesPro: engine.themesPro,
      layoutsPro: engine.layoutsPro
    },
    stylePresets: sr.STYLE_PRESETS || [],
    coreLayouts: sr.CORE_LAYOUTS || [],
    compoundLayoutCount: Array.isArray(sr.COMPOUND_LAYOUTS) ? sr.COMPOUND_LAYOUTS.length : 0,
    compoundLayouts
  };

  if (includeTokens) {
    catalog.masterTemplates = sr.MASTER_TEMPLATES || [];
    catalog.colorPalettes = sr.COLOR_PALETTES || [];
    catalog.fontPairings = sr.FONT_PAIRINGS || [];
  }

  return { result: catalog };
}

async function handleParseSourceFile(args = {}) {
  const rawFilePath = typeof args.filePath === "string" ? args.filePath.trim() : "";
  if (!rawFilePath) {
    return {
      isError: true,
      result: { error: 'Missing required parameter "filePath".' }
    };
  }

  const resolvedInput = resolveUserPath(rawFilePath);
  if (!fs.existsSync(resolvedInput) || !fs.statSync(resolvedInput).isFile()) {
    return {
      isError: true,
      result: { error: `Source file not found: ${resolvedInput}` }
    };
  }

  const ext = path.extname(resolvedInput).toLowerCase();
  if (!PARSEABLE_EXTENSIONS.has(ext)) {
    return {
      isError: true,
      result: {
        error: `Unsupported file extension "${ext}". Supported: ${Array.from(PARSEABLE_EXTENSIONS).join(", ")}`
      }
    };
  }

  const parseScript = path.join(TOOLS_DIR, "parse-source.py");
  const pyArgs = [parseScript, resolvedInput];

  let resolvedOut = null;
  if (typeof args.outPath === "string" && args.outPath.trim()) {
    resolvedOut = path.isAbsolute(args.outPath.trim())
      ? path.resolve(args.outPath.trim())
      : path.resolve(ROOT, args.outPath.trim());
    pyArgs.push("--out", resolvedOut);
  }
  if (args.register === true) {
    pyArgs.push("--register");
  }

  const pythonBin = process.env.PYTHON || "python";
  const parseRun = await execFileAsync(pythonBin, pyArgs, {
    env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" }
  });

  if (parseRun.exitCode !== 0) {
    return {
      isError: true,
      result: {
        error: "parse-source.py failed",
        exitCode: parseRun.exitCode,
        stdout: parseRun.stdout.trim(),
        stderr: parseRun.stderr.trim()
      }
    };
  }

  if (!resolvedOut) {
    const m = parseRun.stdout.match(/PARSED\s+.+?\s+->\s+(.+?)\s+\(\d+\s+pages\)/);
    if (m) {
      resolvedOut = path.resolve(ROOT, m[1].trim());
    }
  }

  if (!resolvedOut || !fs.existsSync(resolvedOut)) {
    return {
      isError: true,
      result: {
        error: "Parser finished but output JSON path could not be located.",
        stdout: parseRun.stdout.trim()
      }
    };
  }

  const validateScript = path.join(TOOLS_DIR, "validate-deck.cjs");
  const validateRun = await execFileAsync(process.execPath, [validateScript, resolvedOut]);
  const deck = JSON.parse(fs.readFileSync(resolvedOut, "utf8"));
  const relJson = path.relative(ROOT, resolvedOut).replace(/\\/g, "/");

  return {
    isError: validateRun.exitCode !== 0,
    result: {
      ok: validateRun.exitCode === 0,
      sourcePath: resolvedInput,
      jsonPath: resolvedOut,
      relativePath: relJson,
      registered: args.register === true && validateRun.exitCode === 0,
      deckSummary: {
        id: deck.id,
        title: deck.title,
        label: deck.label,
        shortLabel: deck.shortLabel,
        preferredStyle: deck.preferredStyle,
        pageCount: Array.isArray(deck.pages) ? deck.pages.length : 0,
        slides: (deck.pages || []).map((p, idx) => ({
          index: idx,
          num: idx === 0 ? "cover" : String(idx).padStart(2, "0"),
          mode: p.mode,
          title: p.title,
          pointsCount: Array.isArray(p.points) ? p.points.length : 0
        }))
      },
      parserOutput: parseRun.stdout.trim(),
      validationOutput: [validateRun.stdout.trim(), validateRun.stderr.trim()].filter(Boolean).join("\n")
    }
  };
}

async function handleSaveAndValidateDeck(args = {}) {
  let deckObj = args.deckJson;
  if (typeof deckObj === "string") {
    try {
      deckObj = JSON.parse(deckObj);
    } catch (err) {
      return {
        isError: true,
        result: { error: `Invalid deckJson JSON string: ${err.message}` }
      };
    }
  }

  if (!deckObj || typeof deckObj !== "object" || Array.isArray(deckObj)) {
    return {
      isError: true,
      result: { error: '"deckJson" must be a JSON object (or valid JSON object string).' }
    };
  }

  const rawFileName = typeof args.fileName === "string" ? args.fileName.trim() : "";
  if (!rawFileName) {
    return {
      isError: true,
      result: { error: 'Missing required parameter "fileName".' }
    };
  }

  let cleanName = rawFileName.replace(/\\/g, "/").replace(/^examples\//i, "");
  if (cleanName.includes("/") || cleanName.includes("..")) {
    return {
      isError: true,
      result: { error: `"fileName" must be a plain filename under examples/, got "${rawFileName}".` }
    };
  }
  if (!cleanName.toLowerCase().endsWith(".json")) {
    cleanName += ".json";
  }

  fs.mkdirSync(EXAMPLES_DIR, { recursive: true });
  const targetPath = path.join(EXAMPLES_DIR, cleanName);
  fs.writeFileSync(targetPath, JSON.stringify(deckObj, null, 2) + "\n", "utf8");

  const relPath = `examples/${cleanName}`;
  const validateScript = path.join(TOOLS_DIR, "validate-deck.cjs");
  const validateRun = await execFileAsync(process.execPath, [validateScript, relPath]);
  const validationOutput = [validateRun.stdout.trim(), validateRun.stderr.trim()].filter(Boolean).join("\n");

  let registered = false;
  let registerOutput = null;
  if (args.register === true) {
    if (validateRun.exitCode === 0) {
      const registerScript = path.join(TOOLS_DIR, "register-topic.cjs");
      const registerRun = await execFileAsync(process.execPath, [registerScript, relPath]);
      registerOutput = [registerRun.stdout.trim(), registerRun.stderr.trim()].filter(Boolean).join("\n");
      registered = registerRun.exitCode === 0;
    } else {
      registerOutput = "Skipped registration because deck validation failed.";
    }
  }

  const ok = validateRun.exitCode === 0 && (args.register !== true || registered);
  return {
    isError: !ok,
    result: {
      ok,
      filePath: targetPath,
      relativePath: relPath,
      id: deckObj.id || null,
      pageCount: Array.isArray(deckObj.pages) ? deckObj.pages.length : 0,
      validationOutput,
      registered,
      registerOutput
    }
  };
}

function handleSuggestLayoutForSlide(args = {}) {
  const pointCount = Number.isFinite(Number(args.pointCount)) ? Number(args.pointCount) : 3;
  const hasImage = Boolean(args.hasImage);
  const hasTable = Boolean(args.hasTable);
  const hasPercentages = Boolean(args.hasPercentages);
  const isCover = Boolean(args.isCover);

  const engine = loadDesignEngine();
  const engineLayouts = new Map(
    (engine.renderer.COMPOUND_LAYOUTS || []).map((l) => [l.id, l])
  );
  const proLayouts = new Map(PRO_LAYOUT_CATALOG.map((l) => [l.id, l]));

  const scores = new Map();
  const reasons = new Map();

  function addScore(id, delta, reason) {
    scores.set(id, (scores.get(id) || 0) + delta);
    if (!reasons.has(id)) reasons.set(id, []);
    if (reason) reasons.get(id).push(reason);
  }

  if (isCover) {
    if (hasImage) {
      addScore("cover-split-photo", 100, "封面頁附有主視覺圖片，左右分欄可同時突出標題與影像焦點");
      addScore("split-fullbleed-photo", 90, "滿版切割視覺能在封面立即建立品牌氛圍與高對比識別");
      addScore("cover-centered", 65, "純淨居中構圖適合精簡副標與核心摘要");
    } else {
      addScore("cover-centered", 100, "無配圖封面首選居中焦點構圖，保留 30%+ 呼吸留白");
      addScore("cover-editorial-bleed", 85, "跨欄大字封面適合以強標題與結構化要點定調");
      addScore("cover-framed-grid", 75, "雙層畫框封面適合呈現報告指標與並列導讀");
    }
  } else {
    if (hasTable) {
      addScore("matrix-table-split", 110, "含結構化表格資料，左側實證矩陣＋右側雙結論卡能精準傳達規格與差異");
      addScore("swot-quadrant", 75, "若為四象限歸納對照，四格結構能將表格重點轉為視覺比較");
      addScore("grid-2x2-headers", 70, "實心表頭結構格可將多組屬性整齊分欄呈現");
    }

    if (hasPercentages) {
      addScore("kpi-dashboard-pro", 105, "含百分比量化數據，KPI 儀表板圖卡可把核心比例與關鍵數字置為唯一視覺焦點");
      addScore("bars-insight-split", 100, "含百分比數值時，水平比例條搭配右側深色洞察卡最利於比較排行差異");
      addScore("donut-kpi-cards", 88, "SVG 圓環視覺搭配雙層指標卡適合聚焦單一高佔比 KPI");
      addScore("four-col-nested", 76, "多環進度圖可同時並列比較多組百分比指標");
    }

    if (hasImage) {
      addScore("split-fullbleed-photo", 98, "內頁具備主視覺圖片，滿版切割圖文頁能最大化影像張力並維持條列可讀性");
      addScore("photo-story-split", 95, "左側配圖搭配右側精簡要點為引擎標準圖文敘事版面");
      addScore("bento-hero-grid", 80, "Bento 主從格線可將主視覺與要點卡片整合於同一視覺節奏");
    }

    if (pointCount <= 1) {
      addScore("monolith-stat-split", 85, "單一核心論點或重點數字適合使用巨字焦點卡放大視線錨點");
      addScore("bento-hero-grid", 80, "主從大卡能集中呈現單一重點與補充脈絡");
      addScore("banner-3-rows", 70, "導讀橫幅＋條列在低點數下仍能自然收合不留空洞");
    } else if (pointCount === 2) {
      addScore("before-after-compare", 92, "2 個要點最適合左右雙欄對比（現況 vs 對策、優點 vs 風險）");
      addScore("dual-nested-stat", 86, "單層雙欄卡片可對稱比較兩組核心架構或方案");
      addScore("left-thesis-right-list", 78, "左主張右條列適合以一項核心論點帶出兩個延伸要點");
    } else if (pointCount === 3) {
      addScore("three-col-defense", 92, "3 個並列要點最適合三欄平行對齊，零缺角且留白均衡");
      addScore("process-chevron", 86, "3 個步驟或階段可透過推進箭頭流程圖清楚展現順序關係");
      addScore("banner-3-rows", 82, "導讀橫幅＋三列結構條列閱讀動線最穩定");
      addScore("bento-hero-grid", 78, "1 主卡＋2 副卡的 Bento 格線可強化第一要點層級");
    } else if (pointCount === 4) {
      addScore("swot-quadrant", 94, "4 個要點天然對應 2×2 四象限對稱結構，適合四維度分析或 SWOT");
      addScore("bento-hero-grid", 90, "4 個要點在 Bento Hero 格線中可構成 1 主＋3 副的平衡模組");
      addScore("grid-2x2-headers", 84, "實心表頭 2×2 結構格讓 4 個分類要點整齊對齊");
      addScore("process-chevron", 78, "若 4 個要點具有前後順序，箭頭管線圖能直覺表達四階段推進");
    } else {
      addScore("process-chevron", 90, `${pointCount} 個要點建議拆解為多階段推進流程或考慮拆頁以維持 30%+ 留白`);
      addScore("bento-hero-grid", 84, `${pointCount} 個要點透過 Bento 主從分區可降低長清單的閱讀疲勞`);
      addScore("horizontal-timeline", 80, "水平時間軸可交替承載較多節點並維持空間呼吸感");
      addScore("bars-insight-split", 74, "橫軌排行條列可整齊收斂多筆項目並突出關鍵洞察");
    }
  }

  const ranked = Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, score], idx) => {
      const eng = engineLayouts.get(id);
      const pro = proLayouts.get(id);
      const availableInEngine = Boolean(eng);
      const compatibleEngineId = availableInEngine
        ? id
        : (pro?.compatibleEngineId || "banner-3-rows");

      return {
        rank: idx + 1,
        id,
        label: eng?.label || pro?.label || id,
        category: eng?.cat || pro?.cat || "推薦版面",
        score,
        availableInEngine,
        compatibleEngineId,
        rationale: (reasons.get(id) || []).join("；")
      };
    });

  return {
    result: {
      input: { pointCount, hasImage, hasTable, hasPercentages, isCover },
      recommendations: ranked,
      note: engine.hasLayoutsPro
        ? "已載入 engine/layouts-pro.js，所有擴充版面皆可直接驗證。"
        : "若為 pro 版面（availableInEngine=false），寫入 examples/*.json 通過 tools/validate-deck.cjs 驗證時請改用 compatibleEngineId。"
    }
  };
}

async function handleImportTemplatePptx(args = {}) {
  const rawFilePath = typeof args.filePath === "string" ? args.filePath.trim() : "";
  if (!rawFilePath) {
    return { isError: true, result: { error: 'Missing required parameter "filePath".' } };
  }
  const resolvedInput = resolveUserPath(rawFilePath);
  if (!fs.existsSync(resolvedInput) || !fs.statSync(resolvedInput).isFile()) {
    return { isError: true, result: { error: `Template PPTX file not found: ${resolvedInput}` } };
  }
  if (path.extname(resolvedInput).toLowerCase() !== ".pptx") {
    return { isError: true, result: { error: `Only .pptx files are supported: ${resolvedInput}` } };
  }
  const scriptPath = path.join(TOOLS_DIR, "template-harvest", "add-template.ps1");
  const psArgs = ["-ExecutionPolicy", "Bypass", "-File", scriptPath, "-InputFile", resolvedInput];
  if (typeof args.name === "string" && args.name.trim()) {
    psArgs.push("-Name", args.name.trim());
  }
  const run = await execFileAsync("powershell", psArgs, { timeout: 180000 });
  if (run.exitCode !== 0) {
    return {
      isError: true,
      result: {
        error: "add-template.ps1 failed",
        exitCode: run.exitCode,
        stdout: run.stdout.trim(),
        stderr: run.stderr.trim()
      }
    };
  }
  const idMatch = run.stdout.match(/ADDED_TEMPLATE_ID=(.+)/);
  const nameMatch = run.stdout.match(/ADDED_TEMPLATE_NAME=(.+)/);
  const jsonMatch = run.stdout.match(/TEMPLATE_JSON=(.+)/);
  return {
    result: {
      ok: true,
      id: idMatch ? idMatch[1].trim() : null,
      name: nameMatch ? nameMatch[1].trim() : null,
      templateJson: jsonMatch ? jsonMatch[1].trim() : null,
      previewUrl: PREVIEW_URL,
      stdout: run.stdout.trim()
    }
  };
}

function handleListStudioDecks() {
  if (!fs.existsSync(EXAMPLES_DIR)) {
    return { result: { previewUrl: PREVIEW_URL, total: 0, decks: [] } };
  }

  const registeredSet = readRegisteredTopicFiles();
  const files = fs
    .readdirSync(EXAMPLES_DIR)
    .filter((name) => name.toLowerCase().endsWith(".json"))
    .sort();

  const decks = [];
  for (const fileName of files) {
    const fullPath = path.join(EXAMPLES_DIR, fileName);
    try {
      const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      const baseId = path.basename(fileName, ".json");
      const id = data.id || baseId;
      const pageCount = Array.isArray(data.pages) ? data.pages.length : 0;
      const registeredInStudio = registeredSet.has(fileName);
      decks.push({
        fileName,
        id,
        label: data.label || data.title || baseId,
        shortLabel: data.shortLabel || null,
        title: data.title || null,
        pageCount,
        style: data.preferredStyle || null,
        registeredInStudio,
        previewUrl: PREVIEW_URL,
        directUrl: registeredInStudio ? `${PREVIEW_URL}?topic=${encodeURIComponent(id)}` : PREVIEW_URL
      });
    } catch (err) {
      decks.push({
        fileName,
        id: path.basename(fileName, ".json"),
        error: `Failed to parse JSON: ${err.message}`,
        previewUrl: PREVIEW_URL
      });
    }
  }

  return {
    result: {
      previewUrl: PREVIEW_URL,
      total: decks.length,
      decks
    }
  };
}

const TOOLS = [
  {
    name: "list_design_system",
    description:
      "Read engine/renderer.js (and themes-pro.js / layouts-pro.js if present) and return the complete catalog of Slide Atelier visual style presets, color palettes, font pairings, and adaptive layouts.",
    inputSchema: {
      type: "object",
      properties: {
        includeTokens: {
          type: "boolean",
          description: "Include detailed masterTemplates, colorPalettes, and fontPairings (default: true)."
        },
        category: {
          type: "string",
          description: "Optional layout category filter (e.g., 封面, 卡片, 數據, 流程, 圖文)."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "parse_source_file",
    description:
      "Run python tools/parse-source.py on a .pdf/.docx/.pptx/.md/.txt source file, validate the resulting JSON with node tools/validate-deck.cjs, and return the parsed slide summary and output JSON path.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: {
          type: "string",
          description: "Path to the source file (.pdf, .docx, .pptx, .md, or .txt)."
        },
        outPath: {
          type: "string",
          description: "Optional output JSON path (defaults to examples/<slug>.json)."
        },
        register: {
          type: "boolean",
          description: "If true, also register the parsed deck in engine/topics.js."
        }
      },
      required: ["filePath"],
      additionalProperties: false
    }
  },
  {
    name: "save_and_validate_deck",
    description:
      "Write a Canonical Slide JSON object to examples/<fileName>.json, validate it with node tools/validate-deck.cjs, and optionally register it in engine/topics.js via tools/register-topic.cjs.",
    inputSchema: {
      type: "object",
      properties: {
        deckJson: {
          type: ["object", "string"],
          description: "Canonical Slide JSON object (or JSON string)."
        },
        fileName: {
          type: "string",
          description: "Target filename under examples/ (e.g., 'ai-brief.json' or 'ai-brief')."
        },
        register: {
          type: "boolean",
          description: "If true and validation passes, register into engine/topics.js."
        }
      },
      required: ["deckJson", "fileName"],
      additionalProperties: false
    }
  },
  {
    name: "suggest_layout_for_slide",
    description:
      "Suggest the top 3 recommended slide layout IDs (including modern pro layouts like bento-hero-grid, kpi-dashboard-pro, swot-quadrant, process-chevron, split-fullbleed-photo) with rationale based on slide content traits.",
    inputSchema: {
      type: "object",
      properties: {
        pointCount: {
          type: "integer",
          minimum: 0,
          description: "Number of points/items on the slide."
        },
        hasImage: {
          type: "boolean",
          description: "Whether the slide includes an image."
        },
        hasTable: {
          type: "boolean",
          description: "Whether the slide includes a matrix/data table."
        },
        hasPercentages: {
          type: "boolean",
          description: "Whether the slide presents percentage/KPI metrics."
        },
        isCover: {
          type: "boolean",
          description: "Whether this slide is the cover slide."
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "list_studio_decks",
    description:
      "Scan examples/*.json and return all available Slide Atelier decks (id, label, page count, style, and preview URL http://127.0.0.1:8765/index.html).",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "import_template_pptx",
    description:
      "Decompose any external .pptx template (e.g., a Canva design exported as .pptx) using PowerPoint COM into background JPGs + positioned editable slots, and register it in templates/index.json.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: {
          type: "string",
          description: "Path to the .pptx template file."
        },
        name: {
          type: "string",
          description: "Optional display name for the imported template."
        }
      },
      required: ["filePath"],
      additionalProperties: false
    }
  }
];

function sendMessage(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function sendResult(id, result) {
  sendMessage({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  sendMessage({ jsonrpc: "2.0", id: id ?? null, error });
}

async function handleRequest(req) {
  if (!req || typeof req !== "object" || req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    if (req && req.id !== undefined) {
      sendError(req.id, -32600, "Invalid Request");
    }
    return;
  }

  const isNotification = req.id === undefined || req.id === null;
  const { id, method, params } = req;

  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return;
  }

  if (method === "initialize") {
    const requestedVersion = params?.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
      ? requestedVersion
      : "2024-11-05";
    sendResult(id, {
      protocolVersion,
      capabilities: {
        tools: { listChanged: false }
      },
      serverInfo: {
        name: "slide-atelier-mcp",
        version: "1.0.0"
      },
      instructions:
        "Slide Atelier MCP server: inspect design tokens & layouts, list studio decks, get layout recommendations, parse source files, and save/validate decks."
    });
    return;
  }

  if (method === "ping") {
    if (!isNotification) sendResult(id, {});
    return;
  }

  if (method === "tools/list") {
    if (!isNotification) sendResult(id, { tools: TOOLS });
    return;
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};

    let outcome;
    try {
      switch (toolName) {
        case "list_design_system":
          outcome = handleListDesignSystem(toolArgs);
          break;
        case "parse_source_file":
          outcome = await handleParseSourceFile(toolArgs);
          break;
        case "save_and_validate_deck":
          outcome = await handleSaveAndValidateDeck(toolArgs);
          break;
        case "suggest_layout_for_slide":
          outcome = handleSuggestLayoutForSlide(toolArgs);
          break;
        case "list_studio_decks":
          outcome = handleListStudioDecks();
          break;
        case "import_template_pptx":
          outcome = await handleImportTemplatePptx(toolArgs);
          break;
        default:
          if (!isNotification) {
            sendError(id, -32602, `Unknown tool: ${String(toolName)}`);
          }
          return;
      }
    } catch (err) {
      outcome = {
        isError: true,
        result: { error: err?.message || String(err) }
      };
    }

    if (!isNotification) {
      const payload = {
        content: [
          {
            type: "text",
            text: typeof outcome.result === "string"
              ? outcome.result
              : JSON.stringify(outcome.result, null, 2)
          }
        ]
      };
      if (outcome.isError) payload.isError = true;
      sendResult(id, payload);
    }
    return;
  }

  if (!isNotification) {
    sendError(id, -32601, `Method not found: ${method}`);
  }
}

let buffer = "";
let chain = Promise.resolve();

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, "").trim();
    if (!line) continue;
    chain = chain.then(async () => {
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch (err) {
        sendError(null, -32700, `Parse error: ${err.message}`);
        return;
      }
      await handleRequest(parsed);
    });
  }
});

process.stdin.on("end", () => {
  const trailing = buffer.replace(/\r$/, "").trim();
  if (trailing) {
    chain = chain.then(async () => {
      try {
        await handleRequest(JSON.parse(trailing));
      } catch (err) {
        sendError(null, -32700, `Parse error: ${err.message}`);
      }
    });
  }
  chain.finally(() => process.exit(0));
});
