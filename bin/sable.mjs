#!/usr/bin/env node
// `sable` — the command-line tool that ships in @sable/ui.
//
//   sable lint [paths…]   check an app's code against Sable's token rules
//
// Runs from node_modules as it is: plain ESM, Node only, no build step. The
// rules are the ones the Sable repo enforces on itself (src/lint/rules.mjs),
// less the few that only make sense inside the repo (REPO_ONLY_RULES).

import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  ALLOW_MARKER,
  CONSUMER_RULES,
  GRID_2PX_MARKER,
  lintAppSource,
  PADDING_4_MARKER,
  REPO_ONLY_RULES,
} from "../src/lint/rules.mjs";

const DEFAULT_ROOT = "src";
const DEFAULT_INCLUDE = ["**/*.{ts,tsx,css}"];
const DEFAULT_EXCLUDE = [
  "**/node_modules/**",
  "**/dist/**",
  "**/*.test.*",
  "**/*.stories.*",
  "**/*.d.ts",
];
/** Folders never walked into, whatever the globs say. */
const SKIP_DIRS = new Set(["node_modules", ".git"]);

const HELP = `Usage: sable <command>

Commands:
  lint [paths…]   Check app code against Sable's token rules.

sable lint [paths…] [options]

  Checks .ts, .tsx and .css files under src/ (or the paths given) for raw
  colours, lengths, layers, motion and other values that belong in Sable's
  tokens. Test files, stories, declaration files, node_modules and dist are
  left out. A script is checked only when it touches Sable: it imports
  @sable/ui (or a registry copy under components/sable/) or writes a class
  list; stylesheets are always checked.

  Options:
    --include <glob>      Check only files matching the glob (repeatable);
                          replaces the default **/*.{ts,tsx,css}. Without
                          paths, the walk starts at the current folder.
    --exclude <glob>      Also leave out files matching the glob (repeatable).
    --all                 Check every file, not only those that touch Sable.
    --decoration <glob>   Treat matching files as decoration: no meaning colour
                          (primary, accent or a status) in them (repeatable).
    --json                Print the result as JSON.
    -h, --help            Show this help.

  Globs are relative to the current folder; one without a "/" matches at any
  depth. A line carrying "${ALLOW_MARKER} — <reason>" in a comment is
  skipped; "${GRID_2PX_MARKER} — <reason>" keeps a 2 px value and
  "${PADDING_4_MARKER.replace(/^\/\/ /, "").trim()} <what it clears>" a padding of 4 on its line.
  Exit code: 0 when clean, 1 on findings, 2 on a usage error.

  Rules: ${CONSUMER_RULES.map((rule) => rule.name).join(", ")}.
  Left to the Sable repo: ${[...REPO_ONLY_RULES.keys()].join(", ")}.
`;

/** One glob as a regular-expression source: `**`, `*`, `?` and `{a,b}`. */
function globSource(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        out += "(?:.*/)?";
      } else {
        out += ".*";
      }
    } else if (char === "*") {
      out += "[^/]*";
    } else if (char === "?") {
      out += "[^/]";
    } else if (char === "{") {
      let depth = 1;
      let end = i + 1;
      for (; end < glob.length && depth > 0; end++) {
        if (glob[end] === "{") depth++;
        if (glob[end] === "}") depth--;
      }
      const body = glob.slice(i + 1, end - 1);
      const parts = [];
      let start = 0;
      let level = 0;
      for (let j = 0; j < body.length; j++) {
        if (body[j] === "{") level++;
        if (body[j] === "}") level--;
        if (body[j] === "," && level === 0) {
          parts.push(body.slice(start, j));
          start = j + 1;
        }
      }
      parts.push(body.slice(start));
      out += `(?:${parts.map(globSource).join("|")})`;
      i = end - 1;
    } else {
      out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return out;
}

/** A matcher for a list of globs; a glob without "/" matches at any depth. */
export function globMatcher(globs) {
  const patterns = globs.map((glob) => {
    const clean = glob.replace(/^\.\//, "");
    const anchored = clean.includes("/") ? clean : `**/${clean}`;
    return new RegExp(`^${globSource(anchored)}$`);
  });
  return (path) => patterns.some((pattern) => pattern.test(path));
}

const posix = (path) => path.split(sep).join("/");

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : walk(path);
    return entry.isFile() ? [path] : [];
  });
}

/** The files to check, as paths relative to `cwd`; `missing` lists paths that do not exist. */
function collect({ cwd, paths, include, exclude }) {
  const included = globMatcher(include);
  const excluded = globMatcher(exclude);
  // A glob that names a folder leaves out everything inside it.
  const excludedWithin = (path) =>
    path.split("/").some((_, i, parts) => excluded(parts.slice(0, i + 1).join("/")));
  const files = new Set();
  const missing = [];
  for (const path of paths) {
    const absolute = resolve(cwd, path);
    let stat;
    try {
      stat = statSync(absolute);
    } catch {
      missing.push(path);
      continue;
    }
    if (stat.isFile()) {
      // A file named on the command line is checked as asked.
      files.add(posix(relative(cwd, absolute)));
      continue;
    }
    for (const file of walk(absolute)) {
      const rel = posix(relative(cwd, file));
      if (included(rel) && !excludedWithin(rel)) files.add(rel);
    }
  }
  return { files: [...files].sort(), missing };
}

function lint(argv, { cwd, out, err }) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        include: { type: "string", multiple: true },
        exclude: { type: "string", multiple: true },
        decoration: { type: "string", multiple: true },
        all: { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    err(`sable lint: ${error.message}\nRun "sable lint --help" for the options.`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    out(HELP);
    return 0;
  }
  const include = values.include ?? DEFAULT_INCLUDE;
  const paths =
    positionals.length > 0 ? positionals : values.include ? ["."] : [DEFAULT_ROOT];
  const exclude = [...DEFAULT_EXCLUDE, ...(values.exclude ?? [])];
  const { files, missing } = collect({ cwd, paths, include, exclude });
  if (missing.length > 0) {
    const hint =
      positionals.length === 0
        ? ` Name the folders to check, e.g. "sable lint app components".`
        : "";
    err(`sable lint: no such file or folder: ${missing.join(", ")}.${hint}`);
    return 2;
  }

  const decoration = values.decoration ? globMatcher(values.decoration) : undefined;
  const findings = [];
  const skipped = [];
  for (const file of files) {
    const source = readFileSync(resolve(cwd, file), "utf8");
    const result = lintAppSource(source, file, { all: values.all, decoration });
    if (result === null) skipped.push(file);
    else for (const finding of result) findings.push({ file, ...finding });
  }
  const counts = {};
  for (const { rule } of findings) counts[rule] = (counts[rule] ?? 0) + 1;
  const checked = files.length - skipped.length;

  if (values.json) {
    out(
      JSON.stringify(
        {
          findings,
          skipped,
          summary: {
            findings: findings.length,
            checked,
            skipped: skipped.length,
            rules: counts,
          },
        },
        null,
        2,
      ),
    );
    return findings.length > 0 ? 1 : 0;
  }
  for (const { file, line, rule, match } of findings)
    out(`${file}:${line}  ${rule}  ${match}`);
  const scope = `${checked} file${checked === 1 ? "" : "s"} checked${
    skipped.length > 0 ? `, ${skipped.length} without Sable styling skipped` : ""
  }`;
  if (findings.length === 0) {
    out(`sable lint: clean (${scope}).`);
    return 0;
  }
  const inFiles = new Set(findings.map(({ file }) => file)).size;
  const byRule = Object.entries(counts)
    .map(([rule, count]) => `  ${count}  ${rule}`)
    .join("\n");
  out(
    `\nsable lint: ${findings.length} finding${findings.length === 1 ? "" : "s"} in ${inFiles} file${inFiles === 1 ? "" : "s"} (${scope}).\n${byRule}\nUse a Sable token (a utility such as p-4 or bg-surface, or var(--space-4)), or mark a deliberate exception with \`// ${ALLOW_MARKER} — <reason>\`.`,
  );
  return 1;
}

/** Run the CLI with `argv` (no node, no script); returns the exit code. */
export function main(
  argv,
  { cwd = process.cwd(), out = console.log, err = console.error } = {},
) {
  const [command, ...rest] = argv;
  if (command === "lint") return lint(rest, { cwd, out, err });
  if (
    command === undefined ||
    command === "help" ||
    command === "--help" ||
    command === "-h"
  ) {
    out(HELP);
    return command === undefined ? 2 : 0;
  }
  err(`sable: unknown command "${command}". Run "sable --help".`);
  return 2;
}

// Run when executed (through node_modules/.bin's link too), not when imported.
const invoked = process.argv[1] ? realpathSync(resolve(process.argv[1])) : "";
if (invoked === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
