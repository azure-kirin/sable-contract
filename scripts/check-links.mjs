#!/usr/bin/env node
// Checks the links of every Markdown file in the repo (tracked, or new and not
// ignored): a relative link names a file that exists, and a #anchor into a .md
// names a heading in it; no .md mentions localhost or 127.0.0.1; every external
// http(s) link answers 2xx or 3xx. `--offline` skips the external part.
// Exit 1 on any failure, each printed as file:line.
//
// Plain Node 22, no dependencies.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OFFLINE = process.argv.includes("--offline");
const TIMEOUT_MS = 15_000;
const RETRIES = 2;
const CONCURRENCY = 6;
/** A browser-like User-Agent that names no person and no machine. */
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 link-check";

/**
 * External links that are reported as "not checked" instead of fetched, each
 * with its reason. A host lands here only when it refuses automated clients
 * (403, 429 or 999) or cannot exist yet; it is never passed silently.
 */
const NOT_CHECKED = [
  {
    prefix: "https://github.com/azure-kirin/sable-contract/",
    reason: "this repository itself: its pages and CI badge answer once it is published",
  },
];

const notChecked = (url) => NOT_CHECKED.find(({ prefix }) => url.startsWith(prefix));

function markdownFiles() {
  const out = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "*.md"],
    { cwd: ROOT, encoding: "utf8" },
  );
  return out
    .split("\0")
    .filter(Boolean)
    .filter((file) => existsSync(join(ROOT, file)))
    .sort();
}

/** The text with fenced code blocks blanked out, line breaks kept. */
function withoutFences(text) {
  let fence = null;
  return text
    .split("\n")
    .map((line) => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/);
      if (fence) {
        if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length)
          fence = null;
        return "";
      }
      if (marker) {
        fence = marker[1];
        return "";
      }
      return line;
    })
    .join("\n");
}

/** The text with fenced blocks and inline code blanked out, columns kept. */
const withoutCode = (text) =>
  withoutFences(text).replace(/(`+)[^`\n]*?\1/g, (code) => " ".repeat(code.length));

/** GitHub's heading anchors for one file, duplicates numbered. */
function anchors(text) {
  const seen = new Map();
  const out = new Set();
  for (const line of withoutFences(text).split("\n")) {
    const heading = line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!heading) continue;
    const plain = heading[1]
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/[`*_~]/g, "");
    const slug = plain
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replace(/\s/g, "-");
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    out.add(count === 0 ? slug : `${slug}-${count}`);
  }
  return out;
}

/** Every link target in a file with its line: inline, reference definitions and bare URLs. */
function links(text) {
  const found = [];
  withoutCode(text)
    .split("\n")
    .forEach((line, index) => {
      const lineNo = index + 1;
      const taken = [];
      for (const match of line.matchAll(/!?\[(?:[^\]]|\][^(])*?\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
        found.push({ line: lineNo, target: match[1] });
        taken.push([match.index, match.index + match[0].length]);
      }
      const definition = line.match(/^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+.*)?$/);
      if (definition) {
        found.push({ line: lineNo, target: definition[1] });
        taken.push([0, line.length]);
      }
      for (const match of line.matchAll(/https?:\/\/[^\s<>()"'`\]]+/g)) {
        const inside = taken.some(([from, to]) => match.index >= from && match.index < to);
        if (inside) continue;
        found.push({ line: lineNo, target: match[0].replace(/[.,;:!?*_]+$/, "") });
      }
    });
  return found;
}

async function fetchStatus(url) {
  let last = "";
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,*/*" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.status < 400) return { ok: true, status: response.status };
      last = `HTTP ${response.status}`;
      if ([403, 429, 999].includes(response.status))
        return { ok: false, status: response.status, refused: true, detail: last };
      if (response.status < 500) return { ok: false, status: response.status, detail: last };
    } catch (error) {
      last = error.cause?.code ?? error.name ?? String(error);
    }
    if (attempt < RETRIES) await new Promise((done) => setTimeout(done, 1000 * (attempt + 1)));
  }
  return { ok: false, detail: last };
}

async function pool(items, size, work) {
  const results = new Map();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        results.set(item, await work(item));
      }
    }),
  );
  return results;
}

async function main() {
  const failures = [];
  const skipped = [];
  const external = new Map();
  const files = markdownFiles();
  const anchorCache = new Map();
  const anchorsOf = (path) => {
    if (!anchorCache.has(path)) anchorCache.set(path, anchors(readFileSync(path, "utf8")));
    return anchorCache.get(path);
  };

  for (const file of files) {
    const path = join(ROOT, file);
    const text = readFileSync(path, "utf8");
    text.split("\n").forEach((line, index) => {
      const local = line.match(/localhost|127\.0\.0\.1/i);
      if (local) failures.push(`${file}:${index + 1}  local address  ${local[0]}`);
    });
    for (const { line, target } of links(text)) {
      if (/^https?:\/\//i.test(target)) {
        if (!external.has(target)) external.set(target, []);
        external.get(target).push(`${file}:${line}`);
        continue;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // mailto:, data: and the like
      const [rawPath, anchor] = target.split("#");
      const targetPath = rawPath
        ? resolve(dirname(path), decodeURIComponent(rawPath))
        : path;
      if (!targetPath.startsWith(ROOT) || !existsSync(targetPath)) {
        failures.push(`${file}:${line}  missing file  ${target}`);
        continue;
      }
      if (anchor && targetPath.endsWith(".md") && statSync(targetPath).isFile()) {
        if (!anchorsOf(targetPath).has(decodeURIComponent(anchor).toLowerCase()))
          failures.push(
            `${file}:${line}  missing heading  ${target} (in ${relative(ROOT, targetPath)})`,
          );
      }
    }
  }

  let checked = 0;
  if (!OFFLINE) {
    const urls = [...external.keys()].filter((url) => {
      const entry = notChecked(url);
      if (entry) skipped.push({ url, reason: entry.reason, where: external.get(url) });
      return !entry;
    });
    const results = await pool(urls, CONCURRENCY, fetchStatus);
    for (const [url, result] of results) {
      checked++;
      if (result.ok) continue;
      const hint = result.refused
        ? " (refuses automated clients? name it in NOT_CHECKED with a reason)"
        : "";
      for (const where of external.get(url))
        failures.push(`${where}  broken link  ${url}  ${result.detail}${hint}`);
    }
  }

  console.log(
    `check-links: ${files.length} Markdown files, ${external.size} external links${
      OFFLINE ? " (offline: not fetched)" : `, ${checked} fetched`
    }.`,
  );
  for (const { url, reason, where } of skipped)
    console.log(`  not checked  ${url}\n    ${reason} (${where.join(", ")})`);
  if (failures.length > 0) {
    console.error(`\n${failures.length} failure${failures.length === 1 ? "" : "s"}:`);
    for (const failure of failures) console.error(`  ${failure}`);
    process.exitCode = 1;
    return;
  }
  console.log("check-links: all links resolve.");
}

await main();
