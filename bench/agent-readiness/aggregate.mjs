#!/usr/bin/env node
// Summarise one bench run as markdown: mean score per configuration and
// dimension, judgment where it has been filled in, tokens, cost and time.
//
//   node bench/agent-readiness/aggregate.mjs <run-id>      (or a path to the run folder)
//
// Prints the tables and writes them to results/<run-id>/summary.md.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { RESULTS, readJson } from "./lib.mjs";
import { DIMENSIONS } from "./score.mjs";

const arg = process.argv[2];
if (!arg) {
  console.error("usage: node bench/agent-readiness/aggregate.mjs <run-id>");
  process.exit(2);
}
const runDir = isAbsolute(arg) || arg.includes("/") ? arg : join(RESULTS, arg);
const meta = readJson(join(runDir, "meta.json"));
const index = readJson(join(runDir, "index.json"));

const mean = (values) => {
  const present = values.filter((value) => typeof value === "number");
  return present.length === 0
    ? null
    : present.reduce((a, b) => a + b, 0) / present.length;
};
const sum = (values) =>
  values.filter((v) => typeof v === "number").reduce((a, b) => a + b, 0);
const fixed = (value, digits = 2) => (value === null ? "–" : value.toFixed(digits));

/** Judgment: the mean of the rubric lines, once all five carry a number. */
function judgment(dir) {
  const path = join(dir, "judgment.md");
  if (!existsSync(path)) return null;
  const scores = [
    ...readFileSync(path, "utf8").matchAll(/^- score: *([0-9.]+) *\|/gm),
  ].map((match) => Number(match[1]));
  return scores.length === 5 ? mean(scores) : null;
}

/** Every token the agent spent: fresh input, cache writes and reads, output. */
const tokens = (usage) =>
  usage
    ? (usage.input_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0) +
      (usage.output_tokens ?? 0)
    : null;

const cells = index.map((entry) => {
  const dir = join(runDir, "cells", entry.cell);
  const score = existsSync(join(dir, "score.json"))
    ? readJson(join(dir, "score.json"))
    : null;
  const run = existsSync(join(dir, "agent.json"))
    ? readJson(join(dir, "agent.json"))
    : null;
  return { ...entry, score, run, judgment: judgment(dir) };
});

const configs = [...new Set(index.map((entry) => entry.config))];
// A run with --parallel > 1 measured each cell's wall time while others ran
// beside it: the time column is marked and footnoted. Cost and tokens are not
// affected. Runs from before the option have no `parallel` and ran one at a time.
const parallel = meta.parallel ?? 1;
const timeMark = parallel > 1 ? "†" : "";
const lines = [
  `# Bench run ${meta.runId}`,
  "",
  `Commit \`${meta.commit.slice(0, 7)}\`${meta.dirtyWorkingTree ? " (dirty)" : ""} · ${meta.package} · ${meta.claude} · model ${meta.model}, effort ${meta.effort}${parallel > 1 ? ` · parallel ${parallel}` : ""}`,
  "",
  "## Mean score per configuration",
  "",
  `| config | cells | ${DIMENSIONS.join(" | ")} | mechanical | render | judgment | tokens | output tokens | cost | time${timeMark} |`,
  `|---|---|${DIMENSIONS.map(() => "---").join("|")}|---|---|---|---|---|---|---|`,
];
for (const config of configs) {
  const mine = cells.filter((cell) => cell.config === config && cell.score);
  const dims = DIMENSIONS.map((dimension) =>
    mean(mine.map((cell) => cell.score.scores[dimension])),
  );
  const mechanical = mean(
    mine.map((cell) => mean(DIMENSIONS.map((d) => cell.score.scores[d]))),
  );
  const judged = mine.filter((cell) => cell.judgment !== null);
  const cost = sum(mine.map((cell) => cell.run?.costUsd));
  const seconds = mean(mine.map((cell) => cell.run && cell.run.wallMs / 1000));
  lines.push(
    `| ${config} | ${mine.length} | ${dims.map((value) => fixed(value)).join(" | ")} | ${fixed(
      mechanical === null ? null : mechanical * 100,
      1,
    )} | ${fixed(mean(mine.map((cell) => cell.score.render)))} | ${
      judged.length === 0
        ? "–"
        : `${fixed(mean(judged.map((cell) => cell.judgment)))} (${judged.length})`
    } | ${fixed(mean(mine.map((cell) => tokens(cell.run?.usage))), 0)} | ${fixed(
      mean(mine.map((cell) => cell.run?.usage?.output_tokens)),
      0,
    )} | $${cost.toFixed(2)} total, $${fixed(mean(mine.map((cell) => cell.run?.costUsd)))} each | ${fixed(seconds, 0)} s${timeMark} |`,
  );
}

lines.push(
  "",
  "Dimensions are 0–1 means; *mechanical* is the mean of the five on a 0–100 scale (a null a11y is left out). Tokens, output tokens and time are means per cell.",
  ...(parallel > 1
    ? [
        "",
        `† wall-clock per cell under parallel = ${parallel}; not comparable with sequential runs.`,
      ]
    : []),
  "",
  "## Per prompt (mechanical, 0–100)",
  "",
  `| prompt | ${configs.join(" | ")} |`,
  `|---|${configs.map(() => "---").join("|")}|`,
);
for (const prompt of meta.prompts) {
  const row = configs.map((config) => {
    const cell = cells.find((c) => c.prompt === prompt && c.config === config && c.score);
    const value = cell ? mean(DIMENSIONS.map((d) => cell.score.scores[d])) : null;
    return fixed(value === null ? null : value * 100, 1);
  });
  lines.push(`| ${prompt} | ${row.join(" | ")} |`);
}
const failed = cells.filter((cell) => !cell.score);
if (failed.length > 0) {
  lines.push("", `Cells without a score: ${failed.map((cell) => cell.cell).join(", ")}.`);
}

const markdown = `${lines.join("\n")}\n`;
writeFileSync(join(runDir, "summary.md"), markdown);
process.stdout.write(markdown);
