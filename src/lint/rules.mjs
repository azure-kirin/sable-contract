// The token rules — one module for every reader:
//
//   - `pnpm lint:tokens` (scripts/lint-tokens.mjs) runs RULES over Sable's own
//     component code, then checks src/globals.css with its repo-only half;
//   - `sable lint` (bin/sable.mjs, shipped in the package) runs CONSUMER_RULES
//     over an app's code through `lintAppSource`;
//   - the agent-readiness bench scores an agent's screen with `lintAppSource`,
//     so its `tokens` dimension is exactly what `sable lint` reports.
//
// Plain ESM with no imports: it runs from node_modules with no build step.
// Exported as `@sable/ui/lint`.
//
// Allowed everywhere: comment lines and any line carrying the marker
// `// token-lint: allow — <reason>` (or `/* token-lint: allow — <reason> */`
// in CSS) — the exception stays visible next to the code it excuses.

export const ALLOW_MARKER = "token-lint: allow";

/** Lengths that are fine as literals. */
const ALLOWED_PX = new Set(["0px", "1px"]);

/** CSS properties React treats a bare number on as pixels. */
const PX_STYLE_PROPS =
  "(?:padding|margin|gap|rowGap|columnGap|width|height|minWidth|minHeight|maxWidth|maxHeight|top|right|bottom|left|inset|fontSize|lineHeight|letterSpacing|borderRadius|borderWidth|outlineOffset)\\w*";

/** Primitive tokens (layer 1): components read their semantic alias instead. */
const PRIMITIVE =
  "--(?:(?:ink|accent|success|warning|danger|info)-\\d{2,3}|aura-\\d+-\\d{3}|identity-\\d+|scrim-\\d+|font-(?:size|weight|family)-[\\w-]+|line-height-[\\w-]+|unit|white|black)(?![\\w-])";

/** Meaning colours (DESIGN.md → Colour): never painted by decoration. */
const MEANING = "(?:primary|accent|success|warning|danger|info)";

/**
 * Renamed tokens, old name → new. Each old name stays one release as an
 * alias of its new one (`--accent: var(--primary-soft)`) in the marked block
 * of src/globals.css, its theme colour (`--color-<old>`) with it where it had
 * one, and is removed in the next minor. The "deprecated token" rule flags
 * every read of an old name — as a var(), a theme colour or a colour utility
 * (`bg-accent`, `text-on-status/25`) — in Sable's code and, through
 * `sable lint`, in an app's. To rename another token, add its pair here and
 * its alias in globals.css; `deprecated-tokens.test.ts` holds the two lists
 * to each other.
 */
export const DEPRECATED_TOKENS = new Map([
  // The top solid step: "overlay" is the scrim's word.
  ["--surface-overlay", "--surface-top"],
  ["--surface-overlay-edge", "--surface-top-edge"],
  ["--surface-overlay-elevation", "--surface-top-elevation"],
  // The quiet accent surface, apart from the --accent-* ramp.
  ["--accent", "--primary-soft"],
  ["--accent-foreground", "--on-primary-soft"],
  // One ink for every bright fill.
  ["--primary-foreground", "--on-fill"],
  ["--on-status", "--on-fill"],
  ["--hue-text", "--on-fill"],
  // Enter motion belongs to every popup; "layer" is the large modal layer.
  ["--layer-enter-scale", "--popup-enter-scale"],
  ["--layer-enter-offset", "--popup-enter-offset"],
  ["--layer-width-sm", "--content-width-sm"],
  ["--layer-width-md", "--content-width-md"],
  ["--layer-width-lg", "--content-width-lg"],
]);

/** Renamed utilities, old class → new, kept and removed like the tokens. */
export const DEPRECATED_UTILITIES = new Map([["depth-overlay", "depth-top"]]);

/** The utilities that take a theme colour, for the deprecated-name rule. */
const COLOUR_UTILITY =
  "(?:bg|text|border(?:-[xytrblse])?|ring|ring-offset|outline|fill|stroke|divide|decoration|caret|placeholder|shadow|from|via|to|tint)";
const names = (map) => [...map.keys()].map((name) => name.replace(/^--/, "")).join("|");
const DEPRECATED = new RegExp(
  [
    `--(?:color-)?(?:${names(DEPRECATED_TOKENS)})(?![\\w-])`,
    `(?<![\\w-])${COLOUR_UTILITY}-(?:${names(DEPRECATED_TOKENS)})(?![\\w-])`,
    `(?<![\\w-])(?:${names(DEPRECATED_UTILITIES)})(?![\\w-])`,
  ].join("|"),
  "g",
);

/** The new name for a deprecated token, theme colour or class (`bg-accent` → `bg-primary-soft`). */
export function replacementFor(match) {
  if (DEPRECATED_UTILITIES.has(match)) return DEPRECATED_UTILITIES.get(match);
  for (const [old, next] of DEPRECATED_TOKENS) {
    const bare = old.slice(2);
    if (match === old || match === `--color-${bare}`)
      return match.replace(bare, next.slice(2));
    if (match.endsWith(`-${bare}`))
      return match.replace(new RegExp(`${bare}$`), next.slice(2));
  }
  return undefined;
}

/**
 * Decoration: Sable's own components that paint colour which means nothing
 * (the wash, the stage, avatar discs, skeletons), their stories, and the
 * story demos of other collections (`_demo*.tsx`). They read `--aura-*`,
 * `--hue-*` or greys. Empty State's decoration (its disc and illustration)
 * is grey or aura too; its danger mark is the one meaning it paints.
 */
const DECORATION = [
  "items/ambient-wash/",
  "items/avatars/",
  "items/skeleton/",
  "patterns/stage/",
];
const EMPTY_STATE = "patterns/empty-state/";
const isStoryDemo = (path = "") => /(?:^|\/)_[\w-]*demo\.tsx$/.test(path);
const isDecoration = (path = "") =>
  DECORATION.some((dir) => path.includes(dir)) ||
  path.includes(EMPTY_STATE) ||
  isStoryDemo(path);

/**
 * Meaning colours decoration still paints, `path match` → the visible fix.
 * Debt, to shrink: a new one fails, and one that goes must leave this list
 * (`lint-tokens.test.ts`).
 */
export const DECORATION_DEBT = new Map([
  // None today.
]);

/**
 * Meaning never reads aura or identity: outside decoration, Sable's own
 * component code paints no `--aura-*`, `--hue-*` or `--identity-*` colour.
 * Stories are left out (a story stages decoration around a component), and
 * so is Favicon, a brand mark that is neither (`MEANING_SCOPE_EXEMPT`).
 */
export const MEANING_SCOPE_EXEMPT = new Map([
  [
    "items/favicon/",
    "a brand mark, not decoration or meaning: its peach tile is aura 2 and its butter tile the button's colour, by design",
  ],
]);
const isMeaning = (path = "") =>
  path !== "" &&
  !isDecoration(path) &&
  ![...MEANING_SCOPE_EXEMPT.keys()].some((dir) => path.includes(dir)) &&
  !/\.(?:stories|test|doc)\.tsx?$/.test(path) &&
  !path.split("/").some((part) => part.startsWith("_"));

/** The decoration rule with another scope: `sable lint --decoration <glob>`. */
export function decorationRule(scope) {
  const rule = RULES.find(({ name }) => name === "meaning colour in decoration");
  return { ...rule, scope };
}

/**
 * The 4 px grid (Mariia, 13 November 2026):
 * every dimension is a multiple of 4 px. A Tailwind spacing / size step n is
 * n × 4 px (`--spacing` is 4), so a whole step is on the grid and a
 * fractional one is not (`p-1.5` 6 px, `p-0.75` 3 px); so is a
 * `calc(var(--space-1) * n)`, `var(--spacing) * n` or `--spacing(n)` with a
 * fractional n, and the 2 px token `--space-0-5`.
 */
const GRID_STEP_UTILITY =
  "(?:p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy]|inset(?:-[xy])?|top|right|bottom|left|start|end|w|h|size|min-w|min-h|max-w|max-h|translate-[xy]|scroll-[mp][xytrblse]?|basis|indent)";
const GRID_UNIT = "var\\(--(?:space-1|spacing|unit)\\)";
export const OFF_GRID = new RegExp(
  [
    `(?<![\\w-])-?${GRID_STEP_UTILITY}-\\d*\\.\\d+(?![\\w./])`,
    `${GRID_UNIT}\\s*\\*\\s*\\d*\\.\\d+`,
    `\\d*\\.\\d+\\s*\\*\\s*${GRID_UNIT}`,
    "--spacing\\(\\s*\\d*\\.\\d+\\s*\\)",
    "--space-0-5(?![\\w-])",
  ].join("|"),
  "g",
);

/** The marker that sanctions a 2 px value on its line: `// grid: 2px — <reason>`. */
export const GRID_2PX_MARKER = "grid: 2px";

/** The px an off-grid match stands for (`p-1.5` → 6, `* 2.5` → 10, `--space-0-5` → 2). */
export function offGridPx(match) {
  if (match.includes("--space-0-5")) return 2;
  const steps = match.match(/\d*\.\d+/g) ?? [];
  return Number(steps.at(-1) ?? 0) * 4;
}

/**
 * Interface text is 14 px or larger (CLAUDE.md → API conventions). A kept
 * 12 (`text-xs`) carries `// text: 12px — <reason>` on its line: a count
 * badge, a keyboard hint, a caption under a figure, the Bottom Bar's labels.
 * A `sm` size steps text to 14, never below, so the marker never excuses
 * `text-xs` in a `sm` entry of a size map — except in the files named in
 * TEXT_12_SM_EXCEPTIONS. A ratchet in the repo
 * (scripts/text-size-baseline.json).
 */
export const TEXT_12_MARKER = "text: 12px";

/**
 * The named exceptions to "a `sm` size steps text to 14" (Mariia,
 * 17 November 2026), path → why its `sm` stays 12. The line still carries
 * the marker; a new entry is a contract change. None today: Status Indicator
 * `sm` steps to 14 since 18 November 2026.
 */
export const TEXT_12_SM_EXCEPTIONS = new Map([]);
const SM_ENTRY = /(?:^|[{,])\s*["']?sm["']?\s*:\s*["'`]/;

/**
 * The spacing ladder (CLAUDE.md → Token system → Grid): padding and gaps
 * step 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64 · 96, Tailwind steps
 * 1 2 3 4 5 6 8 10 12 16 24 (0 and `px` too; a fractional step is the grid
 * rule's; a `--space-*` step counts only where the token exists, LADDER_TOKENS,
 * so `--space-24` is off it). In a story or a Docs page, room for a layer may
 * step off it when its line names it, `// room: <what lies there>`
 * (ROOM_MARKER). A ratchet in the repo (scripts/spacing-ladder-baseline.json),
 * in an app (`sable lint`) a rule: a deliberate exception carries the allow
 * marker.
 */
const LADDER = "(?:0|1|2|3|4|5|6|8|10|12|16|24)";
const LADDER_TOKENS = "(?:0|1|2|3|4|5|6|8|10|12|16)";
const SPACING_UTILITY = "(?:p[xytrblse]?|gap(?:-[xy])?)";
export const OFF_LADDER = new RegExp(
  [
    // A step never has a leading zero, so an id such as "p-001" is not one.
    `(?<![\\w-])${SPACING_UTILITY}-(?!${LADDER}(?![\\w.])|0\\d)\\d+(?![\\w./])`,
    `(?<![\\w-])${SPACING_UTILITY}-[[(](?:var\\()?--space-(?!${LADDER_TOKENS}\\b|0-5\\b)\\d+\\)?[\\])]`,
    `\\b(?:padding|gap|rowGap|columnGap)[\\w-]*\\s*:\\s*["'\`]?[^;"'\`]*var\\(--space-(?!${LADDER_TOKENS}\\b|0-5\\b)\\d+\\)`,
  ].join("|"),
  "g",
);

/**
 * Room for a layer in a story (CLAUDE.md → Token system → Grid): a padding or
 * gap off the ladder that leaves space for what lies over or beside the
 * content (a floating toolbar, a held-open panel, open tooltips), named on its
 * line. Only in story files (`*.stories.tsx`, the `_`-prefixed story helpers
 * such as `_collection-docs.tsx`); a component file never takes it.
 */
export const ROOM_MARKER = "// room: ";
const isStoryFile = (path = "") =>
  /\.stories\.tsx?$/.test(path) || /(?:^|\/)_[^/]*$/.test(path);

/**
 * Padding from 8 (CLAUDE.md → Token system → Grid): 4 is for gaps and small
 * clearances. A padding of 4 (`p-1`, `px-1`, `pt-(--space-1)`, a style's
 * `var(--space-1)`) is a small clearance only when its line names it,
 * `// clearance: <what it clears>`. A ratchet in the repo
 * (scripts/padding-baseline.json), in an app (`sable lint`) a rule with the
 * same marker.
 */
export const PADDING_4_MARKER = "// clearance: ";
export const PADDING_4 = new RegExp(
  [
    "(?<![\\w-])p[xytrblse]?-1(?![\\w./])",
    "(?<![\\w-])p[xytrblse]?-[[(](?:var\\()?--space-1\\)?[\\])]",
    "\\bpadding[\\w-]*\\s*:\\s*[\"'`]?[^;\"'`]*var\\(--space-1\\)(?!\\s*[*/])",
  ].join("|"),
  "g",
);

/** Every rule for source files (.ts, .tsx, .css), as the repo applies them. */
export const RULES = [
  {
    name: "hex colour",
    pattern: /#[0-9a-fA-F]{3,8}\b/g,
  },
  {
    name: "colour function",
    pattern: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/g,
  },
  {
    name: "raw px length",
    // Bounded by letters and digits, not `\b`: in an arbitrary class an
    // underscore stands for a space (`grid-cols-[80px_1fr]`, `[1fr_80px]`),
    // and a minus sign starts a negative length (`-4px`, `100%-4px`), while
    // `gap-12px` or `p1.5px` stay part of a name.
    pattern: /(?<![A-Za-z\d.]|[\w.]-)\d*\.?\d+px(?![A-Za-z\d])/g,
    // The grid's and the type floor's own markers (`// grid: 2px — <reason>`,
    // `// text: 12px — <reason>`) name a length, not a value.
    allow: (match, line = "") =>
      ALLOWED_PX.has(match) ||
      (match === "2px" && line.includes(GRID_2PX_MARKER)) ||
      (match === "12px" && line.includes(TEXT_12_MARKER)),
  },
  {
    // In code (a class value, a style string, a calc): prose in a story's
    // description may say "40rem".
    name: "raw rem/em length",
    // Bounded like a px length: `6rem_1fr` in an arbitrary class is a length.
    pattern: /(?<=[[_,"'`(*+/]|:\s?)-?\d*\.?\d+(?:rem|em)(?![A-Za-z\d])/g,
  },
  {
    name: "unitless px in inline style",
    pattern: new RegExp(
      `\\b${PX_STYLE_PROPS}\\s*:\\s*-?[1-9]\\d*(?:\\.\\d+)?(?![\\w%.])`,
      "g",
    ),
  },
  {
    // Global layers come from --z-* (`z-(--z-popover)`). Small integers
    // (-1…9) order siblings inside one component's own stacking context.
    name: "z-index literal",
    pattern:
      /(?<![\w-])z-\[(?![^\]]*var\(--z-)[^\]]*\]|(?<![\w-])z-\d{2,}\b|\bzIndex\s*:\s*["'`]?-?[1-9]\d*/g,
  },
  {
    name: "duration or easing literal",
    pattern:
      /(?<![\w-])(?:duration|delay)-(?:[1-9]\d*|\[[^\]]*\])|(?<![\w-])ease-\[[^\]]*\]|\bcubic-bezier\(|(?<![\w.-])\d*\.?\d+ms\b/g,
  },
  {
    // Shadows come from --elevation-* (`shadow-2`) or a component token.
    name: "shadow literal",
    pattern:
      /(?<![\w-])shadow-\[(?!var\(--[\w-]+\)\])[^\]]*\]|\bboxShadow\s*:\s*["'`](?!var\()/g,
  },
  {
    name: "radius literal",
    pattern:
      /(?<![\w-])rounded(?:-[a-z]{1,2})?-\[(?!var\(--[\w-]+\)\]|inherit\])[^\]]*\]|\bborderRadius\s*:\s*["'`](?!var\(|inherit)/g,
  },
  {
    name: "type size literal",
    pattern:
      /(?<![\w-])(?:text|leading|tracking)-\[(?!var\()[^\]]*\d[^\]]*\]|\b(?:fontSize|lineHeight|letterSpacing)\s*:\s*["'`](?!var\()/g,
  },
  {
    name: "opacity literal",
    pattern: /(?<![\w-])opacity-\[[^\]]*\]|(?<![\w-])opacity\s*:\s*["'`]?0?\.\d+/g,
  },
  {
    // Breakpoints and container sizes are tokens (--breakpoint-*,
    // --container-*): `@lg/feed:`, `md:`, never `@[37rem]:` or a length in
    // an @media / @container query.
    name: "breakpoint literal",
    pattern:
      /(?<![\w-])@?(?:min-|max-)?\[\d[^\]]*\](?:\/[\w-]+)?:|@(?:media|container)\b[^{]*\d(?:px|rem|em)\b/g,
  },
  {
    name: "primitive token",
    pattern: new RegExp(PRIMITIVE, "g"),
  },
  {
    // DESIGN.md → Depth → Surfaces are opaque: a resting fill is a surface
    // token or a `tint-<colour>/<n>`; alpha ink (`bg-text-primary/8`) belongs
    // to a state over an opaque parent, so it needs a variant (`hover:`,
    // `data-selected:`). Scrims and thumbs over content carry the marker.
    name: "alpha fill at rest",
    pattern: /(?<=^|[\s"'`])bg-[a-z][\w-]*\/(?:\d+|\[[^\]]*\])/g,
  },
  {
    // Ink written on a solid status or accent fill is --on-fill, never the
    // page colour: `text-background` is only dark while the theme is, so a
    // light theme would put light ink on the fill. --background stays a fill
    // (and a cut-out ring, `ring-background`, which matches the page).
    name: "page colour as ink",
    pattern:
      /(?<![\w-])(?:text|border|fill|stroke|divide|decoration|caret)-background(?:\/\d+)?(?![\w-])|(?<![\w-])bg-background\/(?:\d+|\[[^\]]*\])/g,
  },
  {
    // Tailwind's default palette is cleared (`--color-*: initial`), so
    // `bg-neutral-800` or `text-white` generates nothing: the element
    // silently loses its colour. Sable colours only.
    name: "default Tailwind colour",
    pattern:
      /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|via|to|outline|shadow|divide|decoration|accent|caret|placeholder)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)(?![\w-])/g,
  },
  {
    // `overflow-hidden!` / `!important` wins over everything, a consumer's
    // `className` included. Fix the specificity instead; a deliberate one
    // (overriding a library's inline style) carries the marker.
    name: "important modifier",
    pattern: /!important\b|(?<=[\w\])])!(?=[\s"'`]|$)/g,
  },
  {
    // CLAUDE.md → Token system → Grid: every dimension is a multiple of 4 px.
    // The one exception is 2 px, in extreme cases only, sanctioned on its
    // line by `// grid: 2px — <reason>`; 1 or 3 px (a quarter step) never.
    // In the repo it is a ratchet (`pnpm lint:tokens` counts it per file
    // against scripts/grid-baseline.json), in an app (`sable lint`) a rule.
    name: "off-grid length",
    pattern: OFF_GRID,
    allow: (match, line = "") =>
      line.includes(GRID_2PX_MARKER) && offGridPx(match) % 4 === 2,
  },
  {
    // DESIGN.md → Colour: decoration never paints a meaning colour, the
    // quiet --primary-soft included. --on-fill is a neutral ink, not one.
    // Empty State's danger mark is the meaning it carries.
    name: "meaning colour in decoration",
    scope: isDecoration,
    pattern: new RegExp(
      `(?<![\\w-])(?:bg|text|fill|stroke|border|ring|outline|from|via|to|shadow|decoration|tint)-${MEANING}(?:-soft)?(?![\\w-])|var\\(--(?:on-)?${MEANING}(?:-foreground|-soft)?\\)`,
      "g",
    ),
    allow: (match, _line, path = "") =>
      (path.includes(EMPTY_STATE) && /danger/.test(match)) ||
      DECORATION_DEBT.has(`${path} ${match}`),
  },
  {
    // The reverse: meaning never reads the aura or the identity hues, which
    // are decoration's (DESIGN.md → Colour).
    name: "aura or identity in meaning",
    scope: isMeaning,
    pattern:
      /(?<![\w-])(?:bg|text|fill|stroke|border|ring|outline|from|via|to|shadow|decoration|tint)-(?:aura|hue|identity)-[\w-]+|var\(--(?:aura|hue|identity|wash-aura)-[\w-]+\)/g,
  },
  {
    // CLAUDE.md → API conventions: interface text is 14 px or larger.
    name: "text under 14 px",
    pattern: /(?<![\w-])text-xs(?![\w-])/g,
    allow: (_match, line = "", path = "") =>
      line.includes(TEXT_12_MARKER) &&
      (!SM_ENTRY.test(line) || TEXT_12_SM_EXCEPTIONS.has(path)),
  },
  {
    // CLAUDE.md → Token system → Grid: padding and gaps on the ladder; a
    // story's room for a layer is named on its line.
    name: "off-ladder spacing",
    pattern: OFF_LADDER,
    allow: (_match, line = "", path = "") =>
      line.includes(ROOM_MARKER) && isStoryFile(path),
  },
  {
    // CLAUDE.md → Token system → Grid: padding from 8, 4 a named clearance.
    name: "padding under 8",
    pattern: PADDING_4,
    allow: (_match, line = "") => line.includes(PADDING_4_MARKER),
  },
  {
    // A renamed token or utility (DEPRECATED_TOKENS, DEPRECATED_UTILITIES):
    // its alias works for one release, then it is gone. Read the new name.
    name: "deprecated token",
    pattern: DEPRECATED,
    replace: replacementFor,
  },
];

/**
 * The rules that stay in the repo, with the reason each one does not apply to
 * an app's code. The last five are the token-file half of the gate
 * (`lintGlobals` in scripts/lint-tokens.mjs), which is not a source rule at all.
 */
export const REPO_ONLY_RULES = new Map([
  [
    "meaning colour in decoration",
    "scoped to Sable's own decorative components by path; an app's decoration has no fixed folder, so it is opt-in (`sable lint --decoration <glob>`)",
  ],
  [
    "aura or identity in meaning",
    "scoped to Sable's own components outside decoration by path; an app's meaning has no fixed folder",
  ],
  [
    "text under 14 px",
    "a ratchet over Sable's own kept 12s, counted in its repository; an app's kept 12 is its own call (AGENTS.md rule 19)",
  ],
  [
    "duplicate colour primitive",
    "checks Sable's generated palettes in src/globals.css; an app does not own them",
  ],
  [
    "duplicate size token",
    "checks the scales Sable declares in src/globals.css; an app reads them",
  ],
  [
    "literal colour in semantic layer",
    "checks Sable's semantic layer in src/globals.css; an app re-points tokens with var()",
  ],
  [
    "primitive missing from a palette",
    "checks that Sable's semantic tokens resolve in every palette Sable ships",
  ],
  [
    "off-grid size token",
    "checks the sizes Sable declares in src/globals.css; an app reads them",
  ],
]);

/** The rules `sable lint` applies to an app's code. */
export const CONSUMER_RULES = RULES.filter((rule) => !REPO_ONLY_RULES.has(rule.name));

function isCommentLine(line) {
  const text = line.trim();
  return text.startsWith("//") || text.startsWith("/*") || text.startsWith("*");
}

/**
 * Lint one file's text with `rules` (every repo rule by default). `path`
 * scopes the rules that apply to some files only. Returns findings as
 * { line, rule, match }.
 */
export function lintSource(source, path = "", rules = RULES) {
  const findings = [];
  const active = rules.filter((rule) => !rule.scope || rule.scope(path));
  source.split("\n").forEach((line, index) => {
    if (line.includes(ALLOW_MARKER) || isCommentLine(line)) return;
    for (const rule of active) {
      for (const hit of line.matchAll(rule.pattern)) {
        const match = hit[0];
        if (rule.allow?.(match, line, path)) continue;
        const replacement = rule.replace?.(match);
        findings.push({
          line: index + 1,
          rule: rule.name,
          match: replacement ? `${match} → ${replacement}` : match,
        });
      }
    }
  });
  return findings;
}

/** An import of the package (any entry, a stylesheet too) or of a registry copy. */
const SABLE_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](?:@sable\/ui(?:\/[^"']*)?|[^"']*\/components\/sable(?:\/[^"']*)?)["']/;

/** A Tailwind class list: in an app on Sable every utility resolves to its tokens. */
const CLASS_LIST = /\bclass(?:Name)?\s*[=:]/;

/**
 * Whether an app file styles what Sable paints. A stylesheet always does. A
 * script does when it imports Sable or writes a class list; one that does
 * neither (a canvas chart's drawing code, a data module, a hook) is left alone,
 * so its colours and sizes are not reported.
 */
export function touchesSable(source, path = "") {
  if (path.endsWith(".css")) return true;
  return SABLE_IMPORT.test(source) || CLASS_LIST.test(source);
}

/**
 * Lint one app file the way `sable lint` does: CONSUMER_RULES, only when the
 * file touches Sable (`all` checks it anyway), plus the decoration rule where
 * `decoration(path)` says so. Returns null for a skipped file.
 */
export function lintAppSource(source, path = "", { all = false, decoration } = {}) {
  if (!all && !touchesSable(source, path)) return null;
  const rules = decoration
    ? [...CONSUMER_RULES, decorationRule(decoration)]
    : CONSUMER_RULES;
  return lintSource(source, path, rules);
}
