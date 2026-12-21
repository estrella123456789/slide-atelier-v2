#!/usr/bin/env node
// Run with: node tools/register-topic.cjs examples/<file>.json
const fs = require("node:fs");
const path = require("node:path");
const { validateDeckFile } = require("./validate-deck.cjs");

const ROOT = path.resolve(__dirname, "..");
const EXAMPLES_DIR = path.join(ROOT, "examples");
const TOPICS_FILE = path.join(ROOT, "engine", "topics.js");

function resolveDeckPath(inputArg) {
  const fromCwd = path.resolve(process.cwd(), inputArg);
  if (fs.existsSync(fromCwd)) return fromCwd;
  return path.resolve(ROOT, inputArg);
}

function main() {
  const inputArg = process.argv[2];
  if (!inputArg) {
    console.error("Usage: node tools/register-topic.cjs examples/<file>.json");
    process.exit(1);
  }

  const deckPath = resolveDeckPath(inputArg);
  const relToExamples = path.relative(EXAMPLES_DIR, deckPath).replace(/\\/g, "/");
  if (!relToExamples || relToExamples.startsWith("..") || path.isAbsolute(relToExamples) || !relToExamples.endsWith(".json")) {
    console.error(`FAIL: Target must be a .json file inside examples/, got "${inputArg}"`);
    process.exit(1);
  }

  const validation = validateDeckFile(deckPath);
  if (!validation.ok) {
    console.error(`FAIL: Validation failed for examples/${relToExamples}; engine/topics.js was NOT modified.`);
    for (const err of validation.errors) {
      console.error(`      - ${err}`);
    }
    process.exit(1);
  }

  const topicsContent = fs.readFileSync(TOPICS_FILE, "utf8");
  const arrayPattern = /(for\s*\(\s*const\s+file\s+of\s*)(\[[\s\S]*?\])(\s*\))/;
  const match = topicsContent.match(arrayPattern);
  if (!match) {
    console.error("FAIL: Could not locate topic file list array in engine/topics.js.");
    process.exit(1);
  }

  let existingList;
  try {
    existingList = Function(`"use strict"; return (${match[2]});`)();
    if (!Array.isArray(existingList) || !existingList.every((item) => typeof item === "string")) {
      throw new Error("Topic list is not an array of strings");
    }
  } catch (err) {
    console.error(`FAIL: Could not parse topic array in engine/topics.js: ${err.message}`);
    process.exit(1);
  }

  if (existingList.includes(relToExamples)) {
    console.log(`PASS: "${relToExamples}" is already registered in engine/topics.js (id=${validation.id}, pages=${validation.pages}).`);
    return;
  }

  const updatedList = [...existingList, relToExamples];
  const updatedArrayLiteral = JSON.stringify(updatedList).replace(/","/g, '", "');
  const updatedContent = topicsContent.replace(arrayPattern, `$1${updatedArrayLiteral}$3`);

  fs.writeFileSync(TOPICS_FILE, updatedContent, "utf8");
  console.log(`PASS: Validated and registered "${relToExamples}" in engine/topics.js (id=${validation.id}, pages=${validation.pages}).`);
}

main();
