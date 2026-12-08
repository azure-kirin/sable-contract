# sable-contract

[![CI](https://github.com/azure-kirin/sable-contract/actions/workflows/ci.yml/badge.svg)](https://github.com/azure-kirin/sable-contract/actions/workflows/ci.yml)

This is the public part of Sable, a design system I build: the contract, the token lint and the agent bench. The components are in the showcase, https://sable-ui.vercel.app.

## The problem

Code written by AI agents, and by people in a hurry, drifts away from a design system. It picks raw values where a token exists, rebuilds a primitive the library already has, and breaks rules that live only in prose, because nothing fails when it does.

## The method

I decide a thing once, write the decision as a one-sentence rule, and make a machine check it. A rule that nothing checks drifts, so the contract says which rules are still only text: [`contract/CLAUDE.md`](contract/CLAUDE.md) marks seven of them `(not checked)`. The same text is written for people and for agents. There is no friendlier version for humans and no separate one for machines.

[`docs/guide/01-method.md`](docs/guide/01-method.md) explains the method, and [`docs/guide/07-gates.md`](docs/guide/07-gates.md) the checks that hold it.

## The evidence

I measured whether the instruction file earns its place with a bench: ten prompts written the way a designer asks, each run by a fresh coding agent in a consumer project with the package installed, and the result scored mechanically on five dimensions (compile, imports, tokens, API use, accessibility). One prompt under one configuration is a cell.

- **The baseline** (9 November 2026, 20 cells, configurations `none` and `current`): mechanical scores of 97.1 without `AGENTS.md` and 97.4 with it. Every lost point was one lint rule, a raw `rem` width, in two places where the package gave no token. `task-list` scored 0.33 on tokens without the instruction file and 1.0 with it; `invoices` scored 0.20 with and without it. A cell with `AGENTS.md` took 226 s on average, one without it 107 s.
- **The contracts**: the token lint shipped as `sable lint` in the package, the missing width steps, token descriptions in `tokens.json`, and the first doc objects.
- **The cut** (the same day): `AGENTS.md` went from 1,896 to 777 words. The run was stopped at 19 of 30 cells. In the cells that were scored, the cut lost no mechanical score: every `cut` cell scored 100 on all five dimensions, as did every `none` cell. The one deviation was `new-contact` under the pre-cut file (98, one axe finding). `task-list` and `invoices` scored 1.0 on tokens in every configuration, `none` included: the width steps shipped in the package closed the gap the baseline found, which the instruction file had not closed for `invoices`.
- **The limits**: one cell per prompt and configuration shows a direction, not a fine difference. Judgment (the right component for the intent, emphasis, states, no re-implemented primitives, nothing invented) was not scored. After the cut the mechanical scores no longer separate the configurations, so the bench now serves as a regression check rather than a scoreboard.

The five fairness invariants every run kept, from the Astryx vibe-tests protocol:

1. Same prompts and the same evaluator for every configuration; the scorer never sees which configuration it scores.
2. Only the instruction file varies: same fixture, package tarball, model, tools and permissions.
3. The components a prompt expects are never shown to the agent.
4. The agent works in a consumer project outside the repository, with the package in `node_modules`.
5. A fresh agent per cell, with no user settings, MCP servers, skills or web access.

The details are in the [bench README](bench/agent-readiness/README.md), the two run reports ([baseline](bench/agent-readiness/runs/baseline-2026-11-09.md), [cut](bench/agent-readiness/runs/cut-2026-11-09.md)) and the [research note](docs/research/agent-readiness.md) that set up the question.

In the private repository, ten CI checks hold the contract:

- `check`: format and lint (Biome);
- `typecheck`: strict TypeScript;
- `tokens`: the token lint, plus drift checks on the generated token and component-doc files;
- `test`: unit tests and the repo-wide gates (tiers, palette contrast, markup, layout registry);
- `stories`: every story in a headless browser at 390 × 844, with accessibility, opaque-surface and phone-fit gates;
- `stories-desktop`: the same at 1280 × 900, without the phone-only gates;
- `layout-motion`: the layout-stability audits and the check that no story moves on its own;
- `build`: the package build;
- `registry`: the shadcn-format registry stays in step and installs into a throwaway app;
- `public`: the public showcase build and its exposure gate.

Those run in the private repository. The CI of this repository runs the lint's tests and checks the documents' internal links on every push; external links are checked weekly.

## What is here

| Folder | What it is |
| --- | --- |
| `contract/` | `CLAUDE.md`, the working contract of the private repository, and `AGENTS.md`, the rules for apps that use the package. Exhibits as of `bb7600e`, each with a header that says what it is. |
| `docs/` | Four chapters of the guide (method, adding a component, gates, decisions) and the agent-readiness research note. |
| `src/lint/`, `bin/` | The token rules and the `sable lint` command, as the package ships them. |
| `test/` | Vitest tests for the rules and the command, ported from the private repository. |
| `example/` | A card written with raw values, its token twin, and the lint's real output on them. |
| `bench/agent-readiness/` | The bench: runner, scorer, prompts, configurations, fixture and the two run reports. |
| `scripts/` | The link check this repository's CI runs. |

## Try the lint

```sh
npm ci
npm test
npm run example
```

`npm run example` runs `sable lint` on `example/` and exits with code 1, which is the point: the card in `example/src/InvoiceCard.tsx` has eight findings under seven rules, and `InvoiceCard.fixed.tsx` says the same with tokens and passes.

```text
example/src/InvoiceCard.tsx:8  raw px length  18px
example/src/InvoiceCard.tsx:8  raw rem/em length  22rem
example/src/InvoiceCard.tsx:9  off-grid length  gap-1.5
example/src/InvoiceCard.tsx:11  z-index literal  z-50
example/src/InvoiceCard.tsx:11  default Tailwind colour  bg-amber-500
example/src/InvoiceCard.tsx:11  default Tailwind colour  text-black
example/src/InvoiceCard.tsx:15  hex colour  #a39e98
example/src/InvoiceCard.tsx:18  duration or easing literal  duration-200

sable lint: 8 findings in 1 file (2 files checked).
  1  raw px length
  1  raw rem/em length
  1  off-grid length
  1  z-index literal
  2  default Tailwind colour
  1  hex colour
  1  duration or easing literal
Use a Sable token (a utility such as p-4 or bg-surface, or var(--space-4)), or mark a deliberate exception with `// token-lint: allow — <reason>`.
```

## How this is built

I write the rules and decide how things look. Most of the code is written by coding agents, and I review every change.

## Provenance

This repository is a slice of a private repository as of 20 November 2026 (commit `bb7600e`), which had 129 commits and 125 merged pull requests at that point. This repository starts with a clean history. File paths in code font inside the copied documents and in source comments name files of the private repository. The bench cannot be re-run without the private package, so its reports are a fixed record.

## Links

- Showcase: https://sable-ui.vercel.app
- Portfolio: https://portfolio-bubley.vercel.app

## License

MIT for code, CC BY 4.0 for texts. See [`LICENSE`](LICENSE).
