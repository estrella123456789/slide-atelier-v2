#!/usr/bin/env node
/**
 * Generate an honest, repeatable image & AI-prompt plan for any Slide Atelier deck,
 * or import a generated/fetched image back into a deck JSON cleanly.
 *
 * Usage:
 *   node tools/generate-image-plan.mjs <deck.json> [--out <path>] [--style "<style hint>"]
 *   node tools/generate-image-plan.mjs --import <deck.json> --slide <idx> --file <imagePath>
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const STYLE_PRESETS = {
  'botanical-line': {
    en: 'delicate botanical ink line-art merged with subtle scientific editorial watercolor wash, warm cream paper texture, fine muted sage, terracotta, and charcoal accents, museum-grade monograph aesthetic',
    zh: '細膩植物學鋼筆線稿結合淡雅科學編輯水彩暈染，溫暖米白紙張紋理，低飽和鼠尾草綠、赤陶與炭灰點綴，博物館專刊質感',
  },
  editorial: {
    en: 'refined magazine editorial illustration, crisp layered vector-and-grain textures, harmonious muted palette, poised architectural composition',
    zh: '精緻雜誌社論插畫風格，層次分明的向量與紙感顆粒，和諧低飽和配色，沉穩構圖',
  },
  minimal: {
    en: 'minimalist geometric editorial illustration, generous negative space, restrained two-tone palette with one warm accent, flat tactile grain finish',
    zh: '極簡幾何社論插畫，大面積留白，雙主色搭配單一暖色點綴，霧面柔和顆粒質感',
  },
  academic: {
    en: 'classic scientific monograph illustration, archival lithograph precision, clean hairline contours, balanced academic color palette on ivory ground',
    zh: '經典學術專論插畫，典藏石版畫般的精準線條，細緻輪廓，象牙底色上的平衡學術配色',
  },
  default: {
    en: 'modern editorial conceptual illustration, clean layered forms, soft natural lighting, subtle matte paper grain, cohesive muted palette',
    zh: '現代社論概念插畫，俐落分層造形，柔和自然光影，細緻霧面紙紋，統一的低飽和色調',
  },
};

const ABSTRACT_MODES = new Set([
  'before-after-compare',
  'matrix-table-split',
  'banner-3-rows',
  'kpi-grid',
  'summary-grid',
  'comparison-matrix',
  'quadrant-matrix',
]);

const PHOTO_PREFERRED_MODES = new Set([
  'photo-story-split',
  'full-bleed-photo',
  'split-photo',
  'gallery-split',
  'case-study-photo',
]);

const CONCEPTUAL_TITLE_RE =
  /(光譜|比較|矩陣|總覽|倫理|爭議|紅線|法規|框架|原則|策略|模型|兩難|治理|思辨|風險|趨勢|結論|摘要|matrix|overview|framework|ethics|governance|compare|spectrum|strategy|principle|policy)/i;

const CONCRETE_CUE_RE =
  /(解剖|海克爾|達文西|實驗室|實驗|培養皿|細菌|水母|黏菌|基因轉殖|螢光兔|人耳|雕塑|皮膚|組織|化石|標本|遺址|建築|太空|月球|望遠鏡|衛星|火山|博物館|典藏|裝置|先驅|演進軸|年表|歷史|人物|作品|生物反應器|晶片|神經元|器官|病毒|細胞|蛋白|dna|pcr|rna|crispr|moma|tate|siggraph|nasa|esa|nobel|諾貝爾|anatomy|specimen|artifact|sculpture|prototype|device|instrument|archive|expedition|telescope|rover|satellite|laboratory)/i;

const YEAR_OR_DATE_RE = /\b(1[4-9]\d{2}|20[0-2]\d)\b/;

const PROPER_TERM_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'under',
  'bio', 'art', 'bio-art', 'bioart', 'dna', 'rna', 'gfp', 'uv', 'ai', 'api', 'ph',
  'id', 'pdf', 'svg', 'png', 'jpg', 'usd', 'twd', 'ok', 'vs', 'etc',
  'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p',
  'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
  'python', 'linux', 'windows', 'summary', 'stats', 'mode', 'notes',
  'semi-living', 'plantimal', 'transgenic', 'erase', 'replace',
]);

function printUsage(exitCode = 1) {
  console.error(`Usage:
  Generate plan:
    node tools/generate-image-plan.mjs <deck.json> [--out <path>] [--style "<style hint>"]

  Import image into deck:
    node tools/generate-image-plan.mjs --import <deck.json> --slide <idx> --file <imagePath>`);
  process.exit(exitCode);
}

function sanitizeTopicId(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return cleaned || 'deck';
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function parseArgs(argv) {
  const args = {
    mode: 'plan',
    deckPath: null,
    outPath: null,
    styleHint: null,
    slideIdx: null,
    filePath: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      printUsage(0);
    } else if (token === '--import') {
      args.mode = 'import';
      args.deckPath = argv[++i] || null;
    } else if (token === '--out') {
      args.outPath = argv[++i] || null;
    } else if (token === '--style') {
      args.styleHint = argv[++i] || null;
    } else if (token === '--slide') {
      const raw = argv[++i];
      if (raw === undefined || !/^\d+$/.test(raw)) {
        console.error(`Error: --slide must be a non-negative integer index (got ${raw ?? 'nothing'}).`);
        process.exit(1);
      }
      args.slideIdx = Number.parseInt(raw, 10);
    } else if (token === '--file') {
      args.filePath = argv[++i] || null;
    } else if (!token.startsWith('--') && !args.deckPath) {
      args.deckPath = token;
    } else {
      console.error(`Error: Unknown or unexpected argument: ${token}`);
      printUsage(1);
    }
  }

  if (!args.deckPath) {
    console.error('Error: Missing <deck.json> path.');
    printUsage(1);
  }

  if (args.mode === 'import') {
    if (args.slideIdx === null || !args.filePath) {
      console.error('Error: --import mode requires both --slide <idx> and --file <imagePath>.');
      printUsage(1);
    }
  }

  return args;
}

function getSlidesContainer(deck) {
  if (Array.isArray(deck.pages)) return { key: 'pages', list: deck.pages };
  if (Array.isArray(deck.slides)) return { key: 'slides', list: deck.slides };
  throw new Error('Deck JSON must contain a "pages" or "slides" array.');
}

function resolveStyle(deck, styleHint) {
  if (styleHint && styleHint.trim()) {
    const clean = styleHint.trim();
    return {
      key: 'custom',
      en: clean,
      zh: `依指定視覺風格：「${clean}」`,
    };
  }
  const preferred = String(deck.preferredStyle || '').trim().toLowerCase();
  if (preferred && STYLE_PRESETS[preferred]) {
    return { key: preferred, ...STYLE_PRESETS[preferred] };
  }
  for (const [k, v] of Object.entries(STYLE_PRESETS)) {
    if (k !== 'default' && preferred.includes(k)) {
      return { key: k, ...v };
    }
  }
  if (preferred) {
    return {
      key: preferred,
      en: `${preferred} editorial visual style, refined muted color palette, clean balanced composition, tactile grain finish`,
      zh: `呼應簡報版型「${preferred}」之編輯插畫風格，低飽和和諧配色、構圖俐落並帶細緻紙感`,
    };
  }
  return { key: 'default', ...STYLE_PRESETS.default };
}

function collectSlideText(page) {
  const parts = [];
  if (page.kicker) parts.push(page.kicker);
  if (page.title) parts.push(page.title);
  if (page.sub) parts.push(page.sub);
  if (page.summary) parts.push(page.summary);
  if (page.notes) parts.push(page.notes);
  if (Array.isArray(page.points)) {
    for (const p of page.points) {
      if (p.title) parts.push(p.title);
      if (p.stat) parts.push(p.stat);
      if (p.desc) parts.push(p.desc);
      if (p.action) parts.push(p.action);
    }
  }
  if (Array.isArray(page.dualGroups)) {
    for (const g of page.dualGroups) {
      if (g.title) parts.push(g.title);
      if (g.summary) parts.push(g.summary);
    }
  }
  return parts.join(' ').replace(/\*\*/g, '');
}

function extractFetchQueries(page, deckTitle) {
  const titleText = String(page.title || '');
  const titleSub = [page.title, page.sub].filter(Boolean).join(' ');
  const pointTitles = Array.isArray(page.points)
    ? page.points.map((p) => p.title || '').join(' ')
    : '';
  const fullText = collectSlideText(page);
  const candidates = [];
  const seen = new Set();

  const addCandidate = (q) => {
    const cleaned = q
      .replace(/[《》「」『』()（）[\]{}:;.,!?]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned || cleaned.length < 4) return;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) return;
    const words = lower.split(' ');
    if (words.every((w) => PROPER_TERM_STOPWORDS.has(w) || /^\d+$/.test(w))) return;
    if (words.length === 1 && candidates.some((c) => c.toLowerCase().split(/\s+/).includes(lower))) return;
    seen.add(lower);
    candidates.push(cleaned);
  };

  // 1) Multi-word proper names / scientific binomials in title & sub (e.g., Eduardo Kac)
  const properRe = /\b([A-Z][a-zA-Z]+(?:\s+(?:[A-Z][a-zA-Z]+|[a-z]{4,})){1,2})\b/g;
  const extractProperPhrases = (source) => {
    properRe.lastIndex = 0;
    let match;
    while ((match = properRe.exec(source)) !== null) {
      const phrase = match[1].trim();
      const firstWord = phrase.split(/\s+/)[0].toLowerCase();
      if (['the', 'and', 'in', 'of', 'for', 'from', 'with'].includes(firstWord)) continue;
      if (/^(art|bio|slide|nasa|siggraph|bad award|ars electronica|biotechnology and art)$/i.test(phrase)) continue;
      addCandidate(phrase);
      if (candidates.length >= 3) break;
    }
  };
  extractProperPhrases(titleSub);

  // 2) Distinctive single proper nouns in title (e.g., SymbioticA, Stelarc)
  if (candidates.length < 3) {
    const singleProperRe = /\b([A-Z][a-zA-Z]{4,}(?:[A-Z][a-zA-Z]*)?)\b/g;
    let match;
    while ((match = singleProperRe.exec(titleText)) !== null) {
      const word = match[1];
      if (PROPER_TERM_STOPWORDS.has(word.toLowerCase())) continue;
      if (['genesis', 'alba'].includes(word.toLowerCase())) continue;
      addCandidate(word);
      if (candidates.length >= 3) break;
    }
  }

  // 3) High-signal Chinese historical/scientific anchors in title or point titles
  const anchorMap = [
    ['達文西', 'Leonardo da Vinci anatomy drawing'],
    ['海克爾', 'Ernst Haeckel Kunstformen der Natur'],
    ['黏菌', 'Physarum polycephalum slime mold'],
    ['水母', 'Aequorea victoria jellyfish GFP'],
    ['培養皿', 'agar art petri dish bacteria'],
    ['螢光', 'green fluorescent protein microscopy'],
    ['基因', 'DNA double helix molecular biology'],
    ['組織工程', 'tissue engineering scaffold laboratory'],
  ];
  for (const [zh, en] of anchorMap) {
    if (candidates.length >= 3) break;
    if (titleSub.includes(zh) || pointTitles.includes(zh)) {
      addCandidate(en);
    }
  }

  // 4) Specific English / Latin artwork or book names in 《...》 (skip overly generic single words)
  if (candidates.length < 3) {
    const primaryActor = candidates[0] || '';
    const bookMatches = fullText.match(/《([A-Za-z][A-Za-z0-9\s'&-]{3,40})》/g) || [];
    for (const m of bookMatches) {
      const inner = m.slice(1, -1).trim();
      if (!inner.includes(' ') && primaryActor) {
        addCandidate(`${primaryActor} ${inner}`);
      } else {
        addCandidate(inner);
      }
      if (candidates.length >= 3) break;
    }
  }

  // 5) Remaining multi-word proper names from body / notes
  if (candidates.length < 3) {
    extractProperPhrases(fullText);
  }

  // 6) Fallback: concise slide or deck title
  if (candidates.length === 0) {
    const cleanTitle = String(page.title || deckTitle || 'reference photo')
      .replace(/[：:｜|·].*$/, '')
      .trim()
      .slice(0, 32);
    addCandidate(cleanTitle);
  }

  return candidates.slice(0, 3);
}

function shellDoubleQuote(value) {
  return `"${String(value).replace(/["\\$`]/g, '\\$&')}"`;
}

function classifySlide(page, idx, deck) {
  const mode = String(page.mode || '').trim();
  const kind = String(page.kind || '').trim().toLowerCase();
  const imageVal = typeof page.image === 'string' ? page.image.trim() : '';

  if (imageVal) {
    const resolvedImg = path.isAbsolute(imageVal) ? imageVal : path.join(ROOT, imageVal);
    return {
      category: 'has-image',
      reason: '此頁已有指定圖片欄位（page.image）。',
      image: imageVal,
      imageExists: fs.existsSync(resolvedImg),
    };
  }

  const isCover = idx === 0 || kind === 'cover' || /^cover\b/i.test(mode);
  if (isCover) {
    return {
      category: 'hero-bg',
      reason: '封面頁缺少戲劇感背景氛圍圖，適合生成無文字的 16:9 寬景主視覺並預留標題安全留白。',
    };
  }

  const titleAndSub = [page.title, page.sub].filter(Boolean).join(' ');
  const fullText = collectSlideText(page);
  const isAbstractMode = ABSTRACT_MODES.has(mode);
  const isPhotoMode = PHOTO_PREFERRED_MODES.has(mode);
  const hasConceptualTitle = CONCEPTUAL_TITLE_RE.test(page.title || '');
  const hasConcreteCue = CONCRETE_CUE_RE.test(titleAndSub) || CONCRETE_CUE_RE.test(fullText);
  const yearMatches = fullText.match(new RegExp(YEAR_OR_DATE_RE.source, 'g')) || [];
  const hasProperArtworkOrPerson =
    /《[A-Za-z][A-Za-z0-9\s'&-]{3,}》/.test(fullText) ||
    /\b(Eduardo Kac|SymbioticA|Stelarc|Haeckel|Leonardo da Vinci|Peter Weibel|Joe Davis|Cortical Labs|Roger Tsien)\b/i.test(fullText);

  // Matrix / comparison / ethics / governance slides default to conceptual illustration
  if (isAbstractMode && (hasConceptualTitle || !hasProperArtworkOrPerson)) {
    return {
      category: 'illustration',
      reason: '此頁屬於結構比較、矩陣總覽或倫理思辨等抽象概念，適合使用與簡報調性一致的社論插畫。',
    };
  }

  // Concrete historical, scientific, specimen, or named-artwork/person slides should fetch real photos
  if (
    isPhotoMode ||
    hasProperArtworkOrPerson ||
    (yearMatches.length >= 2 && hasConcreteCue) ||
    (mode === 'horizontal-timeline' && (yearMatches.length >= 1 || hasConcreteCue)) ||
    (!hasConceptualTitle && hasConcreteCue && !isAbstractMode)
  ) {
    return {
      category: 'photo-fetch',
      reason: '涉及真實科學、歷史、人物或具體作品，應優先抓取真實照片／典藏影像，不應以 AI 偽造紀實畫面。',
    };
  }

  return {
    category: 'illustration',
    reason: '此頁以概念整理或抽象觀點為主，適合生成無文字的社論概念插畫強化視覺層次。',
  };
}

function summarizeVisualSubjects(page) {
  const raw = [];
  if (page.chapter) raw.push(page.chapter);
  if (Array.isArray(page.points)) {
    for (const p of page.points.slice(0, 3)) {
      if (p.title) raw.push(p.title.replace(/[《》]/g, ''));
    }
  }
  return raw.filter(Boolean).join(', ');
}

function buildHeroPrompts(page, deck, style) {
  const topic = deck.shortLabel || deck.title || 'presentation topic';
  const moodKeywords = summarizeVisualSubjects(page) || page.title || topic;
  const promptEn = [
    `Wide 16:9 cinematic hero background image representing "${topic}" (${page.title || ''})`,
    `evocative atmospheric visual motifs inspired by: ${moodKeywords}`,
    `style: ${style.en}`,
    'dramatic soft directional lighting, rich depth of field, subtle atmospheric haze',
    'composition: main visual interest anchored on the right third, generous clean negative space on the left and lower-left for slide title typography',
    'strictly no text, no letters, no numbers, no logos, no watermarks, no UI overlays',
  ].join(', ');

  const promptZh = [
    `16:9 寬螢幕電影感封面背景主視覺，主題：「${deck.title || topic}」`,
    `核心視覺意象延伸自：${moodKeywords}`,
    `風格設定：${style.zh}`,
    '戲劇化柔和側光、豐富景深與微弱氛圍霧感',
    '構圖要求：主視覺焦點置於右側三分之一，左側與左下預留大面積乾淨負空間以放置標題文字',
    '嚴格禁止出現任何文字、字母、數字、標誌、浮水印或介面元素',
  ].join('；');

  return {
    aspectRatio: '16:9',
    composition: '主體靠右，左側保留安全文字負空間（safe negative space）',
    noText: true,
    promptEn,
    promptZh,
  };
}

function buildIllustrationPrompts(page, deck, style) {
  const themes = summarizeVisualSubjects(page) || page.sub || page.title || '';
  const deckContext = deck.shortLabel || deck.title || '';
  const promptEn = [
    `Editorial conceptual illustration for a slide titled "${page.title || ''}" within a deck about "${deckContext}"`,
    `abstract visual metaphors inspired by: ${themes}`,
    `style: ${style.en}`,
    'balanced 16:9 widescreen layout with generous clean margins and cohesive color harmony',
    'subtle tactile depth, poetic yet disciplined visual storytelling suitable for an art-science lecture deck',
    'strictly no text, no labels, no callouts, no letters, no numbers, no watermarks, no charts with words',
  ].join(', ');

  const promptZh = [
    `社論概念插畫，搭配簡報主題「${deckContext}」之頁面「${page.title || ''}」`,
    `以抽象視覺隱喻呈現：${themes}`,
    `風格設定：${style.zh}`,
    '16:9 寬螢幕平衡構圖，四周保留乾淨留白與統一色調',
    '具細膩層次感與克制優雅的視覺敘事，適合作為專題演講簡報配圖',
    '嚴格禁止出現任何文字、標籤、說明框、字母、數字或浮水印',
  ].join('；');

  return {
    aspectRatio: '16:9',
    composition: '平衡留白，適合作為右側插圖或半版概念配圖',
    noText: true,
    promptEn,
    promptZh,
  };
}

function readJsonFile(absPath) {
  const raw = fs.readFileSync(absPath, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function runPlanMode(args) {
  const deckAbsPath = path.resolve(args.deckPath);
  if (!fs.existsSync(deckAbsPath)) {
    console.error(`Error: Deck file not found: ${deckAbsPath}`);
    process.exit(1);
  }

  const deck = readJsonFile(deckAbsPath);
  const { key: slidesKey, list: slides } = getSlidesContainer(deck);
  const topicId = sanitizeTopicId(
    deck.id || deck.topicId || path.basename(deckAbsPath, path.extname(deckAbsPath)),
  );
  const style = resolveStyle(deck, args.styleHint);

  const defaultOut = path.join(ROOT, 'assets', topicId, 'image-plan.json');
  const outAbsPath = args.outPath ? path.resolve(args.outPath) : defaultOut;

  const summary = {
    'has-image': 0,
    'hero-bg': 0,
    'photo-fetch': 0,
    illustration: 0,
  };

  const items = slides.map((page, idx) => {
    const cls = classifySlide(page, idx, deck);
    summary[cls.category] += 1;

    const entry = {
      slide: idx,
      slideNumber: idx + 1,
      mode: page.mode || null,
      chapter: page.chapter || null,
      title: page.title || '',
      category: cls.category,
      reason: cls.reason,
    };

    if (cls.category === 'has-image') {
      entry.image = cls.image;
      entry.imageExists = cls.imageExists;
    } else if (cls.category === 'hero-bg') {
      entry.aiPrompt = buildHeroPrompts(page, deck, style);
      entry.importCommand = `node tools/generate-image-plan.mjs --import ${toPosix(path.relative(ROOT, deckAbsPath))} --slide ${idx} --file <generated-image-path>`;
    } else if (cls.category === 'photo-fetch') {
      const queries = extractFetchQueries(page, deck.title);
      entry.suggestedQueries = queries;
      entry.fetchCommand = `python tools/fetch-images.py --topic ${topicId} --queries ${queries.map(shellDoubleQuote).join(' ')}`;
      entry.importCommand = `node tools/generate-image-plan.mjs --import ${toPosix(path.relative(ROOT, deckAbsPath))} --slide ${idx} --file <fetched-image-path>`;
    } else {
      entry.aiPrompt = buildIllustrationPrompts(page, deck, style);
      entry.importCommand = `node tools/generate-image-plan.mjs --import ${toPosix(path.relative(ROOT, deckAbsPath))} --slide ${idx} --file <generated-image-path>`;
    }

    return entry;
  });

  const plan = {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    topicId,
    deckPath: toPosix(path.relative(ROOT, deckAbsPath)),
    slidesKey,
    title: deck.title || '',
    preferredStyle: deck.preferredStyle || null,
    styleApplied: style,
    totalSlides: slides.length,
    summary,
    slides: items,
  };

  fs.mkdirSync(path.dirname(outAbsPath), { recursive: true });
  fs.writeFileSync(outAbsPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');

  console.log(`Image plan saved: ${outAbsPath}`);
  console.log(`Topic: ${topicId} (${slides.length} slides)`);
  console.log(
    `Summary: has-image=${summary['has-image']}, hero-bg=${summary['hero-bg']}, photo-fetch=${summary['photo-fetch']}, illustration=${summary.illustration}`,
  );
}

function runImportMode(args) {
  const deckAbsPath = path.resolve(args.deckPath);
  const srcImgAbsPath = path.resolve(args.filePath);

  if (!fs.existsSync(deckAbsPath)) {
    console.error(`Error: Deck file not found: ${deckAbsPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(srcImgAbsPath)) {
    console.error(`Error: Source image file not found: ${srcImgAbsPath}`);
    process.exit(1);
  }
  const srcStat = fs.statSync(srcImgAbsPath);
  if (!srcStat.isFile() || srcStat.size === 0) {
    console.error(`Error: Source image is not a valid non-empty file: ${srcImgAbsPath}`);
    process.exit(1);
  }

  const deck = readJsonFile(deckAbsPath);
  const { list: slides } = getSlidesContainer(deck);

  if (args.slideIdx < 0 || args.slideIdx >= slides.length) {
    console.error(`Error: Slide index ${args.slideIdx} out of range (0..${slides.length - 1}).`);
    process.exit(1);
  }

  const topicId = sanitizeTopicId(
    deck.id || deck.topicId || path.basename(deckAbsPath, path.extname(deckAbsPath)),
  );
  const ext = (path.extname(srcImgAbsPath) || '.png').toLowerCase();
  const destDir = path.join(ROOT, 'assets', topicId);
  const fileName = `slide-${args.slideIdx}${ext}`;
  const destAbsPath = path.join(destDir, fileName);
  const relImagePath = `assets/${topicId}/${fileName}`;

  fs.mkdirSync(destDir, { recursive: true });
  if (path.resolve(srcImgAbsPath) !== path.resolve(destAbsPath)) {
    fs.copyFileSync(srcImgAbsPath, destAbsPath);
  }

  if (!fs.existsSync(destAbsPath) || fs.statSync(destAbsPath).size === 0) {
    console.error(`Error: Verification failed — copied image missing or empty at ${destAbsPath}`);
    process.exit(1);
  }

  slides[args.slideIdx].image = relImagePath;
  fs.writeFileSync(deckAbsPath, `${JSON.stringify(deck, null, 2)}\n`, 'utf8');

  console.log(`Imported image: ${destAbsPath} (${fs.statSync(destAbsPath).size} bytes)`);
  console.log(`Updated ${deckAbsPath} -> slide ${args.slideIdx}.image = "${relImagePath}"`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'import') {
    runImportMode(args);
  } else {
    runPlanMode(args);
  }
}

main();
