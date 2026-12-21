import fs from "node:fs";
import path from "node:path";

const ROOT = "e:\\slide-atelier";
const IDS = fs.readdirSync(path.join(ROOT, "templates"))
  .filter((d) => /^cv\d+$/i.test(d) && fs.existsSync(path.join(ROOT, "templates", d, "scene.json")))
  .sort();
const SERIF_RE = /serif|pearl|perandory|sloop|playfair|cormorant|cinzel|merriweather|lora|baskerville|garamond|georgia|bodoni|didot|times|dm serif|crimson/i;

const mapFont = (name) => {
  const clean = String(name || "").trim();
  if (!clean) return "'Noto Sans TC', 'Microsoft JhengHei', sans-serif";
  return SERIF_RE.test(clean)
    ? "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif"
    : `'${clean}', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif`;
};

const blueprint = {
  generatedAt: new Date().toISOString(),
  policy: "STRICT_PER_SLIDE_SOURCE_ISOLATION — never borrow photos or text from other slides; secondary missing photo slots convert into same-page icon + supplemental point/summary cards.",
  totalTemplates: IDS.length,
  totalSlides: 0,
  templates: {}
};

for (const id of IDS) {
  const scenePath = path.join(ROOT, "templates", id, "scene.json");
  const scene = JSON.parse(fs.readFileSync(scenePath, "utf8"));
  const slides = (scene.slides || []).map((sl) => {
    const slots = Array.isArray(sl.slots) ? sl.slots : [];
    const tSlot = slots.find((x) => x.role === "title") || slots[0] || null;
    const bSlot = slots.find((x) => x.role === "sub" || /^pt-desc/.test(x.role || "")) || null;
    const rawImgs = (sl.images || []).filter((im) => Math.max(im.w || 0, im.h || 0) >= 80);
    const rankedImgs = [...rawImgs].sort((a, b) => (b.w * b.h) - (a.w * a.h));
    const hero = rankedImgs[0] || null;
    const secondary = rankedImgs.slice(1);
    const titleSizeRaw = tSlot?.fontSize ?? null;
    const titleSizeCjk = titleSizeRaw ? Math.min(54, Math.max(24, Math.round(titleSizeRaw * 0.62))) : null;

    return {
      uid: `${id}::${sl.slideIndex}`,
      slideIndex: sl.slideIndex,
      kind: sl.kind || "content",
      label: sl.label || "",
      background: {
        type: sl.background?.type || "solid",
        color: sl.background?.color || scene.theme?.bg || "#FFFFFF"
      },
      typography: {
        titleFontRaw: tSlot?.fontFamily || "",
        titleFontMapped: mapFont(tSlot?.fontFamily),
        titleSizeRaw,
        titleSizeCjk,
        titleColor: tSlot?.color || "",
        bodyFontRaw: bSlot?.fontFamily || "",
        bodyFontMapped: mapFont(bSlot?.fontFamily),
        bodySizeRaw: bSlot?.fontSize ?? null
      },
      imageSlots: {
        total: rankedImgs.length,
        heroSlot: hero ? { x: Math.round(hero.x), y: Math.round(hero.y), w: Math.round(hero.w), h: Math.round(hero.h) } : null,
        secondaryCount: secondary.length,
        secondarySlots: secondary.map((im) => ({ x: Math.round(im.x), y: Math.round(im.y), w: Math.round(im.w), h: Math.round(im.h) }))
      },
      textSlots: {
        count: slots.length,
        roles: slots.map((x) => x.role)
      },
      missingImageStrategy: rankedImgs.length === 0
        ? "text-only layout"
        : rankedImgs.length === 1
          ? "if page.image absent: center/re-balance text slots + inject same-page points[]"
          : "hero slot gets page.image; secondary slots without same-page photos become same-page icon + point/summary supplemental cards (zero cross-page photos)"
    };
  });

  blueprint.totalSlides += slides.length;
  blueprint.templates[id] = {
    name: scene.name || id,
    slideCount: slides.length,
    theme: scene.theme || {},
    slides
  };
}

const outPath = path.join(ROOT, "templates", "cv-blueprint.json");
fs.writeFileSync(outPath, JSON.stringify(blueprint, null, 2), "utf8");
console.log(`WROTE ${outPath} | templates=${blueprint.totalTemplates} | totalSlides=${blueprint.totalSlides}`);
