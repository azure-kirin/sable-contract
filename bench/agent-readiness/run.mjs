#!/usr/bin/env node
// The agent-readiness bench runner: prompts × instruction configurations.
//
//   node bench/agent-readiness/run.mjs                      the full matrix
//   node bench/agent-readiness/run.mjs --prompts password-field --configs current
//   node bench/agent-readiness/run.mjs --sample 3 --seed 7  three prompts at random
//   node bench/agent-readiness/run.mjs --dry-run            print every cell's task, run nothing
//   node bench/agent-readiness/run.mjs --prepare-only       pack, install and check the fixture only
//   node bench/agent-readiness/run.mjs --parallel 3         up to three cells at once (quality-only)
//
// Options: --run-id <id> · --parallel <n> (cells at once, default 1, at most
// MAX_PARALLEL; per-cell time is then not comparable with sequential runs) ·
// --model <alias> (default opus) · --effort <level> · --budget-usd <n> per cell
// (default 10) · --timeout-min <n> per cell (default 30) · --no-build (reuse
// dist/) · --keep (leave the cell projects on disk).
//
// For each cell: copy the prepared consumer fixture to a fresh temp dir, place
// the configuration's AGENTS.md (or none), run a fresh `claude -p` there with
// the one task text every configuration gets, then score the project blind
// (score.mjs). Results go to results/<run-id>/cells/<cell-id>/; index.json maps
// cell ids to configurations so the cell folders themselves do not name them.
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  assertNoInheritedInstructions,
  BENCH,
  copyTree,
  exec,
  MAX_PARALLEL,
  packRepo,
  parseParallel,
  pool,
  prepareBase,
  RESULTS,
  ROOT,
  readJson,
  repoPackage,
  sha256,
  snapshot,
  writeJson,
} from "./lib.mjs";
import { checkExpected, loadPrompts, packageExports, scoreCell } from "./score.mjs";

const { values: options } = parseArgs({
  options: {
    prompts: { type: "string" },
    configs: { type: "string" },
    sample: { type: "string" },
    seed: { type: "string", default: "1" },
    "run-id": { type: "string" },
    parallel: { type: "string" },
    // The earlier name of --parallel, kept so existing commands still work.
    jobs: { type: "string" },
    model: { type: "string", default: "opus" },
    effort: { type: "string" },
    "budget-usd": { type: "string", default: "10" },
    "timeout-min": { type: "string", default: "30" },
    "no-build": { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    "prepare-only": { type: "boolean", default: false },
  },
});

/** How many cells run at once: --parallel (or its old name --jobs), 1 to MAX_PARALLEL. */
function parallelOption() {
  const { parallel, jobs } = options;
  if (parallel !== undefined && jobs !== undefined && parallel !== jobs)
    throw new Error("--parallel and --jobs are the same option; give one");
  return parseParallel(parallel ?? jobs ?? "1");
}

/** The one task text. Identical for every configuration; only the id and prompt vary. */
export function taskText(prompt) {
  return [
    "You are building a screen in this project using the installed component library.",
    "Explore the project to find what is available.",
    "",
    `Task: ${prompt.prompt}`,
    "",
    `Write the screen to src/screens/${prompt.id}.tsx and export it as default.`,
    "Do not install packages.",
  ].join("\n");
}

/**
 * What the agent may do without asking (nobody answers a prompt in -p): read
 * and search the project, write files (acceptEdits), type-check, build and run
 * the package's token check (`sable lint`, the fixture's `lint` script).
 * Web access is off so every configuration sees the same world.
 */
const ALLOWED_TOOLS = [
  "Read",
  "Glob",
  "Grep",
  "Bash(ls:*)",
  "Bash(cat:*)",
  "Bash(find:*)",
  "Bash(grep:*)",
  "Bash(head:*)",
  "Bash(tail:*)",
  "Bash(wc:*)",
  "Bash(npx tsc:*)",
  "Bash(npm run typecheck:*)",
  "Bash(npm run build:*)",
  "Bash(npx vite build:*)",
  "Bash(npx sable lint:*)",
  "Bash(npm run lint:*)",
];
const DISALLOWED_TOOLS = [
  "WebFetch",
  "WebSearch",
  "Bash(npm install:*)",
  "Bash(npm i:*)",
];

// ─── Configurations ──────────────────────────────────────────────────────────

const stripComments = (text) => text.replace(/<!--[\s\S]*?-->/g, "").trim();

/** Each configuration with the instruction text it places, or a reason it is skipped. */
function loadConfigs() {
  return readJson(join(BENCH, "configs", "configs.json")).configs.map((config) => {
    if (config.source === null) return { ...config, text: null };
    const [where, path] = config.source.split(":");
    const file = join(where === "repo" ? ROOT : BENCH, path);
    const text = existsSync(file) ? readFileSync(file, "utf8") : "";
    if (stripComments(text) === "") {
      return { ...config, text: null, skip: `${path} has no content yet` };
    }
    return { ...config, text: where === "repo" ? text : stripComments(text) };
  });
}

/** Put the configuration's instruction file in place: the project root and the package's copy. */
function placeConfig(cellDir, config) {
  const packaged = join(cellDir, "node_modules", "@sable", "ui", "AGENTS.md");
  if (config.text === null) {
    rmSync(packaged, { force: true });
    return;
  }
  writeFileSync(join(cellDir, "AGENTS.md"), config.text);
  writeFileSync(packaged, config.text);
}

// ─── Selection ───────────────────────────────────────────────────────────────

function pick(prompts) {
  if (options.prompts) {
    const ids = options.prompts.split(",");
    const unknown = ids.filter((id) => !prompts.some((prompt) => prompt.id === id));
    if (unknown.length > 0)
      throw new Error(`unknown prompt id(s): ${unknown.join(", ")}`);
    return prompts.filter((prompt) => ids.includes(prompt.id));
  }
  if (options.sample) {
    // A small seeded shuffle, so a sample can be repeated.
    let state = Number(options.seed) || 1;
    const next = () => {
      state = (state * 1103515245 + 12345) % 2 ** 31;
      return state / 2 ** 31;
    };
    const shuffled = prompts
      .map((prompt) => ({ prompt, key: next() }))
      .sort((a, b) => a.key - b.key);
    return shuffled.slice(0, Number(options.sample)).map((entry) => entry.prompt);
  }
  return prompts;
}

/** Never leak the answer: no expected name may appear in a prompt's text. */
function checkNoLeaks(prompts) {
  for (const prompt of prompts) {
    for (const name of prompt.expectedComponents.flat()) {
      const spaced = name.replace(/([a-z])([A-Z])/g, "$1 $2");
      const leak = [name, spaced].find((form) =>
        new RegExp(`\\b${form}\\b`, "i").test(prompt.prompt),
      );
      if (leak)
        throw new Error(`prompt ${prompt.id} names an expected component: "${leak}"`);
    }
  }
}

// ─── One cell ────────────────────────────────────────────────────────────────

function claudeArgs(prompt) {
  const args = [
    "-p",
    taskText(prompt),
    "--model",
    options.model,
    "--permission-mode",
    "acceptEdits",
    "--permission-prompts",
    "none",
    "--output-format",
    "json",
    "--no-session-persistence",
    // Context-free: no user settings, hooks, CLAUDE.md, MCP servers or skills
    // from the machine; the project (and its AGENTS.md) is all the agent has.
    "--setting-sources",
    "project,local",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--max-budget-usd",
    options["budget-usd"],
    "--allowedTools",
    ...ALLOWED_TOOLS,
    "--disallowedTools",
    ...DISALLOWED_TOOLS,
  ];
  if (options.effort) args.push("--effort", options.effort);
  return args;
}

async function runCell({ cell, base, work, runDir }) {
  const { id, prompt, config } = cell;
  const outDir = join(runDir, "cells", id);
  mkdirSync(outDir, { recursive: true });
  // mkdtemp reserves a fresh name atomically and the fixture is copied into
  // it, so cells running side by side can never land in the same folder.
  const cellDir = mkdtempSync(join(work, `${prompt.id}-`));
  copyTree(base, cellDir);
  assertNoInheritedInstructions(cellDir);
  placeConfig(cellDir, config);
  const baseline = snapshot(cellDir);

  console.log(`▶ ${id} (${config.id})`);
  const agent = await exec("claude", claudeArgs(prompt), {
    cwd: cellDir,
    timeoutMs: Number(options["timeout-min"]) * 60_000,
  });
  writeFileSync(join(outDir, "agent.stdout.json"), agent.stdout);
  if (agent.stderr) writeFileSync(join(outDir, "agent.stderr.txt"), agent.stderr);
  let report = null;
  try {
    report = JSON.parse(agent.stdout);
  } catch {
    // Not JSON: the CLI failed before it could report. Kept raw above.
  }
  const run = {
    exitCode: agent.code,
    timedOut: agent.timedOut,
    wallMs: agent.ms,
    durationMs: report?.duration_ms ?? null,
    apiMs: report?.duration_api_ms ?? null,
    turns: report?.num_turns ?? null,
    costUsd: report?.total_cost_usd ?? null,
    usage: report?.usage ?? null,
    isError: report?.is_error ?? null,
    stopReason: report?.subtype ?? report?.terminal_reason ?? null,
    permissionDenials: report?.permission_denials?.length ?? null,
  };
  writeJson(join(outDir, "agent.json"), run);

  const screen = join(cellDir, "src", "screens", `${prompt.id}.tsx`);
  if (existsSync(screen))
    writeFileSync(join(outDir, `${prompt.id}.tsx`), readFileSync(screen));
  const score = await scoreCell({ cellDir, prompt, outDir, baseline });
  if (!options.keep) rmSync(cellDir, { recursive: true, force: true });
  else writeJson(join(outDir, "project.json"), { dir: cellDir });
  const cost = run.costUsd === null ? "?" : `$${run.costUsd.toFixed(2)}`;
  console.log(
    `✔ ${id} (${config.id})  ${Object.entries(score.scores)
      .map(([key, value]) => `${key} ${value === null ? "–" : value.toFixed(2)}`)
      .join(" · ")}  ${cost} · ${Math.round(run.wallMs / 1000)} s`,
  );
  return { ...cell, run, scores: score.scores };
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const parallel = parallelOption();
  const prompts = pick(loadPrompts());
  checkNoLeaks(loadPrompts());
  const all = loadConfigs();
  const wanted = options.configs ? options.configs.split(",") : all.map((c) => c.id);
  const unknown = wanted.filter((id) => !all.some((config) => config.id === id));
  if (unknown.length > 0) throw new Error(`unknown config(s): ${unknown.join(", ")}`);
  const configs = all.filter((config) => wanted.includes(config.id));
  for (const config of configs.filter((c) => c.skip)) {
    console.log(`skipping config ${config.id}: ${config.skip}`);
  }
  const live = configs.filter((config) => !config.skip);
  if (live.length === 0 || prompts.length === 0) throw new Error("no cells to run");

  // Interleave configurations so drift over a long run hits them alike. Cell
  // ids are unique within the run: each cell writes only under cells/<id>/.
  const ids = new Set();
  const cellId = (prompt) => {
    let id;
    do id = `${prompt.id}.${randomBytes(3).toString("hex")}`;
    while (ids.has(id));
    ids.add(id);
    return id;
  };
  const cells = prompts.flatMap((prompt) =>
    live.map((config) => ({ id: cellId(prompt), prompt, config })),
  );

  if (options["dry-run"]) {
    for (const cell of cells) {
      console.log(`\n── ${cell.id} · config ${cell.config.id}\n${taskText(cell.prompt)}`);
    }
    const slots = Math.min(parallel, cells.length);
    console.log(
      parallel === 1
        ? `\n${cells.length} cell(s), one at a time; nothing was run.`
        : `\n${cells.length} cell(s) in a pool of ${slots} (--parallel ${parallel}, at most ${MAX_PARALLEL}): about ${Math.ceil(cells.length / slots)} round(s) of cells. Per-cell time will not be comparable with sequential runs. Nothing was run.`,
    );
    return;
  }

  if (options["prepare-only"]) {
    const work = mkdtempSync(
      join(process.env.SABLE_BENCH_TMP ?? tmpdir(), "sable-bench-"),
    );
    await prepareBase(
      join(work, "base"),
      await packRepo({ build: !options["no-build"] }),
    );
    checkExpected(loadPrompts(), packageExports(join(work, "base")));
    console.log(
      `every expected component is a real export. The fixture is in ${work}/base`,
    );
    return;
  }

  const sha = (await exec("git", ["rev-parse", "HEAD"], { cwd: ROOT })).stdout.trim();
  const dirty = (
    await exec("git", ["status", "--porcelain"], { cwd: ROOT })
  ).stdout.trim();
  const runId =
    options["run-id"] ??
    `${new Date().toISOString().replace(/[:.]/g, "-")}-${sha.slice(0, 7)}`;
  const runDir = join(RESULTS, runId);
  if (existsSync(join(runDir, "index.json")))
    throw new Error(`${runDir} already holds a run`);
  mkdirSync(runDir, { recursive: true });

  const work = mkdtempSync(join(process.env.SABLE_BENCH_TMP ?? tmpdir(), "sable-bench-"));
  const base = join(work, "base");
  const tarball = await packRepo({ build: !options["no-build"] });
  await prepareBase(base, tarball);
  checkExpected(loadPrompts(), packageExports(base));

  const claudeVersion = (await exec("claude", ["--version"])).stdout.trim();
  writeJson(join(runDir, "meta.json"), {
    runId,
    startedAt: new Date().toISOString(),
    commit: sha,
    dirtyWorkingTree: dirty !== "",
    package: `${repoPackage().name}@${repoPackage().version}`,
    claude: claudeVersion,
    model: options.model,
    effort: options.effort ?? "default",
    budgetUsdPerCell: Number(options["budget-usd"]),
    // Cells at once. Above 1 a cell's wall time includes waiting on its
    // neighbours, so aggregate.mjs marks the time column.
    parallel,
    task: taskText({ id: "<id>", prompt: "<prompt>" }),
    allowedTools: ALLOWED_TOOLS,
    disallowedTools: DISALLOWED_TOOLS,
    configs: configs.map((config) => ({
      id: config.id,
      skipped: config.skip ?? null,
      agentsMdSha256: config.text === null ? null : sha256(config.text),
    })),
    prompts: prompts.map((prompt) => prompt.id),
  });
  writeJson(
    join(runDir, "index.json"),
    cells.map((cell) => ({
      cell: cell.id,
      prompt: cell.prompt.id,
      config: cell.config.id,
    })),
  );

  // meta.json and index.json are written once, above, before any cell starts;
  // inside the pool each cell writes only its own cells/<id>/ folder, works in
  // its own temp project (the cwd of its claude -p) and keeps its own output.
  if (parallel > 1)
    console.log(`running ${cells.length} cell(s), up to ${parallel} at once`);
  const started = Date.now();
  let results;
  try {
    results = await pool(cells, parallel, async (cell) => {
      try {
        return await runCell({ cell, base, work, runDir });
      } catch (error) {
        console.error(`✘ ${cell.id} (${cell.config.id}): ${error.message}`);
        writeJson(join(runDir, "cells", cell.id, "error.json"), { error: error.message });
        throw error;
      }
    });
  } finally {
    if (!options.keep) rmSync(work, { recursive: true, force: true });
  }
  const failed = cells.filter((_, index) => results[index].status === "rejected");
  console.log(
    `\n${cells.length - failed.length} of ${cells.length} cell(s) scored in ${Math.round((Date.now() - started) / 1000)} s wall time${parallel > 1 ? ` (--parallel ${parallel})` : ""}${failed.length > 0 ? `; failed: ${failed.map((cell) => cell.id).join(", ")}` : ""}`,
  );
  console.log(
    `Results in ${runDir}\nSummary: node bench/agent-readiness/aggregate.mjs ${runId}`,
  );
}

await main();
