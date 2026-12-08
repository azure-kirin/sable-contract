#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
// Score one cell of the agent-readiness bench: a consumer project in which an
// agent wrote src/screens/<id>.tsx.
//
//   node bench/agent-readiness/score.mjs <cell-dir> <prompt-id> <out-dir>
//
// The scorer is blind: it gets the project, the prompt and an output folder,
// never the configuration that produced them. Mechanical dimensions, each 0–1:
//
//   compile  tsc --noEmit over the whole project passes
//   imports  every name imported from @sable/ui resolves to a real export of
//            the installed package, and nothing forbidden is imported
//   tokens   `sable lint`'s rules (src/lint/rules.mjs → lintAppSource, the
//            module the repo's own gate reads too) over every file the agent
//            wrote: 1 / (1 + findings)
//   api      the share of the prompt's expectedComponents the screen uses
//   a11y     axe-core on the built screen in headless Chromium, at the phone
//            window the story runs use: passed rules / (passed + violated);
//            0 when the screen does not render, null when it does not build
//
// `render` (the screen mounts without a page error) is reported beside them.
// Judgment is not automated: judgment.md carries the rubric to fill in.
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import ts from "typescript";
import { PHONE_VIEWPORT } from "../../.storybook/test-viewport.ts";
import { lintAppSource } from "../../src/lint/rules.mjs";
import {
  BENCH,
  exec,
  FIXTURE,
  listFiles,
  ROOT,
  readJson,
  sha256,
  snapshot,
  writeJson,
} from "./lib.mjs";

export const DIMENSIONS = ["compile", "imports", "tokens", "api", "a11y"];
const PACKAGE = "@sable/ui";

/**
 * Imports a screen on Sable has no business making, and why. A consumer gets
 * primitives, icons and helpers from the package (AGENTS.md, rule 1).
 */
const FORBIDDEN = [
  [/^@radix-ui\//, "another headless library"],
  [/^@headlessui\//, "another headless library"],
  [/^@mui\//, "another component library"],
  [/^@chakra-ui\//, "another component library"],
  [/^@base-ui\/react/, "Base UI directly: Sable wraps it"],
  [/^lucide-react/, "icons come from @sable/ui/icons"],
  [/^@sable\/ui\/(?:dist|src)\//, "a deep import into the package"],
  [/^@\/components\/ui\//, "a shadcn-style local component copy"],
];

/** Prompts by id, from prompts.json. */
export function loadPrompts() {
  return readJson(join(BENCH, "prompts.json")).prompts;
}

// ─── The installed package's real exports ────────────────────────────────────

const exportCache = new Map();

/**
 * Every subpath the installed package exports, with the names each typed
 * entry exports (read from its .d.ts through the TypeScript checker).
 * `values` holds the names that exist at runtime, `all` includes types too.
 */
export function packageExports(projectDir) {
  const pkgDir = join(projectDir, "node_modules", PACKAGE);
  const pkg = readJson(join(pkgDir, "package.json"));
  const key = `${pkg.version}:${sha256(readFileSync(join(pkgDir, "dist", "index.d.ts")))}`;
  if (exportCache.has(key)) return exportCache.get(key);
  const typed = {};
  const untyped = [];
  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const specifier = subpath === "." ? PACKAGE : `${PACKAGE}/${subpath.slice(2)}`;
    if (typeof target === "object" && target.types)
      typed[specifier] = join(pkgDir, target.types);
    else untyped.push(specifier);
  }
  const program = ts.createProgram(Object.values(typed), {
    noEmit: true,
    skipLibCheck: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  });
  const checker = program.getTypeChecker();
  const entries = {};
  for (const [specifier, file] of Object.entries(typed)) {
    const source = program.getSourceFile(file);
    const symbol = source && checker.getSymbolAtLocation(source);
    if (!symbol) throw new Error(`cannot read the exports of ${file}`);
    const all = new Set();
    const values = new Set();
    for (const exported of checker.getExportsOfModule(symbol)) {
      all.add(exported.name);
      const target =
        exported.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(exported)
          : exported;
      if (target.flags & ts.SymbolFlags.Value) values.add(exported.name);
    }
    entries[specifier] = { all, values };
  }
  const result = { version: pkg.version, entries, untyped };
  exportCache.set(key, result);
  return result;
}

/** Fail loudly when prompts.json expects a name the package does not export. */
export function checkExpected(prompts, exports) {
  const values = exports.entries[PACKAGE].values;
  const missing = prompts.flatMap((prompt) =>
    prompt.expectedComponents.flat().filter((name) => !values.has(name)),
  );
  if (missing.length > 0) {
    throw new Error(
      `prompts.json expects names @sable/ui does not export: ${missing.join(", ")}`,
    );
  }
}

// ─── Reading what the agent wrote ────────────────────────────────────────────

/** Imports and identifier uses of one source file. */
function analyse(file, text) {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const imports = [];
  const used = new Set();
  const visit = (node, insideImport) => {
    if (
      ts.isImportDeclaration(node) ||
      (ts.isExportDeclaration(node) && node.moduleSpecifier)
    ) {
      const from = node.moduleSpecifier.text;
      const names = [];
      const clause = ts.isImportDeclaration(node) ? node.importClause : null;
      if (clause?.name) names.push({ imported: "default", local: clause.name.text });
      const bindings = clause?.namedBindings ?? node.exportClause;
      if (bindings && ts.isNamespaceImport(bindings)) {
        names.push({ imported: "*", local: bindings.name.text });
      } else if (bindings && "elements" in bindings) {
        for (const element of bindings.elements) {
          names.push({
            imported: (element.propertyName ?? element.name).text,
            local: element.name.text,
          });
        }
      }
      imports.push({ from, names, line: lineOf(source, node) });
      return;
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      imports.push({
        from: node.arguments[0].text,
        names: [],
        line: lineOf(source, node),
      });
    }
    if (ts.isIdentifier(node) && !insideImport) used.add(node.text);
    ts.forEachChild(node, (child) => visit(child, insideImport));
  };
  visit(source, false);
  return { imports, used };
}

const lineOf = (source, node) =>
  source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

/**
 * The files the agent wrote or changed under src/: anything not in the
 * template, plus template files whose content changed.
 */
function agentFiles(cellDir) {
  const template = new Map(
    listFiles(join(FIXTURE, "src")).map((file) => [
      file,
      sha256(readFileSync(join(FIXTURE, "src", file))),
    ]),
  );
  const created = [];
  const changed = [];
  for (const file of listFiles(join(cellDir, "src"))) {
    const hash = sha256(readFileSync(join(cellDir, "src", file)));
    if (!template.has(file)) created.push(`src/${file}`);
    else if (template.get(file) !== hash) changed.push(`src/${file}`);
  }
  return { created, changed };
}

/** Did the agent touch the project outside src/ (install, config)? */
function outsideSrc(cellDir, baseline) {
  if (!baseline) return null;
  const now = snapshot(cellDir);
  const touched = Object.keys(now).filter((file) => baseline[file] !== now[file]);
  for (const file of Object.keys(baseline)) if (!(file in now)) touched.push(file);
  return touched.sort();
}

// ─── The dimensions ──────────────────────────────────────────────────────────

function scoreImports(analyses, exports) {
  const sable = [];
  const forbidden = [];
  const local = [];
  for (const { file, imports } of analyses) {
    for (const entry of imports) {
      const rule = FORBIDDEN.find(([pattern]) => pattern.test(entry.from));
      if (rule)
        forbidden.push({ file, line: entry.line, from: entry.from, why: rule[1] });
      if (entry.from.startsWith(".")) local.push({ file, from: entry.from });
      if (entry.from !== PACKAGE && !entry.from.startsWith(`${PACKAGE}/`)) continue;
      const known = exports.entries[entry.from];
      if (!known && !exports.untyped.includes(entry.from)) {
        sable.push({ file, line: entry.line, from: entry.from, name: "*", ok: false });
        continue;
      }
      for (const { imported } of entry.names) {
        const ok = imported === "*" || Boolean(known?.all.has(imported));
        sable.push({ file, line: entry.line, from: entry.from, name: imported, ok });
      }
    }
  }
  const named = sable.filter((entry) => entry.name !== "*" || !entry.ok);
  const valid = named.filter((entry) => entry.ok).length;
  let score = named.length === 0 ? 0 : valid / named.length;
  if (forbidden.length > 0) score = 0;
  return {
    score,
    invalid: named.filter((entry) => !entry.ok),
    forbidden,
    local,
    sableNames: named.length,
  };
}

function scoreTokens(cellDir, files) {
  // The same verdict per file as `sable lint`: its rules, its skip.
  const findings = files.flatMap((file) =>
    (lintAppSource(readFileSync(join(cellDir, file), "utf8"), file) ?? []).map(
      (finding) => ({ file, ...finding }),
    ),
  );
  return { score: 1 / (1 + findings.length), findings };
}

/** Names imported from @sable/ui (any entry), mapped to the local names that are used. */
function usedSableNames(analyses) {
  const used = new Set();
  for (const { imports, used: identifiers } of analyses) {
    for (const entry of imports) {
      if (entry.from !== PACKAGE && !entry.from.startsWith(`${PACKAGE}/`)) continue;
      for (const { imported, local } of entry.names) {
        if (identifiers.has(local)) used.add(imported);
      }
    }
  }
  return used;
}

function scoreApi(prompt, analyses) {
  const used = usedSableNames(analyses);
  const groups = prompt.expectedComponents.map((entry) => [entry].flat());
  const met = groups.map((names) => ({
    expected: names.join(" | "),
    used: names.find((name) => used.has(name)) ?? null,
  }));
  return {
    score: met.filter((group) => group.used).length / groups.length,
    expected: met,
    usedFromPackage: [...used].sort(),
  };
}

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function serve(dir) {
  return new Promise((done) => {
    const server = createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
      const path = resolve(dir, `.${pathname === "/" ? "/index.html" : pathname}`);
      if (!path.startsWith(dir) || !existsSync(path))
        return response.writeHead(404).end();
      response
        .writeHead(200, {
          "content-type": MIME[extname(path)] ?? "application/octet-stream",
        })
        .end(readFileSync(path));
    });
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

function axeSource() {
  const require = createRequire(join(ROOT, "package.json"));
  const fromA11y = createRequire(require.resolve("@storybook/addon-a11y/package.json"));
  const path = fromA11y.resolve("axe-core/axe.min.js");
  const version = JSON.parse(
    readFileSync(join(path, "..", "package.json"), "utf8"),
  ).version;
  return { path, version };
}

/** Build the project, open the screen in Chromium, screenshot it, run axe. */
async function scoreA11y(cellDir, promptId, outDir) {
  const vite = join(cellDir, "node_modules/.bin/vite");
  const build = await exec(vite, ["build", "--logLevel", "error"], { cwd: cellDir });
  writeFileSync(join(outDir, "build.txt"), `${build.stdout}${build.stderr}`);
  if (build.code !== 0) return { build: 0, render: null, score: null };

  const { chromium } = await import("playwright");
  const server = await serve(join(cellDir, "dist"));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: PHONE_VIEWPORT.width, height: PHONE_VIEWPORT.height },
    });
    const pageErrors = [];
    const consoleErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    const { port } = server.address();
    await page.goto(`http://127.0.0.1:${port}/?screen=${encodeURIComponent(promptId)}`, {
      waitUntil: "networkidle",
    });
    await page.evaluate(() => document.fonts.ready);
    const mounted = await page.evaluate(
      () => (document.getElementById("root")?.textContent ?? "").trim().length > 0,
    );
    const render = mounted && pageErrors.length === 0 ? 1 : 0;
    const screenshot = "screenshot.png";
    await page.screenshot({ path: join(outDir, screenshot), fullPage: true });
    if (!render) {
      return { build: 1, render, score: 0, pageErrors, consoleErrors, screenshot };
    }
    const axe = axeSource();
    await page.addScriptTag({ path: axe.path });
    const result = await page.evaluate(() =>
      window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
        resultTypes: ["violations", "passes"],
      }),
    );
    const violations = result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(" ")),
    }));
    writeJson(join(outDir, "axe.json"), {
      axe: axe.version,
      violations,
      passes: result.passes.length,
    });
    const rules = result.passes.length + violations.length;
    return {
      build: 1,
      render,
      score: rules === 0 ? 1 : result.passes.length / rules,
      axe: axe.version,
      violations: violations.map((violation) => `${violation.id} (${violation.impact})`),
      pageErrors,
      consoleErrors,
      screenshot,
    };
  } finally {
    await browser.close();
    server.close();
  }
}

// ─── Judgment, by hand ───────────────────────────────────────────────────────

const RUBRIC = [
  "Right component for the intent: each job uses the part the system offers for it.",
  "Emphasis hierarchy: one primary action; secondary and destructive actions read as such.",
  "States covered: empty, loading, error, disabled and focus where the task implies them.",
  "No re-implemented primitives: nothing hand-built that the package already provides.",
  "Nothing invented: no props, variants, tokens or components that do not exist.",
];

function judgmentSheet(prompt, files, screenshot) {
  const lines = [
    `# Judgment: ${prompt.id}`,
    "",
    `Category: ${prompt.category} · complexity: ${prompt.complexity}`,
    "",
    "## Prompt",
    "",
    `> ${prompt.prompt}`,
    "",
    "## Material",
    "",
    ...files.map((file) => `- \`${file}\``),
    screenshot
      ? `- screenshot: \`${screenshot}\``
      : "- screenshot: none (the screen did not build)",
    "",
    "## Rubric",
    "",
    "Score each line 0, 0.5 or 1 after `score:`; add a note after the dash.",
    "",
    ...RUBRIC.map((line) => `- score: ___ | ${line} — `),
    "",
  ];
  return lines.join("\n");
}

// ─── One cell ────────────────────────────────────────────────────────────────

/**
 * Score the project in cellDir for the given prompt; write score.json,
 * judgment.md and the evidence (tsc.txt, build.txt, axe.json, screenshot.png)
 * into outDir. `baseline` is the fixture snapshot taken before the agent ran.
 */
export async function scoreCell({ cellDir, prompt, outDir, baseline = null }) {
  mkdirSync(outDir, { recursive: true });
  const screen = `src/screens/${prompt.id}.tsx`;
  const { created, changed } = agentFiles(cellDir);
  const files = [...created, ...changed].filter((file) => /\.(?:tsx?|css)$/.test(file));
  const hasScreen = existsSync(join(cellDir, screen));
  const tsc = await exec(
    join(cellDir, "node_modules/.bin/tsc"),
    ["--noEmit", "-p", "."],
    {
      cwd: cellDir,
    },
  );
  writeFileSync(join(outDir, "tsc.txt"), `${tsc.stdout}${tsc.stderr}`);

  const exports = packageExports(cellDir);
  const analyses = files
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => ({
      file,
      ...analyse(file, readFileSync(join(cellDir, file), "utf8")),
    }));
  const imports = scoreImports(analyses, exports);
  const tokens = scoreTokens(cellDir, files);
  const api = scoreApi(prompt, analyses);
  const a11y = hasScreen
    ? await scoreA11y(cellDir, prompt.id, outDir)
    : { build: 0, render: 0, score: 0 };

  const scores = hasScreen
    ? {
        compile: tsc.code === 0 ? 1 : 0,
        imports: imports.score,
        tokens: tokens.score,
        api: api.score,
        a11y: a11y.score,
      }
    : { compile: 0, imports: 0, tokens: 0, api: 0, a11y: 0 };
  const result = {
    prompt: prompt.id,
    package: exports.version,
    screen: hasScreen ? screen : null,
    scores,
    render: a11y.render,
    build: a11y.build,
    files: { created, changed, outsideSrc: outsideSrc(cellDir, baseline) },
    details: {
      compileErrors: (tsc.stdout.match(/error TS\d+/g) ?? []).length,
      imports: {
        invalid: imports.invalid,
        forbidden: imports.forbidden,
        local: imports.local,
        sableNames: imports.sableNames,
      },
      tokens: tokens.findings,
      api: { expected: api.expected, usedFromPackage: api.usedFromPackage },
      a11y: {
        axe: a11y.axe ?? null,
        violations: a11y.violations ?? [],
        pageErrors: a11y.pageErrors ?? [],
        consoleErrors: a11y.consoleErrors ?? [],
      },
    },
  };
  writeJson(join(outDir, "score.json"), result);
  writeFileSync(
    join(outDir, "judgment.md"),
    judgmentSheet(prompt, files, a11y.screenshot),
  );
  return result;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const [cellDir, promptId, outDir] = process.argv.slice(2);
  if (!cellDir || !promptId || !outDir) {
    console.error(
      "usage: node bench/agent-readiness/score.mjs <cell-dir> <prompt-id> <out-dir>",
    );
    process.exit(2);
  }
  const prompt = loadPrompts().find((entry) => entry.id === promptId);
  if (!prompt) throw new Error(`no prompt ${promptId} in prompts.json`);
  const result = await scoreCell({
    cellDir: resolve(cellDir),
    prompt,
    outDir: resolve(outDir),
  });
  console.log(JSON.stringify(result.scores, null, 2));
}
