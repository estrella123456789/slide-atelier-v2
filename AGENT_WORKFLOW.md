# AGENT_WORKFLOW.md — AI Agent 簡報生成與發布 SOP

> 本指南提供 Antigravity / AI Agent 從原始素材（PDF / Word / Markdown / 網頁 URL）一路產出、驗證、註冊並預覽匯出 `.pptx` 的標準作業流程。詳細視覺與欄位規則請同步參閱 [`AGENTS.md`](AGENTS.md) 與 [`DESIGN_CATALOG.md`](DESIGN_CATALOG.md)。

---

## 流程總覽

```text
原始素材 (PDF / Word / MD / URL)
  → 1. 全文解析與彈性大綱規劃 (每頁 1–5 個要點)
  → 2. 風格鎖定與版面配對 (4 套風格 × 30 種版面)
  → 3. 視覺素材準備 (fetch-images.py 或 AI 生圖 → assets/<topic-id>/)
  → 4. 產出 Canonical Slide JSON (examples/<topic-id>.json)
  → 5. 契約驗證與主題註冊 (validate-deck.cjs → register-topic.cjs)
  → 6. 工作室預覽與 .pptx 匯出驗收
```

---

## 步驟 1：全文解析與大綱規劃

1. **完整讀懂來源**：擷取原始 PDF、Word、Markdown 或網頁的真實數據、專有名詞、時間線與對比結構，**嚴禁憑空編造數值、年份或文獻來源**。
2. **決定頁數與結論式標題**：每頁 `title` 必須是一句話講清結論，搭配簡短 `sub`（背景補充）與 `summary`（收斂核心，可用 `**重點詞**` 強調）。
3. **彈性安排要點數（`points`）**：
   - **封面頁**：`0` 個要點（極簡主標）或 `1–5` 個導讀章節卡皆可。
   - **內頁**：依內容密度彈性安排 **1–5 個要點**（常見為 3–4 個）；每個要點包含 `title`（2–6 字關鍵詞）、`stat`（關鍵字或真實指標）、`desc`（精煉說明）與 `action`（具體作法或結論）。
4. **保持乾淨內容**：投影片文字與 JSON 中**不得夾帶系統內部詞彙或製程標記**（如 `LLM Wiki`、`Wiki 對應`、`W01`、`事實查核`、`科學防呆`、`Wikimedia`）。

---

## 步驟 2：風格鎖定與版面規劃

1. **選擇 1 套風格預設（`preferredStyle`）**：
   - `editorial-magazine`：人文雜誌編輯風（文化策展、品牌敘事、專題導讀）
   - `botanical-line`：自然方格線繪風（方法論、工作坊、流程拆解）
   - `academic-thesis`：經典學術簡報風（研究報告、論文發表、科學數據）
   - `keynote-dark`：科技發表會暗黑風（產品發表、系統架構、募資企劃）
2. **逐頁選擇最適版面（`mode`）**：
   - 所有可用版面定義於 [`engine/renderer.js`](engine/renderer.js) 的 `COMPOUND_LAYOUTS`（共 30 種）。
   - 依內容性質配對：
     - 封面 / 過場：`cover-centered`、`cover-split-photo`、`section-monolith`
     - 條列 / 多欄：`banner-3-rows`、`three-col-defense`、`bento-1-3`、`grid-2x2-headers`
     - 比較 / 對照：`before-after-compare`、`dual-nested-stat`
     - 數據 / 矩陣：`bars-insight-split`、`matrix-table-split`、`vertical-columns-split`、`donut-kpi-cards`
     - 時間軸 / 流程：`horizontal-timeline`、`chevron-pipeline`、`snake-flow-8`
     - 圖文故事：`photo-story-split`、`cover-split-photo`
   - 僅在來源具備真實對應資料時才填寫 `dualGroups`、`matrixTable` 或 `r2Bars`，其餘留空由引擎自動降級渲染。

---

## 步驟 3：視覺素材準備（選用）

若簡報頁面使用圖文版面（如 `cover-split-photo`、`photo-story-split`），必須先將圖片下載或生成至專案本機目錄 `assets/<topic-id>/`，**不可直接使用未下載的外部 URL**。

- **方式 A：使用 Wikimedia / Wikipedia 抓圖腳本**
  ```bash
  python tools/fetch-images.py --topic <topic-id> --queries "Query 1" "Query 2"
  ```
  - 腳本會自動加上標準 `User-Agent` 並以 `1.5` 秒間隔限流抓取，將圖檔存至 `assets/<topic-id>/`，並產生 `assets/<topic-id>/manifest.json`（含本機相對路徑 `assets/<topic-id>/<file>` 與圖說 metadata）。
- **方式 B：AI 生成或自備圖片**
  - 將 `.png` / `.jpg` / `.webp` 放入 `assets/<topic-id>/`。
- **JSON 引用格式**：在頁面物件填入 `"image": "assets/<topic-id>/<file>"`（或 `"./assets/<topic-id>/<file>"`）；無圖頁面填入 `"image": null`。

---

## 步驟 4：撰寫 Canonical Slide JSON

在 `examples/<topic-id>.json` 建立標準化 JSON，必填頂層欄位如下：

```json
{
  "id": "<topic-id>",
  "label": "選單顯示名稱（含頁數）",
  "shortLabel": "短名稱（匯出檔名用）",
  "preferredStyle": "academic-thesis",
  "title": "整份簡報的結論式主標題",
  "chapters": ["章節一", "章節二", "章節三"],
  "sources": [
    { "title": "原始資料名稱", "url": "https://example.org/source" }
  ],
  "pages": [
    {
      "mode": "cover-centered",
      "kicker": "TOPIC BRIEF",
      "title": "封面主標題",
      "sub": "一句話說明核心脈絡",
      "points": [],
      "image": null
    },
    {
      "mode": "three-col-defense",
      "kicker": "01 · 核心發現",
      "title": "結論式內頁標題",
      "sub": "背景補充說明",
      "summary": "收斂結論，可用 **重點詞** 強調。",
      "points": [
        { "num": "01", "title": "要點標題", "stat": "關鍵指標", "desc": "精煉說明", "action": "具體結論" }
      ],
      "image": null
    }
  ]
}
```

---

## 步驟 5：自動化驗證與主題註冊

完成 JSON 後，務必依序執行以下兩支工具腳本：

1. **驗證簡報契約與四風格渲染**
   ```bash
   node tools/validate-deck.cjs examples/<topic-id>.json
   ```
   - 檢查項目：必要欄位、版面 `mode` 是否存在於 `COMPOUND_LAYOUTS`、`points` 數量（封面 `0–5`、內頁 `1–5`）、`image` 路徑是否存在於硬碟、4 套風格切換渲染無 `undefined` / `NaN`、無禁用的製程外洩字詞。
   - 若不帶參數執行 `node tools/validate-deck.cjs`，則會批次檢查 `examples/*.json`（排除示範測試檔 `rules-demo.json` 與 `review-checklist.json`）。

2. **註冊至工作室選單**
   ```bash
   node tools/register-topic.cjs examples/<topic-id>.json
   ```
   - 腳本會先執行完整驗證；通過後才會安全將 `"<topic-id>.json"` 寫入 [`engine/topics.js`](engine/topics.js) 的載入清單（若已存在則自動跳過，具冪等性）。

---

## 步驟 6：工作室預覽與 `.pptx` 匯出驗收

1. **啟動本機伺服器預覽**：
   ```bash
   python -m http.server 8765
   ```
   開啟 `http://127.0.0.1:8765/`，切換目標主題並檢查各頁切換版面與 4 套風格是否正常。
2. **自動化視覺／字體稽核**（視需要執行）：
   ```bash
   node tools/browser-audit.mjs
   node tools/typography-audit.mjs
   ```
3. **實際 `.pptx` 匯出檢查**：
   - 於工作室頁面點擊匯出 `.pptx`，用 PowerPoint 開啟確認字級、換行、表格邊框與圖片比例無誤後即完成發布。
