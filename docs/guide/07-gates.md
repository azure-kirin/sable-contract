# 07 · Gates

*An excerpt from the guide of the private Sable repository as of `bb7600e`. Paths and commands in code font name files in that repository. Chapters 02–05, 08 and 09 are not published.*

A gate is a check that fails. CI runs ten of them, as named checks, in three workflow files — one per tier, so marking a pull request ready or labelling it starts only the tier it adds:

- **fast** (`ci.yml`): `check`, `typecheck`, `tokens`, `test` — every pull request, drafts included;
- **review** (`ci-review.yml`): `stories`, `build`, `registry`, `public` — once a pull request is ready for review (or a draft labelled `full-ci`);
- **heavy** (`ci-heavy.yml`): `stories-desktop` and `layout-motion` — a pull request labelled `full-ci`, one at a time.

Every push to `main` runs all three. No check may hold a fixed port or a fixed temp path, and a unit test gets 15 s (`testTimeout`). Git hooks run several earlier — `pnpm check` and `pnpm lint:tokens` before each commit, `pnpm typecheck`, `pnpm test` and the drift checks before each push.

| CI check          | Command                                                                       | Runs where                                                    |
| ----------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `check`           | `pnpm check`                                                                  | pre-commit, CI (fast)                                         |
| `tokens`          | `pnpm lint:tokens`, `pnpm tokens:dtcg --check`, `pnpm component-docs --check` | pre-commit (lint), pre-push (drift), CI (fast)                |
| `typecheck`       | `pnpm typecheck`                                                              | pre-push, CI (fast)                                           |
| `test`            | `pnpm test`                                                                   | pre-push, CI (fast)                                           |
| `stories`         | `pnpm test:stories`                                                           | CI (review; run it locally before a PR)                       |
| `build`           | `pnpm build`                                                                  | CI (review)                                                   |
| `registry`        | `pnpm registry --check`, `pnpm registry:smoke --next`                         | pre-push (`--check`), CI (review)                             |
| `public`          | `pnpm build:site:public`, `SABLE_PUBLIC=1 pnpm test:stories`                  | CI (review)                                                   |
| `stories-desktop` | `pnpm test:stories:desktop`                                                   | CI (heavy; run it locally before a PR)                        |
| `layout-motion`   | `pnpm audit:layout`, `pnpm check:self-motion` at 1280 and 390                 | CI (heavy) against one built Storybook; locally against the local Storybook |

## check — format and lint

Biome. Most findings fix themselves with `pnpm fix`; what remains is a real lint error with a rule name to search for.

## tokens — no raw values

`scripts/lint-tokens.mjs` reads every `.ts`, `.tsx` and `.css` file under `src/components/`, stories included and tests not, and then `src/globals.css`. Each finding prints as `file:line  rule  offending-text`.

| Rule                                             | Instead                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| hex colour, colour function                      | a semantic colour; `color-mix()` over tokens is fine                                                         |
| raw px, rem or em length; unitless px in a style | a spacing step, `--spacing(n)`, `calc(var(--space-1) * n)` (`0px`, `1px` are fine)                           |
| z-index literal                                  | `z-(--z-popover)`, or `z-[calc(var(--z-sticky)+1)]`; `-z-1`…`z-9` only inside a component                    |
| duration or easing literal                       | `duration-fast`, `ease-out` (`duration-0` is fine)                                                           |
| shadow, radius, type size, opacity literal       | `shadow-2`, `rounded-md`, `text-sm`, an opacity token                                                        |
| breakpoint literal                               | a `--breakpoint-*` or `--container-*` step in the `@theme` block                                             |
| primitive token                                  | the semantic alias: `--primary`, not `--accent-400`                                                          |
| meaning colour in decoration                     | aura, identity or greys, in Ambient Wash, Avatars, Skeleton and Stage                                        |
| aura or identity in meaning                      | a meaning colour or a grey, in every other component (stories aside)                                         |
| text under 14 px (a ratchet)                     | `text-sm`, or `// text: 12px — <reason>` (in a `sm` size, a named exception only)                            |
| off-ladder spacing (a ratchet)                   | 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 96; a story's room for a layer, `// room: <what lies there>` |
| padding under 8 (a ratchet)                      | padding from 8 (`p-2`); a kept 4 names its clearance, `// clearance: <what it clears>`                       |
| alpha fill at rest                               | a surface token or `tint-<colour>/<n>`; alpha ink only with a state (`hover:`)                               |
| page colour as ink                               | `text-on-fill`, `border-on-fill/25` on a solid fill                                                          |
| default Tailwind colour                          | a Sable colour (`bg-surface`, `text-text-secondary`); the default palette is cleared                         |
| important modifier                               | fix the specificity; the marker for overriding a library's inline style                                      |
| deprecated token                                 | the new name it prints (`bg-accent → bg-primary-soft`); the alias goes in the next minor                     |

In `globals.css` it also fails a near-duplicate colour primitive (ΔE under 0.01 in one palette), two steps of one size scale with the same value, a literal colour in the semantic layer (`--black` and `--white` are primitives) a semantic token that reads a primitive one palette lacks, and a size token off the 4 px grid.

`src/foundations/` is out of scope on purpose: raw values there are labels describing tokens. The source rules live in `src/lint/rules.mjs`, which the package also ships: apps run them as `sable lint` (chapter 09, not published), without the decoration rules, the 14 px floor and the `globals.css` half; the spacing ladder and padding from 8, ratchets here, are plain rules in an app (an exception carries its line marker). Each rule has one bad and one good sample in `src/__tests__/lint-tokens.test.ts`; a new rule adds both.

## typecheck

`tsc --noEmit`, strict, with unchecked index access on. Fix the type; do not cast it away.

## test — unit tests and repo gates

`vitest` in jsdom. Beside each component's own tests, a few files hold the whole repo:

| File                                                                               | Fails when                                                                                                                                                    |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/__tests__/tier-alignment.test.ts`                                             | a folder and its Storybook title disagree, or an import points upward                                                                                         |
| `src/__tests__/palette-contrast.test.ts`                                           | a palette drifts from `sets.ts`, loses contrast, or decoration reads meaning                                                                                  |
| `src/__tests__/layout-registry.test.ts`                                            | an audit names a missing story, a probe story is unaudited, or the coverage doc is stale                                                                      |
| `src/__tests__/docs.test.ts`                                                       | the guide or README names a story, a script or a token that does not exist, or the counts are wrong                                                           |
| `src/__tests__/markup.test.tsx`                                                    | a component renders more unnamed `div` / `span` sites, or deeper parts, than `markup-baseline.json` allows — or fewer, until `pnpm markup:baseline` lowers it |
| `src/__tests__/root-attributes.test.tsx`                                           | a root drops an axis it has (`data-variant` / `-size` / `-intent` / `-tone`) in some story, or a component's `className` misses its root                      |
| `src/__tests__/loading.test.tsx`                                                   | a data display, loading, draws no Skeleton or a spinner; or a new component is neither a data display nor says why not                                        |
| `src/__tests__/overview-pages.test.tsx`                                            | an Overview shows Controls, Reset demo or a status line; a scene's control changes the page outside it or navigates; a staged layer closes                    |
| `src/__tests__/markup-picker.test.ts`                                              | a Gallery's play gains or loses `expectPartsPickable` without its pending list following                                                                      |
| `material-contrast.test.ts`, `presence.test.ts`, `field.test.ts`, `stage.test.tsx` | text loses contrast on glass, the wash or the stage; a colour vanishes; anything turns olive                                                                  |

`pnpm palettes --check` and `pnpm coverage:layout --check` are the same drift checks as standalone commands.

## stories and stories-desktop — every story in a real browser, twice

`pnpm test:stories` renders every story in headless Chromium at 390 × 844, `pnpm test:stories:desktop` at 1280 × 900, and each runs the play functions — the only place plays run: on the local Storybook, in the built workshop and in the showcase they are cut from the source (08 · Storybook, not published). They are two Vitest projects, `storybook` and `storybook-desktop`, over the same stories; the desktop one runs its files one at a time (`fileParallelism: false`), because at that size pages side by side starve each other of frames and a play's short transition outlasts its one-second wait. The sizes live in `.storybook/test-viewport.ts`, and the test runs are the only place they apply: Vitest's `browser.viewport` is only the iframe's first size, because `@storybook/addon-vitest` sizes the iframe again before each story, to the option `globals.viewport` names and to 1200 × 900 when it names none. So `vitest.config.ts` pins that global for each project and names the project's window (`SABLE_TEST_VIEWPORT`), and `.storybook/preview.ts` declares the options in the test runs alone. The runs have no Storybook shell, so the preview gives a `padded` story the shell's 1rem itself; without it a story would pass 32 px narrower than it is on the local Storybook.

The phone run takes a play's phone arm (`belowBreakpoint()`), the desktop run its desktop arm: Popover and Dialog's regular padding of 24, Top Bar → Composed Desktop on a wide window. `isDesktop()` (`src/foundations/_measure.ts`) guards what a story must show at 1280 — Page Content's 32 gutters and aside beside the content, the unfolded Filters and Pagination Bar, Form Section's two columns, Person Card's header row, Setting Row's full control column, Notification Feed's spelled-out Mark all as read, System Banner's wider gutter, Data Table's one-row footer — so the desktop run fails if a story stops reaching the state it is there to check. After each story:

- **Window size** — a story that ran at any other size than its project's fails ("This run renders at 390 × 844 (sablePhone), but this story ran in 1200 × 900…"), so the gates below cannot quietly stop testing their window.
- **a11y** — the a11y addon's violations fail the story (`a11y: { test: "error" }`), in both windows.
- **Opaque surfaces** — every part listed in `OPAQUE_SURFACES` must have an opaque computed background, in both windows. The error lists each translucent part by name.
- **Glass budget** — phone run only: more than four glass surfaces on screen, or more than two liquid, fails the story, with the contract's exceptions (the bars count as two, a bell's feed panel, the Materials reference pages, and the specimen pages that set several specimens side by side, each listed with its reason in `GLASS_SPECIMEN_PAGES`; `src/__tests__/glass-budget.ts`).
- **Quiet lines** — phone run only: a Specimen's note, a sample's name and a scene's caption are 14 px regular in the secondary ink, a name centred and a caption left-aligned, read against the live tokens (`src/__tests__/quiet-lines.ts`).
- **Phone fit** — phone run only: any story fails when the page is wider than the viewport ("The story "Overview" is 612px wide in a 390px viewport…"). Make frames fluid (`w-full max-w-…`) or let wide content scroll inside its own frame; never let the page scroll sideways. There is no exclusion list and no story-level viewport.

If it passes locally and fails in CI, the usual cause is the Playwright browser or a stale lockfile.

## layout — nothing moves that should not

`pnpm audit:layout` runs the registry in `scripts/layout-audits.mjs` against the local Storybook (`pnpm audit:layout dialog sheet` runs some; CI serves a built Storybook). For each action it measures named anchors (`data-slot` selectors) before, during and after, and prints per-axis deltas. A failure reads like this (an illustration, not a real run):

```text
━━ filters (<storybook>/iframe.html?id=02-patterns-filters--playground&viewMode=story)
  action: pick Status: Active
    ✗ during — summary: Δx 0  Δy 0  Δw 14  Δh 0
```

A delta means the action moved something it promised to hold: reserve the slot, size the box for its widest value, or translate instead of resizing. The fix recipes for the recurring causes are in the `layout-stability` skill.

## motion — nothing moves on its own

`pnpm check:self-motion` (`scripts/self-motion.mjs`) opens every story in the sidebar at 1280 × 900 and 390 × 844 and watches it for three seconds without touching it: scroll, focus, the box of every `data-slot`, layout shifts since navigation, finite animations still running and three screenshots compared in 16 px tiles (08 · Storybook). CI builds Storybook and serves it (`--static storybook-static`), so the plays are cut exactly as on the local Storybook and in the showcase. Locally it runs against the Storybook dev server, or `--static <dir>` against a build of your own; pass story ids to run some. Any finding fails the check and is printed under the story and the viewport it moved in (an illustration, not a real run):

```text
phone 390 × 844: 198 stories
  ✗ 01-items-progress--gallery
      pixels changed (shot 0→1): 12 tiles in x 16–208, y 96–128
```

Designed loops are excused by rule — a drifting wash and infinite animations are masked — and the stories that loop on purpose are named in `LOOPING_STORIES`, each with its reason; everything else that moves is a bug in the story or the component.

If the browser goes away partway through (it closes, or a pass's context or its screenshot comparer does), the run stops taking stories and fails: it prints what it watched, then says which viewport it was in and which story ids were open, and a `--json` report carries an `incomplete` entry beside the viewports. It never retries, so a run that lost its browser never passes.

## build

`tsup` for the code and types, then the stylesheet, the fonts and the stage image into `dist/`. It fails on an import that cannot resolve or an export that does not exist.

## registry and public

`registry` keeps the shadcn registry in step with the component folders and installs it into a throwaway Vite and Next app (`registry/README.md`). `public` builds the public showcase and runs the exposure gate over it, `scripts/check-public-site.mjs`: the showcase holds what rendering needs and nothing more — no registry, no story source, no docgen, no workshop page, no a11y addon, no line of the repo's documents. A hit names the file and the marker; fix the source of the leak, never the marker (08 · Storybook). It then runs `SABLE_PUBLIC=1 pnpm test:stories`: the showcase's own stories, as that build strips them, under the opaque-surface and phone gates. The a11y checks stay with `stories`, which covers the same stories in the full set.

## Exceptions, written honestly

An exception is visible next to what it excuses, with a reason a reviewer can disagree with:

- **Token gate** — on the same line: `// token-lint: allow — <reason>` (in CSS, `/* token-lint: allow — <reason> */`). A designed duplicate primitive would be named in `ALLOWED_DUPLICATES` in the script, because the generated region takes no comments; there is none today.
- **Layout audit** — designed movement goes in the action's `mayChange` / `mayHide`, with a one-line comment saying why it moves. After restore nothing is exempt.
- **Opaque surfaces** — a part that is translucent by design (glass, a scrim) is left off the list, and the list's header says why; a block (the panel backing) stays listed with `:not([data-material=…])` for its translucent, tile, well and bare modes.

Never widen a gate to make a failure go away: no rule switched off in config, no story skipped, no anchor removed from an audit.

Next: 08 · Storybook.
