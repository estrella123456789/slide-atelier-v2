/* ==========================================================================
   Slide Atelier — Live WebGL Shader Studio (window.SlideShaderStudio)
   Powered by open-source @paper-design/shaders (Apache 2.0)
   6 studio-grade animated shader themes rendered behind frosted glass cards.
   ========================================================================== */
(function (root) {
  "use strict";

  const SHADERS = [
    {
      id: "shader-aurora",
      name: "極光流體 Mesh",
      subtitle: "深藍 × 冰青 × 紫光",
      type: "mesh",
      dark: true,
      colors: ["#0B1226", "#1D4ED8", "#06B6D4", "#7C3AED"],
      fallbackCss: "radial-gradient(circle at 20% 25%, #1d4ed8 0%, transparent 48%), radial-gradient(circle at 80% 70%, #06b6d4 0%, transparent 46%), radial-gradient(circle at 60% 20%, #7c3aed 0%, transparent 45%), #0b1226",
      params: { distortion: 0.72, swirl: 0.45, grainMixer: 0.08, grainOverlay: 0.06, speed: 0.25 },
      theme: {
        bg: "#0B1226",
        surface: "rgba(15, 23, 42, 0.72)",
        text: "#F8FAFC",
        muted: "#CBD5E1",
        primary: "#38BDF8",
        accent: "#C084FC",
        border: "rgba(255, 255, 255, 0.18)",
        pillBg: "rgba(56, 189, 248, 0.22)",
        pillFg: "#F8FAFC",
        dark: true,
        hasBgArt: true,
        barStyle: "top",
        radius: "12px",
        fontHead: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
        fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
      }
    },
    {
      id: "shader-sunset",
      name: "暖光絲絨 Mesh",
      subtitle: "奶油 × 陶土 × 琥珀",
      type: "mesh",
      dark: false,
      colors: ["#FAF4EC", "#F7D7C4", "#E07A5F", "#F2CC8F"],
      fallbackCss: "radial-gradient(circle at 15% 20%, #f7d7c4 0%, transparent 50%), radial-gradient(circle at 85% 75%, #e07a5f 0%, transparent 48%), radial-gradient(circle at 70% 15%, #f2cc8f 0%, transparent 45%), #faf4ec",
      params: { distortion: 0.62, swirl: 0.35, grainMixer: 0.14, grainOverlay: 0.08, speed: 0.22 },
      theme: {
        bg: "#FAF4EC",
        surface: "rgba(255, 253, 249, 0.86)",
        text: "#2B1E16",
        muted: "#644A3A",
        primary: "#B44A2C",
        accent: "#8C5A16",
        border: "rgba(43, 30, 22, 0.14)",
        pillBg: "rgba(180, 74, 44, 0.12)",
        pillFg: "#8D361E",
        dark: false,
        hasBgArt: true,
        barStyle: "left",
        radius: "12px",
        fontHead: "'Noto Serif TC', 'Georgia', serif",
        fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
      }
    },
    {
      id: "shader-warp",
      name: "深空翡翠 Mesh",
      subtitle: "曜石黑 × 翡翠 × 電青",
      type: "mesh",
      dark: true,
      colors: ["#061114", "#0D9488", "#0284C7", "#14B8A6"],
      fallbackCss: "radial-gradient(circle at 25% 75%, #0d9488 0%, transparent 48%), radial-gradient(circle at 80% 25%, #0284c7 0%, transparent 46%), #061114",
      params: { distortion: 0.85, swirl: 0.58, grainMixer: 0.09, grainOverlay: 0.07, speed: 0.24 },
      theme: {
        bg: "#061114",
        surface: "rgba(6, 20, 24, 0.74)",
        text: "#F8FAFC",
        muted: "#CBD5E1",
        primary: "#2DD4BF",
        accent: "#38BDF8",
        border: "rgba(255, 255, 255, 0.18)",
        pillBg: "rgba(45, 212, 191, 0.20)",
        pillFg: "#F8FAFC",
        dark: true,
        hasBgArt: true,
        barStyle: "top",
        radius: "12px",
        fontHead: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
        fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
      }
    },
    {
      id: "shader-arctic",
      name: "冰川極簡 Mesh",
      subtitle: "極簡白 × 霧藍 × 銀灰",
      type: "mesh",
      dark: false,
      colors: ["#F8FAFC", "#DBEAFE", "#BAE6FD", "#E2E8F0"],
      fallbackCss: "radial-gradient(circle at 20% 20%, #dbeafe 0%, transparent 50%), radial-gradient(circle at 80% 80%, #bae6fd 0%, transparent 52%), #f8fafc",
      params: { distortion: 0.55, swirl: 0.30, grainMixer: 0.06, grainOverlay: 0.04, speed: 0.18 },
      theme: {
        bg: "#F8FAFC",
        surface: "rgba(255, 255, 255, 0.88)",
        text: "#0F172A",
        muted: "#475569",
        primary: "#1D4ED8",
        accent: "#0369A1",
        border: "rgba(15, 23, 42, 0.12)",
        pillBg: "rgba(29, 78, 216, 0.10)",
        pillFg: "#1E40AF",
        dark: false,
        hasBgArt: true,
        barStyle: "top",
        radius: "12px",
        fontHead: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
        fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
      }
    },
    {
      id: "shader-berry",
      name: "暗莓霓虹 Fluid",
      subtitle: "酒紅莓 × 玫瑰 × 暮金",
      type: "mesh",
      dark: true,
      colors: ["#220A1E", "#9D174D", "#C2410C", "#6B21A8"],
      fallbackCss: "radial-gradient(circle at 20% 30%, #9d174d 0%, transparent 48%), radial-gradient(circle at 80% 70%, #c2410c 0%, transparent 46%), radial-gradient(circle at 75% 20%, #6b21a8 0%, transparent 44%), #220a1e",
      params: { distortion: 0.80, swirl: 0.52, grainMixer: 0.10, grainOverlay: 0.08, speed: 0.24 },
      theme: {
        bg: "#220A1E",
        surface: "rgba(28, 12, 26, 0.72)",
        text: "#FDF2F8",
        muted: "#E2CAD8",
        primary: "#F9A8D4",
        accent: "#FDBA74",
        border: "rgba(255, 255, 255, 0.20)",
        pillBg: "rgba(249, 168, 212, 0.22)",
        pillFg: "#FFF1F2",
        dark: true,
        hasBgArt: true,
        barStyle: "left",
        radius: "12px",
        fontHead: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif",
        fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
      }
    },
    {
      id: "shader-forest",
      name: "森林晨霧 Mesh",
      subtitle: "羊皮紙 × 鼠尾草 × 深林",
      type: "mesh",
      dark: false,
      colors: ["#F4F6F0", "#DCE5D8", "#95B09B", "#4F7961"],
      fallbackCss: "radial-gradient(circle at 18% 22%, #dce5d8 0%, transparent 52%), radial-gradient(circle at 85% 78%, #95b09b 0%, transparent 48%), #f4f6f0",
      params: { distortion: 0.58, swirl: 0.32, grainMixer: 0.12, grainOverlay: 0.06, speed: 0.20 },
      theme: {
        bg: "#F4F6F0",
        surface: "rgba(255, 253, 249, 0.88)",
        text: "#182920",
        muted: "#425A4D",
        primary: "#1B4332",
        accent: "#3F6212",
        border: "rgba(24, 41, 32, 0.14)",
        pillBg: "rgba(27, 67, 50, 0.11)",
        pillFg: "#1B4332",
        dark: false,
        hasBgArt: true,
        barStyle: "left",
        radius: "12px",
        fontHead: "'Noto Serif TC', 'Georgia', serif",
        fontBody: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
      }
    }
  ];

  const activeMounts = new WeakMap();
  const globalMounts = new Set();

  function getShader(id) {
    return SHADERS.find((s) => s.id === id) || null;
  }

  function isShaderId(id) {
    return typeof id === "string" && id.startsWith("shader-") && Boolean(getShader(id));
  }

  function getTheme(id) {
    const s = getShader(id);
    return s ? { ...s.theme } : null;
  }

  function disposeEl(host) {
    if (!host) return;
    const prev = activeMounts.get(host);
    if (prev && typeof prev.dispose === "function") {
      try { prev.dispose(); } catch {}
      globalMounts.delete(prev);
      activeMounts.delete(host);
    }
  }

  function disposeAll() {
    for (const m of Array.from(globalMounts)) {
      try { m.dispose(); } catch {}
      globalMounts.delete(m);
    }
  }

  function buildUniforms(ps, def) {
    const sizing = {
      ...(ps.defaultPatternSizing || {}),
      u_fit: ps.ShaderFitOptions ? ps.ShaderFitOptions.cover : 2,
      u_scale: 1,
      u_rotation: 0,
      u_offsetX: 0,
      u_offsetY: 0,
      u_originX: 0.5,
      u_originY: 0.5,
      u_worldWidth: 1280,
      u_worldHeight: 720
    };
    const colors = def.colors.map((c) => ps.getShaderColorFromString(c));
    if (def.type === "grain") {
      return {
        ...sizing,
        u_noiseTexture: ps.getShaderNoiseTexture(),
        u_colorBack: ps.getShaderColorFromString(def.colorBack || "#F8FAFC"),
        u_colors: colors,
        u_colorsCount: colors.length,
        u_softness: def.params.softness ?? 0.7,
        u_intensity: def.params.intensity ?? 0.45,
        u_noise: def.params.noise ?? 0.12,
        u_shape: def.params.shape ?? 6
      };
    }
    if (def.type === "warp") {
      return {
        ...sizing,
        u_noiseTexture: ps.getShaderNoiseTexture(),
        u_colors: colors,
        u_colorsCount: colors.length,
        u_proportion: def.params.proportion ?? 0.46,
        u_softness: def.params.softness ?? 0.82,
        u_shape: def.params.shape ?? 1,
        u_shapeScale: def.params.shapeScale ?? 0.28,
        u_distortion: def.params.distortion ?? 0.36,
        u_swirl: def.params.swirl ?? 0.55,
        u_swirlIterations: def.params.swirlIterations ?? 6
      };
    }
    return {
      ...sizing,
      u_colors: colors,
      u_colorsCount: colors.length,
      u_distortion: def.params.distortion ?? 0.7,
      u_swirl: def.params.swirl ?? 0.45,
      u_grainMixer: def.params.grainMixer ?? 0.08,
      u_grainOverlay: def.params.grainOverlay ?? 0.06
    };
  }

  function mountOnSlide(slideRoot, shaderId, opts = {}) {
    const def = getShader(shaderId);
    if (!slideRoot || !def) return null;
    const oldHost = slideRoot.querySelector("[data-shader-host]");
    if (oldHost) {
      disposeEl(oldHost);
      oldHost.remove();
    }

    const host = document.createElement("div");
    host.setAttribute("data-shader-host", def.id);
    host.style.cssText = `position:absolute;inset:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:0;background:${def.fallbackCss};`;
    slideRoot.style.position = slideRoot.style.position || "relative";
    slideRoot.insertBefore(host, slideRoot.firstChild);

    const ps = root.PaperShaders;
    if (!ps || !ps.ShaderMount) return { mode: "css-fallback", host };

    let frag = ps.meshGradientFragmentShader;
    if (def.type === "grain") frag = ps.grainGradientFragmentShader;
    else if (def.type === "warp") frag = ps.warpFragmentShader;

    try {
      const uniforms = buildUniforms(ps, def);
      const speed = opts.staticFrame ? 0 : (def.params.speed ?? 0.22);
      const frame = typeof opts.frame === "number" ? opts.frame : 4200;
      const mount = new ps.ShaderMount(
        host,
        frag,
        uniforms,
        { preserveDrawingBuffer: true, alpha: false, antialias: false },
        speed,
        frame,
        1
      );
      const canvas = host.querySelector("canvas");
      if (canvas) {
        canvas.setAttribute("data-shader-canvas", def.id);
        canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
      }
      // Subtle readability scrim so frosted glass cards always stay razor-sharp
      const scrim = document.createElement("div");
      scrim.style.cssText = `position:absolute;inset:0;pointer-events:none;background:${def.dark ? "rgba(6,10,20,0.22)" : "rgba(255,255,255,0.16)"};`;
      host.appendChild(scrim);

      activeMounts.set(host, mount);
      globalMounts.add(mount);
      return { mode: "webgl", host, mount, canvas };
    } catch {
      return { mode: "css-fallback", host };
    }
  }

  root.SlideShaderStudio = {
    SHADERS,
    getShader,
    isShaderId,
    getTheme,
    mountOnSlide,
    disposeEl,
    disposeAll
  };
})(typeof window !== "undefined" ? window : globalThis);
