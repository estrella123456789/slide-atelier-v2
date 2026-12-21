#!/usr/bin/env node
// Run with: node tools/validate-deck.cjs [path/to/deck.json ...]
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const EXCLUDED_EXAMPLES = new Set(["rules-demo.json", "review-checklist.json"]);
const META_LEAKAGE_TERMS = ["LLM Wiki", "Wiki 對應", "W01", "事實查核", "科學防呆", "Wikimedia"];

function loadRenderer() {
  const storage = new Map();
  const context = vm.createContext({
    window: {},
    localStorage: {
      getItem: (k) => storage.get(k) || null,
      setItem: (k, v) => storage.set(k, v)
    },
    console
  });
  for (const file of ["template-svgs.js", "content-state.js", "renderer.js"]) {
    const fullPath = path.join(ROOT, "engine", file);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), context, { filename: fullPath });
  }
  return context.window.SlideRenderer;
}

function findMetaLeakage(value, jsonPath = "$", hits = []) {
  if (typeof value === "string") {
    for (const term of META_LEAKAGE_TERMS) {
      if (value.includes(term)) {
        hits.push(`${jsonPath} contains forbidden term "${term}"`);
      }
    }
    return hits;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => findMetaLeakage(item, `${jsonPath}[${idx}]`, hits));
    return hits;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      findMetaLeakage(v, `${jsonPath}.${k}`, hits);
    }
  }
  return hits;
}

function resolveInputPath(inputPath) {
  const fromCwd = path.resolve(process.cwd(), inputPath);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(ROOT, inputPath);
}

function isInsideRoot(targetPath) {
  const rel = path.relative(ROOT, targetPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function validateDeckFile(filePath, SR) {
  const renderer = SR || loadRenderer();
  const validLayouts = new Set(renderer.COMPOUND_LAYOUTS.map((l) => l.id));
  const validStyles = new Set(renderer.STYLE_PRESETS.map((s) => s.id));
  const errors = [];

  if (!fs.existsSync(filePath)) {
    return { ok: false, filePath, errors: [`File not found: ${filePath}`] };
  }

  let deck;
  try {
    deck = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return { ok: false, filePath, errors: [`Invalid JSON: ${err.message}`] };
  }

  if (!deck || typeof deck !== "object" || Array.isArray(deck)) {
    return { ok: false, filePath, errors: ["Root value must be a JSON object"] };
  }

  for (const field of ["id", "label", "shortLabel", "preferredStyle", "title"]) {
    if (typeof deck[field] !== "string" || !deck[field].trim()) {
      errors.push(`Missing or empty top-level string field: "${field}"`);
    }
  }

  if (typeof deck.preferredStyle === "string" && deck.preferredStyle.trim() && !validStyles.has(deck.preferredStyle)) {
    errors.push(`Invalid preferredStyle "${deck.preferredStyle}" (allowed: ${Array.from(validStyles).join(", ")})`);
  }

  if (!Array.isArray(deck.pages) || deck.pages.length === 0) {
    errors.push('Top-level "pages" must be a non-empty array');
  }

  const leakageHits = findMetaLeakage(deck);
  for (const hit of leakageHits) {
    errors.push(`Meta-leakage detected: ${hit}`);
  }

  if (Array.isArray(deck.pages)) {
    deck.pages.forEach((page, idx) => {
      const pageLabel = `pages[${idx}]`;
      if (!page || typeof page !== "object" || Array.isArray(page)) {
        errors.push(`${pageLabel} must be an object`);
        return;
      }

      if (typeof page.mode !== "string" || !validLayouts.has(page.mode)) {
        errors.push(`${pageLabel}.mode "${page.mode}" is not in SlideRenderer.COMPOUND_LAYOUTS`);
      }

      if (typeof page.title !== "string" || !page.title.trim()) {
        errors.push(`${pageLabel}.title must be a non-empty string`);
      }

      const isCover = idx === 0 || (typeof page.mode === "string" && page.mode.startsWith("cover-"));
      const points = page.points === undefined && isCover ? [] : page.points;
      if (!Array.isArray(points)) {
        errors.push(`${pageLabel}.points must be an array`);
      } else {
        const minPoints = isCover ? 0 : 1;
        const maxPoints = 5;
        if (points.length < minPoints || points.length > maxPoints) {
          errors.push(`${pageLabel}.points length ${points.length} out of range (${minPoints}..${maxPoints})`);
        }
        points.forEach((pt, pIdx) => {
          if (!pt || typeof pt !== "object" || typeof pt.title !== "string" || !pt.title.trim()) {
            errors.push(`${pageLabel}.points[${pIdx}] must be an object with a non-empty "title"`);
          }
        });
      }

      if (page.image !== undefined && page.image !== null && page.image !== "") {
        if (typeof page.image !== "string") {
          errors.push(`${pageLabel}.image must be a string or null`);
        } else if (/^(?:https?:)?\/\//i.test(page.image) || /^data:/i.test(page.image)) {
          errors.push(`${pageLabel}.image must be a local path under project root, got "${page.image}"`);
        } else {
          const cleanRel = page.image.replace(/^\.\//, "");
          const resolvedImg = path.resolve(ROOT, cleanRel);
          if (!isInsideRoot(resolvedImg)) {
            errors.push(`${pageLabel}.image resolves outside project root: "${page.image}"`);
          } else if (!fs.existsSync(resolvedImg) || !fs.statSync(resolvedImg).isFile()) {
            errors.push(`${pageLabel}.image file not found on disk: "${page.image}"`);
          }
        }
      }
    });
  }

  if (typeof deck.id === "string" && deck.id.trim() && Array.isArray(deck.pages) && deck.pages.length > 0) {
    renderer.registerCustomTopic(deck);
    for (const preset of renderer.STYLE_PRESETS) {
      let plan;
      try {
        plan = renderer.getDeckPlan(preset.templateId, {}, deck.id);
      } catch (err) {
        errors.push(`getDeckPlan failed for style "${preset.id}": ${err.message}`);
        continue;
      }
      if (!Array.isArray(plan) || plan.length !== deck.pages.length) {
        errors.push(`getDeckPlan length mismatch for style "${preset.id}"`);
        continue;
      }
      plan.forEach((slideData, idx) => {
        let html = "";
        try {
          html = renderer.renderSlideInner(preset.templateId, slideData);
        } catch (err) {
          errors.push(`renderSlideInner threw on pages[${idx}] (${preset.id}): ${err.message}`);
          return;
        }
        if (typeof html !== "string" || !html.trim()) {
          errors.push(`renderSlideInner returned empty output on pages[${idx}] (${preset.id})`);
          return;
        }
        if (/undefined|NaN/.test(html)) {
          errors.push(`Rendered HTML contains "undefined" or "NaN" on pages[${idx}] (${preset.id})`);
        }
        for (const term of META_LEAKAGE_TERMS) {
          if (html.includes(term)) {
            errors.push(`Rendered HTML contains forbidden term "${term}" on pages[${idx}] (${preset.id})`);
          }
        }
      });
    }
  }

  return {
    ok: errors.length === 0,
    filePath,
    id: deck.id || null,
    pages: Array.isArray(deck.pages) ? deck.pages.length : 0,
    preferredStyle: deck.preferredStyle || null,
    errors
  };
}

function collectDefaultTargets() {
  const examplesDir = path.join(ROOT, "examples");
  if (!fs.existsSync(examplesDir)) return [];
  return fs
    .readdirSync(examplesDir)
    .filter((name) => name.endsWith(".json") && !EXCLUDED_EXAMPLES.has(name))
    .sort()
    .map((name) => path.join(examplesDir, name));
}

function main() {
  const args = process.argv.slice(2);
  const targets = args.length > 0 ? args.map(resolveInputPath) : collectDefaultTargets();

  if (targets.length === 0) {
    console.error("FAIL: No target deck JSON files found.");
    process.exit(1);
  }

  const SR = loadRenderer();
  let failedCount = 0;

  for (const target of targets) {
    const rel = path.relative(ROOT, target).replace(/\\/g, "/");
    const result = validateDeckFile(target, SR);
    if (result.ok) {
      console.log(`PASS  ${rel} (id=${result.id}, pages=${result.pages}, style=${result.preferredStyle})`);
    } else {
      failedCount += 1;
      console.error(`FAIL  ${rel}`);
      for (const err of result.errors) {
        console.error(`      - ${err}`);
      }
    }
  }

  const passedCount = targets.length - failedCount;
  if (failedCount > 0) {
    console.error(`\nFAIL: ${failedCount}/${targets.length} deck(s) failed validation.`);
    process.exit(1);
  }
  console.log(`\nPASS: ${passedCount}/${targets.length} deck(s) valid across all 4 style presets.`);
}

if (require.main === module) {
  main();
}

module.exports = {
  META_LEAKAGE_TERMS,
  loadRenderer,
  validateDeckFile
};
