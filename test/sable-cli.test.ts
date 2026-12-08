/**
 * `sable lint`, the token gate as the package ships it (bin/sable.mjs). Ported
 * from the private Sable repo's src/__tests__/sable-cli.test.ts. The
 * rules themselves have their fixtures in lint-rules.test.ts; this file holds
 * what the command adds: which rules reach app code, which files it reads,
 * its output and its exit codes. Each case spawns the real entry in a scratch
 * project, the way an app runs it from node_modules.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  CONSUMER_RULES,
  lintAppSource,
  REPO_ONLY_RULES,
  RULES,
  touchesSable,
} from "../src/lint/rules.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = join(ROOT, "bin", "sable.mjs");

const SABLE = `import { Card } from "@sable/ui";\n`;
/** Two findings: a raw rem width and a default Tailwind colour. */
const BAD = `${SABLE}export const A = () => <Card className="w-[12rem] bg-neutral-800" />;\n`;
const GOOD = `${SABLE}export const B = () => <Card className="w-48 bg-surface" />;\n`;
/** Drawing code with no Sable import and no class list: not Sable's surface. */
const CANVAS = `export function draw(ctx: CanvasRenderingContext2D) {\n  ctx.fillStyle = "#ff8800";\n}\n`;

let dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

function project(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "sable-lint-"));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function sable(cwd: string, ...args: string[]) {
  const run = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: "utf8" });
  return { code: run.status, out: run.stdout, err: run.stderr };
}

interface JsonResult {
  findings: { file: string; line: number; rule: string; match: string }[];
  skipped: string[];
  summary: {
    findings: number;
    checked: number;
    skipped: number;
    rules: Record<string, number>;
  };
}
const json = (cwd: string, ...args: string[]) => {
  const run = sable(cwd, "lint", "--json", ...args);
  return { code: run.code, result: JSON.parse(run.out) as JsonResult };
};
const files = (result: JsonResult) => [...new Set(result.findings.map((f) => f.file))];

describe("sable lint — the rules an app gets", () => {
  it("every repo rule either reaches app code or names why it stays in the repo", () => {
    for (const rule of RULES) {
      const consumer = CONSUMER_RULES.includes(rule);
      expect(consumer !== REPO_ONLY_RULES.has(rule.name), rule.name).toBe(true);
    }
    for (const [name, reason] of REPO_ONLY_RULES) {
      expect(reason.length, name).toBeGreaterThan(20);
    }
    expect(CONSUMER_RULES.map((rule) => rule.name)).toContain("primitive token");
    expect(CONSUMER_RULES.map((rule) => rule.name)).not.toContain(
      "meaning colour in decoration",
    );
  });

  it("holds an app to the spacing ladder and padding from 8, with no baseline", () => {
    const names = CONSUMER_RULES.map((rule) => rule.name);
    expect(names).toEqual(
      expect.arrayContaining(["off-ladder spacing", "padding under 8"]),
    );
    const rules = (line: string) =>
      (lintAppSource(`${SABLE}${line}\n`, "app/page.tsx") ?? []).map(
        (f) => `${f.rule}: ${f.match}`,
      );
    expect(rules(`<Card className="p-7 gap-x-14" />`)).toEqual([
      "off-ladder spacing: p-7",
      "off-ladder spacing: gap-x-14",
    ]);
    expect(rules(`<Card className="px-1 pt-(--space-1)" />`)).toEqual([
      "padding under 8: px-1",
      "padding under 8: pt-(--space-1)",
    ]);
    // The line markers are the exception path.
    expect(rules(`const PAD = "px-1"; // clearance: the badge's ring`)).toEqual([]);
    expect(
      rules(`<Card className="p-7" /> {/* token-lint: allow — a fixed frame */}`),
    ).toEqual([]);
    expect(rules(`<Card className="p-2 gap-1 px-6 gap-24" />`)).toEqual([]);
  });

  it("checks a script that imports Sable or writes classes, and every stylesheet", () => {
    expect(touchesSable(BAD, "a.tsx")).toBe(true);
    expect(
      touchesSable(`import { Button } from "@/components/sable/items/button";`),
    ).toBe(true);
    expect(touchesSable(`export const X = () => <div className="p-4" />;`)).toBe(true);
    expect(touchesSable(CANVAS, "chart.ts")).toBe(false);
    expect(touchesSable(".a { color: red; }", "a.css")).toBe(true);
    expect(lintAppSource(CANVAS, "chart.ts")).toBeNull();
    expect(lintAppSource(CANVAS, "chart.ts", { all: true })?.map((f) => f.rule)).toEqual([
      "hex colour",
    ]);
  });
});

describe("sable lint — the command", () => {
  it("reports file:line  rule  text and exits 1 on findings", () => {
    const cwd = project({ "src/bad.tsx": BAD, "src/good.tsx": GOOD });
    const { code, out } = sable(cwd, "lint");
    expect(code).toBe(1);
    expect(out).toContain("src/bad.tsx:2  raw rem/em length  12rem");
    expect(out).toContain("src/bad.tsx:2  default Tailwind colour  bg-neutral-800");
    expect(out).toContain("sable lint: 2 findings in 1 file (2 files checked).");
  });

  it("exits 0 when clean, and keeps the allow marker", () => {
    const allowed = `${SABLE}export const C = () => <Card className="w-[12rem]" />; // token-lint: allow — a fixed rail\n`;
    const cwd = project({ "src/good.tsx": GOOD, "src/allowed.tsx": allowed });
    const { code, out } = sable(cwd, "lint");
    expect(code).toBe(0);
    expect(out).toBe("sable lint: clean (2 files checked).\n");
  });

  it("prints JSON with --json", () => {
    const cwd = project({ "src/bad.tsx": BAD, "src/chart.ts": CANVAS });
    const { code, result } = json(cwd);
    expect(code).toBe(1);
    expect(result.findings[0]).toEqual({
      file: "src/bad.tsx",
      line: 2,
      rule: "raw rem/em length",
      match: "12rem",
    });
    expect(result.skipped).toEqual(["src/chart.ts"]);
    expect(result.summary).toEqual({
      findings: 2,
      checked: 1,
      skipped: 1,
      rules: { "raw rem/em length": 1, "default Tailwind colour": 1 },
    });
  });

  it("leaves out tests, stories, declarations, node_modules and dist; --all reads the rest", () => {
    const cwd = project({
      "src/a.test.tsx": BAD,
      "src/a.stories.tsx": BAD,
      "src/env.d.ts": `declare const x: "#fff";`,
      "src/node_modules/x/index.tsx": BAD,
      "src/dist/index.tsx": BAD,
      "src/chart.ts": CANVAS,
      "src/good.tsx": GOOD,
      "other/bad.tsx": BAD,
    });
    expect(json(cwd).result.summary).toMatchObject({
      findings: 0,
      checked: 1,
      skipped: 1,
    });
    const all = json(cwd, "--all");
    expect(files(all.result)).toEqual(["src/chart.ts"]);
  });

  it("takes paths, --include and --exclude", () => {
    const cwd = project({
      "src/bad.tsx": BAD,
      "src/legacy/old.tsx": BAD,
      "app/page.tsx": BAD,
      "app/page.module.css": ".a { padding: 13px; }",
    });
    expect(files(json(cwd).result)).toEqual(["src/bad.tsx", "src/legacy/old.tsx"]);
    expect(files(json(cwd, "--exclude", "src/legacy/**").result)).toEqual([
      "src/bad.tsx",
    ]);
    expect(files(json(cwd, "--exclude", "legacy").result)).toEqual(["src/bad.tsx"]);
    expect(files(json(cwd, "app").result)).toEqual([
      "app/page.module.css",
      "app/page.tsx",
    ]);
    expect(files(json(cwd, "app/page.tsx").result)).toEqual(["app/page.tsx"]);
    // --include replaces the default set and, with no paths, walks the whole project.
    expect(files(json(cwd, "--include", "**/*.css").result)).toEqual([
      "app/page.module.css",
    ]);
    expect(files(json(cwd, "--include", "app/*.{tsx,ts}").result)).toEqual([
      "app/page.tsx",
    ]);
  });

  it("opts a file into the decoration rule with --decoration", () => {
    const wash = `${SABLE}export const W = () => <div className="bg-primary" />;\n`;
    const cwd = project({ "src/hero/wash.tsx": wash });
    expect(json(cwd).result.findings).toEqual([]);
    expect(json(cwd, "--decoration", "src/hero/**").result.findings).toEqual([
      {
        file: "src/hero/wash.tsx",
        line: 2,
        rule: "meaning colour in decoration",
        match: "bg-primary",
      },
    ]);
  });

  it("exits 2 on a usage error", () => {
    const cwd = project({ "app/page.tsx": GOOD });
    const missing = sable(cwd, "lint");
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("no such file or folder: src");
    expect(sable(cwd, "lint", "--nope").code).toBe(2);
    expect(sable(cwd, "format").code).toBe(2);
    const help = sable(cwd, "lint", "--help");
    expect(help.code).toBe(0);
    expect(help.out).toContain("Left to the Sable repo: meaning colour in decoration");
    expect(help.out).toContain("off-ladder spacing, padding under 8");
    expect(help.out).toContain('"clearance: <what it clears>"');
  });

  it("ships as a bin: the entry and its shebang", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.bin).toEqual({ sable: "./bin/sable.mjs" });
    expect(readFileSync(BIN, "utf8").startsWith("#!/usr/bin/env node\n")).toBe(true);
  });
});

// Not ported: the worked example in example/ (a card with raw values, its token twin).
describe("sable lint — the example", () => {
  it("prints example/expected-output.txt and exits 1", () => {
    const run = sable(ROOT, "lint", "example");
    expect(run.code).toBe(1);
    expect(run.err).toBe("");
    expect(run.out).toBe(readFileSync(join(ROOT, "example", "expected-output.txt"), "utf8"));
  });
});
