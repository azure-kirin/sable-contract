/**
 * The token rules of src/lint/rules.mjs, ported from the private Sable repo's
 * src/__tests__/lint-tokens.test.ts. Kept: every case that needs only the rule
 * module. Left out: the cases for scripts/lint-tokens.mjs (the globals.css half,
 * the ratchets and their baselines) and those that read component files, none
 * of which are published here. Paths given to a rule (items/…, patterns/…) are
 * component paths of that repo; a rule's scope reads them as strings only.
 */
import { describe, expect, it } from "vitest";
import { lintSource, RULES, TEXT_12_SM_EXCEPTIONS } from "../src/lint/rules.mjs";

const rules = (source: string, path?: string) =>
  lintSource(source, path).map((f) => `${f.rule}: ${f.match}`);

/**
 * One fixture per component rule: every `bad` line is flagged by that rule
 * (a raw px length may also trip `raw px length`), and `good` — the token
 * way to say the same — is clean.
 * `path` scopes a rule that applies to some files only.
 */
const FIXTURES: Record<string, { bad: string; good: string; path?: string }> = {
  "off-grid length": {
    bad: `<div className="p-1.5 -my-0.75" />\n<div style={{ width: "calc(var(--space-1) * 2.5)" }} />\n<div className="h-[--spacing(5.5)] [margin:var(--space-0-5)]" />`,
    good: `<div className="p-2 w-1/2 size-9 -my-2" />\n<div className="py-0.5" /> {/* grid: 2px — the tile's inset on a 28 line */}`,
  },
  "hex colour": { bad: `const a = "#d0844c";`, good: `const a = "var(--primary)";` },
  "colour function": {
    bad: `<div style={{ color: "oklch(0.8 0.1 60)" }} />`,
    good: `<div style={{ color: "color-mix(in oklab, var(--primary) 20%, transparent)" }} />`,
  },
  "raw px length": {
    bad: `<div className="w-[37px]" />`,
    good: `<div className="w-9 border-[1px]" />`,
  },
  "raw rem/em length": {
    bad: `<div className="grid-cols-[repeat(3,6rem)]" style={{ width: "11rem" }} />`,
    good: `<div className="grid-cols-[repeat(3,--spacing(24))]" title="a max width of 40rem" />`,
  },
  "unitless px in inline style": {
    bad: `<div style={{ marginTop: 8 }} />`,
    good: `<div style={{ marginTop: "var(--space-2)", flex: 1 }} />`,
  },
  "z-index literal": {
    bad: `<div className="z-50 z-[999]" style={{ zIndex: 10 }} />`,
    good: `<div className="relative z-1 z-(--z-popover) z-[calc(var(--z-sticky)+1)]" />`,
  },
  "duration or easing literal": {
    bad: `<div className="duration-200 ease-[cubic-bezier(0,0,1,1)]" style={{ transition: "opacity 150ms" }} />`,
    good: `<div className="duration-fast ease-out data-scrolling:duration-0" />`,
  },
  "shadow literal": {
    bad: `<div className="shadow-[0_0_0_1px_var(--border)]" />`,
    good: `<div className="shadow-2 shadow-(--data-table-pin-edge) shadow-[var(--glass-shadow)]" />`,
  },
  "radius literal": {
    bad: `<div className="rounded-[6px]" style={{ borderRadius: "50%" }} />`,
    good: `<div className="rounded-md rounded-[inherit] rounded-t-[var(--radius-lg)]" />`,
  },
  "type size literal": {
    bad: `<p className="text-[13px] leading-[1.1]" style={{ fontSize: "13px" }} />`,
    good: `<p className="text-sm leading-none text-[var(--text-muted)]" />`,
  },
  "opacity literal": {
    bad: `<div className="opacity-[.35]" style={{ opacity: 0.4 }} />`,
    good: `<div className="opacity-0 data-open:opacity-100" />\nconst css = "--stage-image-opacity: 0.4";`,
  },
  "breakpoint literal": {
    bad: `<span className="@[22rem]/feed:not-sr-only max-[600px]:hidden" />\n@media (min-width: 40rem) {`,
    good: `<span className="@notification-feed-mark-all/feed:not-sr-only @max-lg/form:grid md:flex" />\n@media (prefers-reduced-motion: reduce) {`,
  },
  "primitive token": {
    bad: `<div className="bg-(--accent-400) text-[var(--ink-300)]" style={{ gap: "var(--unit)" }} />`,
    good: `<div className="bg-(--primary) text-text-secondary" style={{ gap: "var(--space-1)" }} />`,
  },
  "alpha fill at rest": {
    bad: `<div className="rounded-md bg-info/15" />\nconst ROW = "bg-surface/[0.7] p-2";`,
    good: `<div className="tint-info/15 hover:bg-text-primary/8 data-selected:bg-primary/10 bg-surface" />`,
  },
  "page colour as ink": {
    bad: `<span className="bg-danger text-background" />\n<a className="border-background/25 hover:bg-background/14" />`,
    good: `<span className="bg-danger text-on-fill border-on-fill/25 hover:bg-on-fill/14" />\n<div className="bg-background [--tint-base:var(--background)]" />`,
  },
  "default Tailwind colour": {
    bad: `<div className="bg-neutral-800 text-white" />\n<p className="hover:text-gray-400 border-black" />`,
    good: `<div className="bg-surface text-text-primary hover:text-text-secondary border-border" />`,
  },
  "important modifier": {
    bad: `<div className="overflow-hidden!" />\nconst css = "pointer-events: auto !important;";`,
    good: `if (!open && value !== "") return <div className="overflow-hidden" />;`,
  },
  "meaning colour in decoration": {
    path: "items/ambient-wash/ambient-wash.tsx",
    bad: `<span className="bg-primary text-danger" style={{ color: "var(--success)" }} />\n<span className="bg-primary-soft" />`,
    good: `<span className="bg-aura-1-deep text-on-fill" style={{ color: "var(--aura-2)" }} />`,
  },
  "aura or identity in meaning": {
    path: "items/callout/callout.tsx",
    bad: `<span className="bg-aura-2-deep text-hue-3" />\n<span style={{ color: "var(--identity-4)" }} />`,
    good: `<span className="tint-info/14 text-info" />`,
  },
  "text under 14 px": {
    bad: `<p className="text-xs" />\nconst DESCRIPTION = { sm: "text-xs", md: "text-sm" }; // text: 12px — not in a sm size`,
    good: `<p className="text-sm" />\n<kbd className="text-xs" /> // text: 12px — a keyboard hint\nconst read = "var(--text-xs)";`,
  },
  "off-ladder spacing": {
    bad: `<div className="p-7 gap-14" />\n<div className="px-(--space-14)" style={{ gap: "var(--space-20)" }} />`,
    good: `<div className="p-4 p-5 gap-x-6 py-12 pt-16 p-px p-0 top-7 w-14" />\n<div className="p-10 gap-10 py-24 pb-24" style={{ padding: "var(--space-10)", gap: "var(--space-5)" }} />`,
  },
  "padding under 8": {
    bad: `<div className="p-1" />\n<div className="px-1 gap-2" />\n<div className="pt-(--space-1)" />\n<div style={{ padding: "var(--space-1)" }} />`,
    good: `<div className="p-2 gap-1 px-12 py-12 mt-1" />\n<span className="px-1" /> // clearance: the pill's text from its edge\n<div style={{ padding: "calc(var(--space-1) * 6)" }} />`,
  },
  "deprecated token": {
    bad: `<span className="bg-accent text-on-status/80 depth-overlay" />\nconst css = "max-width: var(--layer-width-sm); color: var(--color-hue-text)";`,
    good: `<span className="bg-primary-soft text-on-fill/80 depth-top" />\nconst css = "max-width: var(--content-width-sm); color: var(--color-on-fill)";`,
  },
};

describe("token lint — component rules", () => {
  it("has a fixture for every rule", () => {
    expect(Object.keys(FIXTURES).sort()).toEqual(RULES.map((rule) => rule.name).sort());
  });

  for (const [rule, { bad, good, path }] of Object.entries(FIXTURES)) {
    it(`${rule}: flags the raw value, passes the token`, () => {
      const lines = bad.split("\n");
      for (const line of lines) {
        expect(lintSource(line, path).map((f) => f.rule)).toContain(rule);
      }
      expect(rules(good, path)).toEqual([]);
    });
  }

  it("scopes decoration to decorative components", () => {
    expect(rules(`<b className="text-danger" />`, "items/callout/callout.tsx")).toEqual(
      [],
    );
    expect(rules(`<b className="text-danger" />`, "items/avatars/avatars.tsx")).toEqual([
      "meaning colour in decoration: text-danger",
    ]);
  });

  it("holds Empty State's decoration to grey or aura, its danger mark the one meaning", () => {
    const path = "patterns/empty-state/empty-state.tsx";
    expect(rules(`<span className="tint-danger/14 text-danger" />`, path)).toEqual([]);
    expect(rules(`<span className="text-primary tint-info/14" />`, path)).toEqual([
      "meaning colour in decoration: text-primary",
      "meaning colour in decoration: tint-info",
    ]);
  });

  it("holds decoration's stories and other collections' story demos too", () => {
    for (const path of [
      "items/avatars/avatars.stories.tsx",
      "organisms/notification-feed/_demo.tsx",
    ])
      expect(rules(`<i className="bg-success" />`, path)).toEqual([
        "meaning colour in decoration: bg-success",
      ]);
    expect(
      rules(`<i className="bg-success" />`, "items/badge/badge.stories.tsx"),
    ).toEqual([]);
  });

  it("keeps aura out of meaning, but not out of stories or decoration", () => {
    const aura = `<i className="bg-aura-1" />`;
    expect(rules(aura, "items/button/button.tsx")).toEqual([
      "aura or identity in meaning: bg-aura-1",
    ]);
    expect(rules(aura, "items/button/button.stories.tsx")).toEqual([]);
    expect(rules(aura, "patterns/stage/stage.tsx")).toEqual([]);
    expect(rules(aura, "items/favicon/favicon.tsx")).toEqual([]);
  });

  it("never lets the 12 px marker excuse a sm size", () => {
    expect(rules(`  sm: "gap-1 text-xs", // text: 12px — a count`)).toEqual([
      "text under 14 px: text-xs",
    ]);
    expect(rules(`  md: "text-xs", // text: 12px — a count`)).toEqual([]);
  });

  it("lets only the named sm exceptions keep a marked 12", () => {
    const line = `  sm: "gap-1 text-xs", // text: 12px — a status beside a dot`;
    for (const path of TEXT_12_SM_EXCEPTIONS.keys()) {
      expect(rules(line, path)).toEqual([]);
    }
    expect(rules(line, "items/badge/badge.tsx")).toEqual(["text under 14 px: text-xs"]);
  });

  it("skips comments and lines with the allow marker", () => {
    expect(rules(`// a 12px gap used to live here`)).toEqual([]);
    expect(
      rules(`const brand = "#1877f2"; // token-lint: allow — a brand colour`),
    ).toEqual([]);
  });

  it("sanctions only a 2 px value with the grid marker, never 1 or 3", () => {
    expect(rules(`<i className="pt-0.5" /> // grid: 2px — a hairline's room`)).toEqual(
      [],
    );
    expect(
      rules(`<i className="pt-1.5" /> // grid: 2px — 6 lands on the half-grid`),
    ).toEqual([]);
    expect(rules(`<i className="pt-0.75" /> // grid: 2px — 3 is not`)).toEqual([
      "off-grid length: pt-0.75",
    ]);
    expect(rules(`<i className="pt-0.5" />`)).toEqual(["off-grid length: pt-0.5"]);
  });

  it("reads an id with a leading zero as an id, not a spacing step", () => {
    expect(rules(`const rows = [{ id: "p-001" }, { id: "gap-02" }];`)).toEqual([]);
    expect(rules(`<i className="p-14 gap-x-20 pb-96" />`)).toEqual([
      "off-ladder spacing: p-14",
      "off-ladder spacing: gap-x-20",
      "off-ladder spacing: pb-96",
    ]);
  });

  it("accepts a --space-* step only where the token exists", () => {
    expect(rules(`<i className="pt-(--space-10) pt-24" />`)).toEqual([]);
    expect(
      rules(`<i className="pt-(--space-24)" style={{ gap: "var(--space-24)" }} />`),
    ).toEqual([
      "off-ladder spacing: pt-(--space-24)",
      'off-ladder spacing: gap: "var(--space-24)',
    ]);
  });

  it("lets a story name its room for a layer, never a component", () => {
    const line = `  "p-4 pb-20", // room: the toolbar floating over the list's foot`;
    for (const path of [
      "organisms/capsule-toolbar/capsule-toolbar.stories.tsx",
      "items/table/_collection-docs.tsx",
      "organisms/notification-feed/_demo.tsx",
    ])
      expect(rules(line, path), path).toEqual([]);
    for (const path of [
      "organisms/capsule-toolbar/capsule-toolbar.tsx",
      "items/_shared/row.tsx",
    ])
      expect(rules(line, path), path).toEqual(["off-ladder spacing: pb-20"]);
    expect(
      rules(`  "pb-20", // the toolbar's room`, "items/tooltip/tooltip.stories.tsx"),
    ).toEqual(["off-ladder spacing: pb-20"]);
  });

  it("reports the line number", () => {
    expect(lintSource(`ok\nok\nconst c = "#fff";`)[0]?.line).toBe(3);
  });

  it("finds a length beside an arbitrary class's underscore or a minus sign", () => {
    expect(rules(`<div className="grid-cols-[80px_1fr]" />`)).toEqual([
      "raw px length: 80px",
    ]);
    expect(rules(`<div className="grid-cols-[1fr_80px]" />`)).toEqual([
      "raw px length: 80px",
    ]);
    expect(rules(`<div className="translate-y-[-4px] w-[calc(100%-12px)]" />`)).toEqual([
      "raw px length: 4px",
      "raw px length: 12px",
    ]);
    expect(rules(`<div className="grid-cols-[6rem_1fr] [margin:0_-2em]" />`)).toEqual([
      "raw rem/em length: 6rem",
      "raw rem/em length: -2em",
    ]);
    // A name that merely holds a length stays a name; 1px stays a hairline.
    expect(
      rules(`const gap12px = "gap-12px"; <i className="bg-size-[100%_1px]" />`),
    ).toEqual([]);
  });
});
