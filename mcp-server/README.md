# Slide Atelier MCP Server

零外部相依（Zero-Dependency）的標準 Model Context Protocol（MCP）stdio 伺服器，採用純 Node.js（v22+）實作 JSON-RPC 2.0，讓 **Antigravity**、**Claude Desktop** 與 **Cursor** 可直接連接 `e:\slide-atelier` 簡報引擎。

## 環境需求

- Node.js `v22+`
- Python 3（僅 `parse_source_file` 工具解析 `.pptx` / `.docx` / `.pdf` / `.md` / `.txt` 時需要；解析 `.pdf` 需另裝 `pypdf`）

---

## 用戶端設定方式

請參考 [mcp-config.example.json](./mcp-config.example.json) 將設定貼入對應的 MCP 設定檔：

```json
{
  "mcpServers": {
    "slide-atelier": {
      "command": "node",
      "args": [
        "e:/slide-atelier/mcp-server/slide-atelier-mcp.mjs"
      ],
      "env": {
        "PYTHONUTF8": "1"
      }
    }
  }
}
```

- **Antigravity**：開啟 MCP 設定（`mcp_config.json`），加入上方 `slide-atelier` 項目後重新載入伺服器。
- **Claude Desktop**：編輯 `%APPDATA%\Claude\claude_desktop_config.json`，將 `slide-atelier` 加入 `mcpServers` 並重啟 Claude Desktop。
- **Cursor**：於專案 `.cursor/mcp.json` 或全域 `~/.cursor/mcp.json` 加入上述 `mcpServers` 設定並重新整理 MCP 工具清單。

若要同時預覽工作室頁面，請於 `e:\slide-atelier` 啟動本地靜態伺服器後開啟 `http://127.0.0.1:8765/index.html`：

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

---

## 提供的 6 個 MCP 工具

1. **`list_design_system`**
   - 讀取 `engine/renderer.js`（以及若存在的 `engine/themes-pro.js`、`engine/layouts-pro.js`），回傳所有鎖定風格（Style Presets）、色彩系統、字體搭配與自適應版面目錄。
2. **`parse_source_file`**
   - 參數：`{ filePath, outPath?, register? }`
   - 呼叫 `python tools/parse-source.py` 解析 `.pdf` / `.docx` / `.pptx` / `.md` / `.txt` 檔案為標準簡報 JSON，並以 `node tools/validate-deck.cjs` 驗證，回傳投影片摘要與 JSON 路徑。
3. **`save_and_validate_deck`**
   - 參數：`{ deckJson, fileName, register? }`
   - 將 Canonical Slide JSON 寫入 `examples/<fileName>.json`，執行 `tools/validate-deck.cjs` 驗證（`register: true` 時可一併執行 `tools/register-topic.cjs` 註冊至工作室），並回傳驗證輸出。
4. **`suggest_layout_for_slide`**
   - 參數：`{ pointCount, hasImage, hasTable, hasPercentages, isCover }`
   - 依頁面內容特徵回傳前 3 個建議版面 ID 及推薦理由。
5. **`list_studio_decks`**
   - 掃描 `examples/*.json`，回傳所有可用簡報清單（`id`、`label`、`pageCount`、`style`、`previewUrl`: `http://127.0.0.1:8765/index.html`）。
6. **`import_template_pptx`**
   - 參數：`{ filePath, name? }`
   - 呼叫 `tools/template-harvest/add-template.ps1`，透過本機 PowerPoint COM 將任意外部 `.pptx` 模板（例如 Canva 匯出的 `.pptx`）拆解為背景圖層與可編輯文字／圖片框，加入 `templates/index.json` 設計模板庫。

---

## 自動化測試

執行 stdio JSON-RPC 整合測試：

```powershell
node mcp-server/test-mcp.mjs
```
