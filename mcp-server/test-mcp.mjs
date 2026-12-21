#!/usr/bin/env node
/**
 * Automated stdio JSON-RPC 2.0 test for slide-atelier-mcp.mjs
 * Run: node mcp-server/test-mcp.mjs
 */

import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_PATH = path.join(__dirname, "slide-atelier-mcp.mjs");

class McpStdioClient {
  constructor(serverPath) {
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = "";
    this.stderrChunks = [];

    this.proc = spawn(process.execPath, [serverPath], {
      stdio: ["pipe", "pipe", "pipe"]
    });

    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk) => {
      this.buffer += chunk;
      const lines = this.buffer.split("\n");
      this.buffer = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.replace(/\r$/, "").trim();
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch (err) {
          throw new Error(`Invalid JSON-RPC line from server: ${line}\n${err.message}`);
        }
        if (msg.id !== undefined && msg.id !== null && this.pending.has(msg.id)) {
          const { resolve } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          resolve(msg);
        }
      }
    });

    this.proc.stderr.setEncoding("utf8");
    this.proc.stderr.on("data", (chunk) => {
      this.stderrChunks.push(chunk);
    });
  }

  request(method, params = {}) {
    const id = this.nextId++;
    const payload = { jsonrpc: "2.0", id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout waiting for response to ${method} (id=${id})`));
      }, 10000);

      this.pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        }
      });

      this.proc.stdin.write(JSON.stringify(payload) + "\n");
    });
  }

  notify(method, params = {}) {
    const payload = { jsonrpc: "2.0", method, params };
    this.proc.stdin.write(JSON.stringify(payload) + "\n");
  }

  async close() {
    this.proc.stdin.end();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.proc.kill("SIGKILL");
        reject(new Error("Server did not exit cleanly within timeout"));
      }, 5000);
      this.proc.on("exit", (code) => {
        clearTimeout(timer);
        resolve({ code, stderr: this.stderrChunks.join("") });
      });
    });
  }
}

async function run() {
  const client = new McpStdioClient(SERVER_PATH);

  try {
    // 1. initialize
    const initRes = await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-mcp", version: "1.0.0" }
    });
    assert.equal(initRes.jsonrpc, "2.0");
    assert.equal(initRes.id, 1);
    assert.ok(initRes.result, "initialize must return result");
    assert.equal(initRes.result.protocolVersion, "2024-11-05");
    assert.equal(initRes.result.serverInfo?.name, "slide-atelier-mcp");
    assert.ok(initRes.result.capabilities?.tools, "capabilities.tools must be present");
    console.log("PASS  initialize");

    // 2. notifications/initialized + ping
    client.notify("notifications/initialized", {});
    const pingRes = await client.request("ping", {});
    assert.equal(pingRes.jsonrpc, "2.0");
    assert.deepEqual(pingRes.result, {});
    console.log("PASS  notifications/initialized & ping");

    // 3. tools/list
    const listRes = await client.request("tools/list", {});
    assert.equal(listRes.jsonrpc, "2.0");
    assert.ok(Array.isArray(listRes.result?.tools), "tools/list must return tools array");
    const toolNames = listRes.result.tools.map((t) => t.name);
    for (const expected of [
      "list_design_system",
      "parse_source_file",
      "save_and_validate_deck",
      "suggest_layout_for_slide",
      "list_studio_decks",
      "import_template_pptx"
    ]) {
      assert.ok(toolNames.includes(expected), `Missing tool: ${expected}`);
    }
    console.log(`PASS  tools/list (${toolNames.length} tools)`);

    // 4. tools/call -> list_studio_decks
    const decksRes = await client.request("tools/call", {
      name: "list_studio_decks",
      arguments: {}
    });
    assert.equal(decksRes.jsonrpc, "2.0");
    assert.notEqual(decksRes.result?.isError, true, "list_studio_decks should not fail");
    assert.equal(decksRes.result?.content?.[0]?.type, "text");
    const decksPayload = JSON.parse(decksRes.result.content[0].text);
    assert.equal(decksPayload.previewUrl, "http://127.0.0.1:8765/index.html");
    assert.ok(Array.isArray(decksPayload.decks) && decksPayload.decks.length > 0, "Expected non-empty decks list");
    const solar = decksPayload.decks.find((d) => d.id === "solar-system");
    assert.ok(solar, "Expected solar-system deck in examples/");
    assert.ok(solar.pageCount > 0, "solar-system pageCount should be > 0");
    assert.equal(solar.previewUrl, "http://127.0.0.1:8765/index.html");
    console.log(`PASS  tools/call list_studio_decks (${decksPayload.decks.length} decks)`);

    // 5. tools/call -> suggest_layout_for_slide
    const suggestRes = await client.request("tools/call", {
      name: "suggest_layout_for_slide",
      arguments: {
        pointCount: 4,
        hasImage: false,
        hasTable: false,
        hasPercentages: true,
        isCover: false
      }
    });
    assert.equal(suggestRes.jsonrpc, "2.0");
    assert.notEqual(suggestRes.result?.isError, true, "suggest_layout_for_slide should not fail");
    const suggestPayload = JSON.parse(suggestRes.result.content[0].text);
    assert.equal(suggestPayload.recommendations?.length, 3, "Expected top 3 layout recommendations");
    for (const rec of suggestPayload.recommendations) {
      assert.ok(typeof rec.id === "string" && rec.id.length > 0, "Recommendation must include id");
      assert.ok(typeof rec.rationale === "string" && rec.rationale.length > 0, "Recommendation must include rationale");
    }
    const recIds = suggestPayload.recommendations.map((r) => r.id);
    assert.ok(
      recIds.includes("kpi-dashboard-pro") || recIds.includes("swot-quadrant") || recIds.includes("bars-insight-split"),
      `Expected percentage/4-point recommendations, got ${recIds.join(", ")}`
    );
    console.log(`PASS  tools/call suggest_layout_for_slide (${recIds.join(", ")})`);

    // 6. tools/call -> list_design_system
    const designRes = await client.request("tools/call", {
      name: "list_design_system",
      arguments: {}
    });
    assert.equal(designRes.jsonrpc, "2.0");
    assert.notEqual(designRes.result?.isError, true, "list_design_system should not fail");
    const designPayload = JSON.parse(designRes.result.content[0].text);
    assert.ok(Array.isArray(designPayload.stylePresets) && designPayload.stylePresets.length >= 4);
    assert.ok(Array.isArray(designPayload.compoundLayouts) && designPayload.compoundLayouts.length >= 30);
    console.log(`PASS  tools/call list_design_system (${designPayload.compoundLayouts.length} layouts)`);

    const exitInfo = await client.close();
    assert.equal(exitInfo.code, 0, `Server exited with ${exitInfo.code}: ${exitInfo.stderr}`);
    console.log("PASS  All MCP stdio tests passed.");
  } catch (err) {
    console.error("FAIL ", err);
    await client.close().catch(() => {});
    process.exit(1);
  }
}

run();
