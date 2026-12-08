# Agent-readiness bench

## Reading this copy

The bench runs against the private `@sable/ui` package and imports files of the private Sable repository (of those, only `src/lint/rules.mjs` is published here), so it cannot be re-run from this repository. The scripts, the prompts, the fixture and the two run reports are published as the record of how the measurement was made. Raw per-cell results are not published.

How well does a fresh coding agent build screens on `@sable/ui` from a consumer project, and how much does the instruction file help? This bench answers that with numbers, so a cut to `AGENTS.md` is kept only if the score holds. It is step 1 of section 5 in `docs/research/agent-readiness.md`, modelled on the Astryx vibe-tests and Southleft's Open Design System Bench.

## What a run does

A **cell** is one prompt under one instruction configuration. For each cell the runner:

1. copies a prepared consumer project (below) to a fresh temp dir outside the repo;
2. places the configuration's `AGENTS.md`, or none;
3. runs a fresh `claude -p` in that dir with the task text every configuration shares;
4. scores the project it leaves behind, blind to the configuration;
5. records the agent's cost, tokens, turns and time.

The consumer project is `fixture/`: Vite, React 19, TypeScript strict, Tailwind 4, with `@sable/ui` installed from the tarball `pnpm pack` makes of the commit under test, its styles imported (`AGENTS.md` rule 1) and its providers at the root (rule 2). `src/App.tsx` mounts `src/screens/<id>.tsx` for `?screen=<id>`. Its `lint` script is `sable lint`, the token check the package ships (the baseline of 9 November 2026 ran before it existed, so its agents could not run it). The template carries no version numbers: the runner fills them in from the repo's `package.json`, then checks that the empty project type-checks and builds before any agent runs.

## Configurations

`configs/configs.json` lists them. Only the instruction file differs between them.

| id        | What the agent gets                                                                                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `none`    | No `AGENTS.md` anywhere: none at the project root, and the copy inside `node_modules/@sable/ui` is removed.                                                                                                                   |
| `current` | The `AGENTS.md` before the cut (main at `b7d920f`), frozen in `configs/AGENTS.before-cut.md`, at the root and over the package's copy. The baseline ran the file at `03319ab`; the header comment lists the four differences. |
| `cut`     | The repo's `AGENTS.md` at the commit under test (the cut, 777 words), copied at run time to the project root (the package's copy is the same file). Not stored here.                                                          |

Claude Code reads an `AGENTS.md` at the project root on its own, so a configuration reaches the agent the way it reaches an app's agent.

## Prompts

`prompts.json` holds ten prompts, written the way a designer asks, across page chrome, a filtered list with an empty state, a form in a bottom panel, settings, a sortable data grid with row actions, a password field with show / hide (Southleft's judgment case), a notification panel off a bell, a people directory, a confirm-before-delete flow and a status dashboard. Each is `{ id, category, prompt, expectedComponents, complexity }`. An entry of `expectedComponents` that is a list is satisfied by any one of its names.

## Scores

`score.mjs` scores one cell; each mechanical dimension is 0–1.

| Dimension | How                                                                                                                                                                                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compile` | `tsc --noEmit` over the whole project passes.                                                                                                                                                                                                                                                                                               |
| `imports` | Every name imported from `@sable/ui` (or `/icons`, `/utils`) is a real export of the installed package, read from its `.d.ts` through the TypeScript checker. 0 if anything forbidden is imported: another headless or component library, Base UI directly, `lucide-react` instead of `@sable/ui/icons`, or a deep import into the package. |
| `tokens`  | `sable lint`'s verdict on every file the agent wrote: `1 / (1 + findings)`. The scorer and the package's CLI share one rule module, `src/lint/rules.mjs` (`lintAppSource`), which the repo's own gate reads too.                                                                                                                            |
| `api`     | The share of `expectedComponents` the screen imports from the package and uses.                                                                                                                                                                                                                                                             |
| `a11y`    | The built screen in headless Chromium at the phone window the story runs use (`.storybook/test-viewport.ts`), axe-core on the WCAG 2.x A/AA rules: passed rules / (passed + violated). 0 when the screen does not render; null when the project does not build. Only the first state is checked: a closed panel is not opened.              |

Beside them: `render` (the screen mounts without a page error), `build`, the files the agent created or changed, and anything it touched outside `src/` (an install shows up there). The evidence sits next to `score.json`: `tsc.txt`, `build.txt`, `axe.json`, `screenshot.png` and a copy of the screen.

**Judgment is not automated.** Each cell gets a `judgment.md` with the prompt, the files, the screenshot and five rubric lines: right component for the intent, emphasis hierarchy, states covered, no re-implemented primitives, nothing invented. Write `0`, `0.5` or `1` after each `score:`; `aggregate.mjs` reports the mean once all five lines carry a number. The cell folders are named by prompt and a random suffix, never by configuration (`index.json` holds the key), so Mariia or a separate judge run can score them blind.

## Fairness invariants

From the Astryx vibe-tests checker protocol; check them before every run (`--dry-run` prints every cell's task).

1. **Same prompts, same evaluator.** Every configuration gets the same prompt ids and the same task text (`taskText` in `run.mjs`). `score.mjs` takes a project and a prompt, never a configuration.
2. **Only the instruction file varies.** Same fixture, same package tarball, same model, tools and permissions. No coaching in the task text.
3. **Expected components are never shown.** They live in `prompts.json` for scoring only. The runner refuses to start if a prompt's text names one of its expected components, and if `prompts.json` expects a name the package does not export.
4. **A consumer environment, not the repo.** The agent works in a temp project outside the repo with the package in `node_modules`, as an app would; the tarball is copied into the project so nothing points back at the source. The runner refuses a cell dir with a `CLAUDE.md`, `AGENTS.md`, `.claude` or `.git` above it.
5. **A fresh, context-free agent per cell.** A new `claude -p` process per cell, no session persistence, `--setting-sources project,local` (no user settings, hooks or user `CLAUDE.md`), `--strict-mcp-config` (no MCP servers), `--disable-slash-commands` (no skills). Web access is off.

The agent may read and search the project, write files (`acceptEdits`), list and read with a few shell commands, type-check, build and run `sable lint` (`npx sable lint` or the fixture's `npm run lint`); installs are refused and nobody answers a permission prompt (`--permission-prompts none`). `meta.json` records the commit, the package version, the Claude Code version, the model and effort, the tool lists and the SHA-256 of each configuration's `AGENTS.md`.

## Running

Requires the repo's install (`pnpm install`), Playwright's Chromium (`pnpm exec playwright install chromium`, as for the story runs), npm, and a logged-in `claude` CLI.

```bash
# Check the fixture: pack, install, type-check and build it empty. No agent, no cost.
node bench/agent-readiness/run.mjs --prepare-only

# Print every cell's task text. No agent, no cost.
node bench/agent-readiness/run.mjs --dry-run

# One cell
pnpm bench:agents --prompts password-field --configs current

# A sample: three prompts at random (seeded), every live configuration
pnpm bench:agents --sample 3 --seed 7

# The full matrix: every prompt × every live configuration (none, current and cut)
pnpm bench:agents --run-id baseline

# The tables: mean per configuration × dimension, judgment, tokens, cost, time
node bench/agent-readiness/aggregate.mjs baseline
```

Options: `--run-id <id>`, `--parallel <n>` (cells at once, 1 to 4, default 1; see below), `--model <alias>` (default `opus`), `--effort <level>` (keep one value across runs you compare), `--budget-usd <n>` (the cap per cell, default 10), `--timeout-min <n>` (default 30), `--no-build` (reuse `dist/`), `--keep` (leave the cell projects on disk; `project.json` names the folder, and `score.mjs <cell-dir> <prompt-id> <out-dir>` re-scores one). `SABLE_BENCH_TMP` moves the temp dir.

Results go to `results/<run-id>/` (ignored by git): `meta.json`, `index.json`, `summary.md`, and `cells/<cell-id>/` with `agent.json` (exit, wall time, turns, cost, usage), the raw CLI output, the screen and the scoring evidence.

### Parallel runs

`--parallel <n>` runs up to `n` cells at once (default 1, at most 4). The fixture is built and packed once, as for a sequential run; then each cell still gets its own temp project, its own `claude -p` working in it and its own `cells/<cell-id>/` folder, and `meta.json` / `index.json` are written once, before the first cell starts. Each cell prints its `▶` line when it starts and its `✔` line when it is scored, so with `n > 1` the lines interleave; the format is the same.

Use it for quality-only checks, where the scores matter and the time does not: a new contract, a new component, a point check of a few prompts. Use `--parallel 3` for a whole matrix. **Never use it for a run whose time column will be compared with the baseline or another sequential run:** a cell's wall time then includes waiting on its neighbours. `meta.json` records `parallel`, and `aggregate.mjs` marks the time column of such a run with `†` and a footnote; cost and tokens are not affected. More than 4 is refused: every cell is a full agent session on the account that is logged in, and more side by side run into the API rate limits.

```bash
# The plan with its pool size. No agent, no cost.
node bench/agent-readiness/run.mjs --dry-run --parallel 3

# A point check: two prompts under the cut, side by side
pnpm bench:agents --configs cut --prompts invoices,task-list --parallel 2 --run-id check-widths

# A whole matrix for quality only, three at a time
pnpm bench:agents --parallel 3 --run-id contracts-quality
```

## Cost

Every cell is a full agent session on the chosen model, billed to whoever is logged in to `claude`. The smoke cell (`password-field` × `current`, opus, default effort, Claude Code 2.1.319) took 14 turns, about 594k tokens (551k of them cache reads, 4.8k output), **$0.51** and **3.5 minutes**. At that rate the full matrix today, 10 prompts × 2 live configurations = 20 cells, is about **$10 and 70 minutes** run one at a time; budget **$15–25**, since the complex prompts and the `none` configuration (more exploring) will run longer. With `cut` live the full matrix is 30 cells, about $15 and 105 minutes. The cap per cell (`--budget-usd`) bounds a runaway. Agents vary from run to run: one cell per prompt and configuration shows a direction, not a fine difference; take a decision on a cut on two or three repetitions of the matrix.

## Runs

- [Baseline, 9 November 2026](runs/baseline-2026-11-09.md): the full matrix (`none`, `current`), its tables, every token finding and the reading.
- [runs/cut-2026-11-09.md](runs/cut-2026-11-09.md): the cut measured, three configurations, stopped at 19 cells.
