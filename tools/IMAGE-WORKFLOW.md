# Slide Atelier 圖片與配圖工作流（3-Tier Pipeline）

為確保科學事實與歷史紀實不失真，同時兼顧簡報整體美感，所有主題簡報採用誠實分層的三階段配圖流程：

## Tier 1：真實照片抓取（優先）
- **適用對象**：科學標本、顯微影像、歷史人物與事件、真實裝置、藝術品實照、地理與太空影像。
- **工具**：`tools/fetch-images.py`（來源：Wikimedia Commons / Wikipedia API，保留授權與出處）。
- **原則**：**不以 AI 偽造真實世界照片或特定人物／作品外觀**。
- **範例**：
  ```powershell
  python tools/fetch-images.py --topic bio-art --queries "Eduardo Kac" "SymbioticA" "Ernst Haeckel"
  ```

## Tier 2：缺圖佔位 + 內建向量圖示（安全預設）
- **適用對象**：尚未補齊圖片、或以數據表格／流程結構為主的頁面。
- **行為**：引擎自動保留版面結構與留白佔位，搭配內建向量圖示維持視覺一致性，不中斷簡報輸出或 PPTX 匯出。

## Tier 3：封面氛圍圖／概念插畫 AI 生圖（補強）
- **適用對象**：
  - `hero-bg`：封面頁缺少戲劇感背景氛圍圖（16:9、無文字、左側預留標題安全負空間）。
  - `illustration`：抽象概念、光譜比較、倫理爭議或媒材矩陣總覽頁（無文字社論插畫，呼應簡報 `preferredStyle`）。
- **工具**：`tools/generate-image-plan.mjs`

### 1. 產生配圖計畫與雙語 AI 提示詞
```powershell
node tools/generate-image-plan.mjs examples/bio-art.json
```
可選參數：
- `--out <path>`：自訂輸出 JSON 路徑（預設為 `assets/<topicId>/image-plan.json`）。
- `--style "<style hint>"`：覆寫預設風格提示詞（例如 `--style "minimal ink wash editorial"`）。

輸出分類統計：
- `has-image`：已有 `page.image`（同步標註檔案是否存在 `imageExists`）。
- `hero-bg`：封面氛圍背景（輸出 EN / zh-TW Prompt）。
- `photo-fetch`：建議抓取真實照片（輸出可直接執行的 `fetch-images.py` 指令）。
- `illustration`：抽象概念插畫（輸出 EN / zh-TW Prompt）。

### 2. 匯入已取得或生成的圖片
取得圖片後，一鍵複製到 `assets/<topicId>/slide-<idx>.<ext>`、寫回 `page.image` 並驗證檔案存在：
```powershell
node tools/generate-image-plan.mjs --import examples/bio-art.json --slide 1 --file path/to/image.png
```
> 提示：此指令僅更新目標頁的 `image` 欄位，完整保留簡報 JSON 其他所有內容。
