# Agent-readable Sable: what the prose should become

*A research note from the private Sable repository as of `bb7600e`. PR numbers and paths refer to that repository.*

> Research, November 2026. A draft for a decision, not a rule. Section 6 lists the sources; a claim without a source is our own reading of this repository on 9 November 2026.

---

## 1. Short version

The question, from a post about Southleft's Open Design System Bench: _what in your AGENTS.md should really live in a token?_ Their data: one wrong word in the file cost 19 of 90 runs; after replacing most of the prose with pointers to auto-generated contracts, the score held at about 90 with 41% fewer tokens and 22% less time.

Three tests for every sentence an agent reads:

1. **Does it sit where the value is picked?** A paragraph in `AGENTS.md` is far from the moment an agent types `bg-surface-raised`; a description on the token is not.
2. **Could a contract replace it?** A type, a lint rule, a generated table, a hook. Contracts do not go stale and cannot be misread.
3. **Is it judgment?** What should exist, which component fits an intent, where text may sit over a wash. That stays prose, written as language and principles, not as a list of answers.

Applied to Sable: `AGENTS.md` (1,800 words, 19 rules) and `CLAUDE.md` (69 KB, about 17k tokens loaded into every session) repeat what the lint gate, the prop types and the token comments already say, and in two places they carry a changelog inside a rule. The token comments already do the right thing but reach only a reader of the CSS file. The plan in section 5 ships the contracts first and cuts the prose second, in that order, because Southleft cut first and dropped from 90 to 72 before they put the pointer back.

---

## 2. What the sources say

### 2.1 Southleft — the bench behind the numbers

- Each of 90 cells measures imports, API fidelity, token discipline, accessibility, compile and judgment. All but judgment are mechanical and depend on discoverability.
- **Deleting 90% of `AGENTS.md` first dropped the score from 90 to 72.** A prop list went with it and nothing pointed at the auto-generated contract. 107 lines of pointers plus a stronger validation gate brought it back to 90 at a tenth of the size.
- **Bare runs without any instruction file scored higher on the mechanical dimensions** in both systems tested, whenever the file hard-coded what the agent could discover itself: component lists, token lists, even "ghost tokens" hallucinated by the agent that wrote the file. Stale, duplicated, authoritative-looking text is a source of hallucination.
- Principle: _one truth in one place; everything else redirects to it._
- Judgment is separate. A password field with a show/hide button scored 100 on mechanics and 30 on judgment because the input had no slot for the button. More documentation did not move it. A missing API is not a documentation gap.
- Astryx (eight years inside Meta) and Southleft's first-phase system tied on the same 90 cells: 95.68 vs 96.19, the same 77 mechanically perfect cells.

### 2.2 Southleft — machine-readable tokens (Kelsey Ploransky)

- A token can be valid and still useless to an agent if the name does not say where it belongs. Primitives may be appearance-named (`blue-500`); at the point of use the semantic name carries the decision.
- **The description says where the token may and may not go**, including the backgrounds a colour may sit on:
  `"Secondary text on color.background.surface and color.background.raised. Do not use on brand or danger fills."`
  That is both a hint for the agent and a rule a reviewer can check.
- If the system has both `muted` and `subtle` and nobody can explain the difference, resolve it before asking an agent to choose.
- Published token names are an API: mark deprecations, name replacements, give renames a migration path.
- Put checks where the work happens: lint production code for hard-coded values and deprecated references; check design files for local values; run accessibility and visual regression on affected states.
- Documentation states intent; linting tells you whether the intent reached the product.

### 2.3 Astryx (Meta, open source, June 2026)

- `AGENTS.md` is the canonical, tool-agnostic instruction surface. `CLAUDE.md` is three lines: read `AGENTS.md`, read the nearest nested one, do not duplicate.
- **Component documentation lives next to the code** in a typed `{Name}.doc.mjs` exporting a `ComponentDoc`: `usage.description`, `bestPractices` as `{guidance: true|false, description}` pairs (do / don't), `accessibility` entries with WCAG criterion, requirement and the states they apply to, `keywords` for retrieval. The CLI (`astryx docs`) serves the same object to agents; the site is built from it. One truth, two readers.
- File headers are at most about 12 lines with `@input`, `@output`, `@position`. Comments explain a reason, a constraint or a quirk, and **never cite dates, pull requests or spec numbers**.
- Knowledge records declare `authority: draft | current | archived`; only `current` governs. Approval is never inferred from merged code or silence.
- `internal/vibe-tests`: 21 prompts in 10 categories, `expectedComponents` hidden from the agent, five fairness invariants (same evaluator, only the system varies, never leak the answer, representative environment, context-free sub-agents). **Test the real delivery mechanism, the package in `node_modules`, not the source repository.** A degradation mode probes quality across a 10-turn conversation with filler and distractor turns.
- Principle "guidance over enforcement": a component renders whatever it is given; opinions live in docs and examples. In tension with Southleft's "checks where the work happens"; both systems scored the same.

### 2.4 Uber — uSpec and Base MCP

- One agent skill per spec section: anatomy, API, properties, colour annotation per element and state, structure (dimensions, spacing, density), screen reader (VoiceOver, TalkBack, ARIA). Each skill loads schemas and reference documentation so the agent _selects from documented values_ instead of inventing them.
- Base MCP (not read, the page needs JavaScript): an MCP server exposing docs, tokens, icons and component context to agents.

### 2.5 Smaller points

- Skills over prompts (Ajay Mongia): a prompt gives a result once; a skill encodes the process so the fifth project matches the first.
- Edge cases before "done" (Mariia Ober): empty, overflow, async, keyboard and screen reader. Judgment material; belongs in a component's do / don't list.
- Knowledge graphs over markdown (Ary Vincench, Graphiti): built for large systems. For 51 components an index plus one truth per component gives the same retrieval benefit.

---

## 3. Sable today, measured

| Surface     | Fact                                                                                                                                                                                        | Reading                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `AGENTS.md` | 1,800 words, 19 rules, 14 numeric literals. Rule 10 contains "6 November 2026" and a rename table (old `md` 32 is now `xs`…).                                                               | A changelog inside a rule is the "one wrong word" waiting to happen.                                         |
| `CLAUDE.md` | 69 KB. The _Token system_ section restates every rule of `scripts/lint-tokens.mjs`, whose fixtures are in `src/__tests__/lint-tokens.test.ts`.                                              | Two truths. The script and its tests are the real one.                                                       |
| Lint gate   | `pnpm lint:tokens` runs on `src/components/` only (pre-commit, CI).                                                                                                                         | Rules 8, 10, 11 and 19 of `AGENTS.md` are long _because_ the gate does not travel with the package.          |
| Prop types  | `avatars.tsx` documents the full size ladder on `size?` (`xs` 32 … `5xl` 120). `button.tsx` documents `variant`/`size`.`asChild` does not exist as a prop.                                  | Rules 3, 4 and 10 duplicate what the agent sees at the moment of choice.                                     |
| Tokens      | Every semantic token in `src/globals.css` has an inline purpose comment (`--surface: cards, panels, sidebars`). `registry/public/r/tokens.json` is a shadcn registry item, not a DTCG file. | Descriptions exist but reach only a reader of the CSS. No `$description` travels with the token into an app. |
| Consumer    | A consumer app consumes `@sable/ui` and has no gate, no token table, no component docs beyond JSDoc in `node_modules`.                                                                               | This is the environment any bench must run in.                                                               |

Rules that are judgment and should stay prose: 5 (do not fork a component), 7 (tooltip is plain text), 12 (text over a wash), 14 (at most four glass surfaces, never glass on glass), 15 (where the backdrop lives), 17 (a capsule is never a second navigation bar).

### First findings (9 November 2026)

The bench harness (PR #66) ran one smoke cell and a baseline. While triaging its first finding, a supposed stale JSDoc on Input's `size` prop, the opposite turned out to be true: the code, the token `--field-height-sm`, the JSDoc, the tests and the guide all said a `sm` text field is 40 (Mariia's decision of 5 November 2026); only `AGENTS.md` rule 4 still said 36. The same rule also carried `xs` 24 where the code has had 32 since the same day. Both are corrected in PR #68. Two numbers in one rule drifted from the code within four days of the decision, while every contract (token, type, test, generated guide) kept up. That is the case for section 4, decision 1 and 6, in one example.

The baseline ran the same evening: 10 prompts × 2 configurations, $10.12. Mechanical scores tied (97.1 without `AGENTS.md`, 97.4 with it); compile, imports, expected components and axe were perfect in all 20 cells. Every lost point was one lint rule, a raw `rem` width, in two places the package gives no token for: Data Table column widths and a Popover width. The repo's own demo writes `calc(var(--space-1) * 56)` there and its test writes `"6rem"`, so the API invites the raw value. The instruction file did not prevent it (the same `invoices` cell scored 0.20 in both configurations) and cost 2.1× the time per cell. Two conclusions for section 4: the width is a missing API (decision 3 widens to "ship the gate and close the gaps it reveals"), and the first cut can be measured against this baseline. Full tables: `bench/agent-readiness/runs/baseline-2026-11-09.md` on PR #66.

---

## 4. Decisions proposed

1. **Contract before cut.** Nothing leaves `AGENTS.md` until the thing it pointed at exists and is linked. Measured, not assumed (section 5, step 5).
2. **Invert the files.** `AGENTS.md` becomes canonical for every agent; `CLAUDE.md` points at it and keeps only what is specific to Claude Code (ports, skills, working with Mariia).
3. **Ship the gate.** `lint-tokens` becomes a bin in `@sable/ui` (or a registry item) so an app runs `sable lint`. Rules 8, 10, 11, 19 collapse to one line each.
4. **Descriptions travel with the token.** Generate a DTCG `tokens.json` with `$description` from the comments in `globals.css`; publish it in the package; have Storybook Foundations read the same file. Rewrite descriptions in the _allowed / not allowed_ form. Audit the semantic layer for overlapping pairs (`text-muted` vs `text-secondary` and the like) and resolve them before describing them.
5. **One doc object per component.** A typed `{name}.doc.ts` next to the component: description, do / don't pairs, accessibility per state, keywords. Storybook Docs and any future CLI or MCP read it. JSDoc on props stays the API truth.
6. **No dates or changelogs in rules or comments.** Renames go to the changeset and the migration note; a rule states the present.
7. **Judgment stays prose and gets shorter.** Written as language and principles. Rule 10's decorative-colour principle is a good example; its size table is not.

---

## 5. Plan and how to measure it

1. Baseline bench, modelled on Astryx vibe-tests: ten prompts ("add a settings screen", "a list with filters and an empty state", "a password field with show/hide"…), run from a fresh consumer project with `@sable/ui` installed, three configurations: no `AGENTS.md`, current `AGENTS.md`, cut `AGENTS.md`. Score imports, token discipline (the gate), compile, accessibility (axe), and a short judgment rubric. Record tokens and time.
2. **Done.** Ship `sable lint` (#69); widths become steps, the gap the baseline found (#70); generate DTCG with descriptions (#71); add the first five doc objects (Button, Avatar, Table, Sheet, Page Content) (#72).
3. **Done (#73).** Rewrite `AGENTS.md`: pointers for mechanics, prose for judgment, no numbers that a type or token already carries. Target: under 600 words; landed at 777, see below.
4. Reduce `CLAUDE.md`: drop _Token system_ to a pointer at the script and its fixtures; keep architecture, commands and the working agreement. **Started in #73:** the two rule lists became pointers at `src/lint/rules.mjs` and `lintGlobals` (906 → 524 words in that section).
5. Re-run the bench. Keep the cut only if the score holds; otherwise find the pointer that is missing, as Southleft did.

### The cut (9 November 2026)

`AGENTS.md` went from 1,896 to 777 words (PR #73). Of 113 facts in the 19 rules, 63 moved to a contract the rule now names (`sable lint`, `tokens.json`, the doc objects, the prop types and their JSDoc, the package README); 24 stay as judgment; 19 stay as prose because no contract carries them yet; 7 were dropped (two links to files the package does not ship, one repo-side detail, a date, the avatar rename table that belongs to the changeset, a list size the component sets itself, and one stale claim). The rules keep their numbers, because the doc objects cite them. The 19 waiting facts are about 168 words; without them the file would sit near the 600 target. What retires each one is in the gaps list (a companion note, not published). Rereading every number against the code found a fifth that had drifted the same day as the first four: rule 17 gave a bell's Popover `width="sm"` (384) while the Popover `width` JSDoc, shipped in the types, called `md` (512) the step for "a feed or a list". Mariia kept `sm`; the JSDoc now says so. The baseline's `notifications-bell` agent had written 26rem, between the two. One claim was stale rather than wrong-numbered: rule 13 named `--stage-image-blend` and `--stage-image-opacity` as the look of a Stage and called multiply over Warm olive, while the default (muted) Stage reads `--stage-image-blend-muted` (multiply, every palette) and `--stage-image-opacity-muted`; the rule no longer makes the claim and the Stage `image` JSDoc now says what a muted Stage reads. The cut is measured by the bench's `cut` configuration against `current` (the pre-cut file, frozen in `bench/agent-readiness/configs/AGENTS.before-cut.md`) and `none`, before and after merge.

Open question: whether to also expose the doc objects through an MCP server, as Uber and Astryx do. Not before the bench shows the package-level files are not enough.

---

**Step 4 measured (9 November 2026).** The cut ran against `none` and the pre-cut file on one package build; stopped at 19 of 30 cells once every `cut` cell had scored 100. No mechanical loss. The bench is now saturated and becomes a point-check tripwire; see `bench/agent-readiness/runs/cut-2026-11-09.md`.

---

## 6. Sources

- Southleft, _What Does AI-Readiness Mean in Design Systems?_ (Cris Morales, 29 Sep 2026) — https://southleft.com/insights/design-systems/what-does-ai-readiness-mean-in-design-systems/
- Southleft, _Machine-readable design tokens for AI-ready component libraries_ (Kelsey Ploransky) — https://southleft.com/insights/design-systems/machine-readable-design-tokens-for-ai-ready-component-libraries/
- Astryx repository: `AGENTS.md`, `CLAUDE.md`, `packages/core/src/Button/Button.doc.mjs`, `internal/vibe-tests/README.md` — https://github.com/facebook/astryx
- Uber, _How Uber Built an Agentic System to Automate Design Specs in Minutes_ (Ian Guisard, 11 Mar 2026) — https://www.uber.com/blog/automate-design-specs/
- Uber Base MCP — https://uber.design/base-mcp (not read; requires JavaScript)
- LinkedIn posts that pointed here: Ary Vincench (design.md and Graphiti), TJ Pitre (tokens), Rich Holmes (uSpec), Ali Asghar Aamir (Base MCP), Megs Armour (Astryx trial), Mariia Ober (edge cases), Ajay Mongia (token skill), Ana State (who is working on this).
