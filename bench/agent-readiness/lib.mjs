// Shared helpers for the agent-readiness bench: paths, the repo's own
// versions, process spawning, and the consumer fixture every cell copies.
//
// The fixture is built once per run: `pnpm build` and `pnpm pack` in the repo,
// then the template in fixture/ is copied to a temp dir, given the repo's own
// dependency versions and the packed tarball, installed with npm, and checked
// (type-check and build with no screen). Each cell copies that base.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

export const BENCH = import.meta.dirname;
export const ROOT = resolve(BENCH, "../..");
export const FIXTURE = join(BENCH, "fixture");
export const WORK = join(BENCH, ".work");
export const RESULTS = join(BENCH, "results");

export const repoPackage = () =>
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

/** A dependency's version range as the repo declares it — never a number of our own. */
export function repoVersion(name) {
  const pkg = repoPackage();
  const range =
    pkg.devDependencies?.[name] ??
    pkg.dependencies?.[name] ??
    pkg.peerDependencies?.[name];
  if (!range) throw new Error(`the repo's package.json does not declare ${name}`);
  return range;
}

export const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
export const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};
export const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/**
 * Run a command; resolve with its exit code, output and duration. Never
 * rejects on a non-zero exit — the caller decides what a failure means.
 * stdin is closed, so a tool that wants to ask something fails instead of hanging.
 */
export function exec(cmd, args, { cwd, env = {}, timeoutMs = 0, echo = false } = {}) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(cmd, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (echo) process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
      if (echo) process.stderr.write(chunk);
    });
    let timedOut = false;
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill("SIGTERM");
          }, timeoutMs)
        : null;
    child.on("error", (error) => {
      if (timer) clearTimeout(timer);
      done({ code: -1, stdout, stderr: `${stderr}${error.message}`, ms: 0, timedOut });
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      done({ code: code ?? -1, stdout, stderr, ms: Date.now() - started, timedOut });
    });
  });
}

/** Like exec, but throws with the command's output when it fails. */
export async function mustExec(cmd, args, options) {
  const result = await exec(cmd, args, options);
  if (result.code !== 0) {
    throw new Error(
      `${cmd} ${args.join(" ")} exited with ${result.code}\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result;
}

/** Every file under dir, as paths relative to it; node_modules and dist skipped. */
export function listFiles(dir, skip = ["node_modules", "dist"]) {
  const walk = (current) =>
    readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
      if (skip.includes(entry.name)) return [];
      const path = join(current, entry.name);
      return entry.isDirectory() ? walk(path) : [relative(dir, path)];
    });
  return walk(dir).sort();
}

/** The project files outside src/ that a cell compares before and after the agent. */
const OUTSIDE_SRC = ["node_modules", "dist", "src"];

/** path → sha256 of every project file outside src/ (package.json, lockfile, config). */
export function snapshot(dir) {
  return Object.fromEntries(
    listFiles(dir, OUTSIDE_SRC).map((file) => [
      file,
      sha256(readFileSync(join(dir, file))),
    ]),
  );
}

/** Copy-on-write where the file system can (APFS, btrfs); a plain copy elsewhere. */
export function copyTree(from, to) {
  cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
  });
}

/**
 * The fixture's package.json with the repo's own versions filled in. The
 * template holds no version numbers; the repo is the one place they live.
 */
function fixturePackage(tarballName) {
  const pkg = readJson(join(FIXTURE, "package.json"));
  pkg.dependencies = {
    "@base-ui/react": repoVersion("@base-ui/react"),
    "@sable/ui": `file:vendor/${tarballName}`,
    react: repoVersion("react"),
    "react-dom": repoVersion("react-dom"),
  };
  pkg.devDependencies = {
    // @tailwindcss/vite ships in lockstep with tailwindcss.
    "@tailwindcss/vite": repoVersion("tailwindcss"),
    "@types/react": repoVersion("@types/react"),
    "@types/react-dom": repoVersion("@types/react-dom"),
    "@vitejs/plugin-react": repoVersion("@vitejs/plugin-react"),
    tailwindcss: repoVersion("tailwindcss"),
    typescript: repoVersion("typescript"),
    vite: repoVersion("vite"),
  };
  return pkg;
}

/** `pnpm build` (unless skipped) and `pnpm pack` in the repo; returns the tarball path. */
export async function packRepo({ build = true, log = console.log } = {}) {
  if (build) {
    log("building @sable/ui (pnpm build)…");
    await mustExec("pnpm", ["build"], { cwd: ROOT });
  } else if (!existsSync(join(ROOT, "dist", "index.js"))) {
    throw new Error("--no-build needs an existing dist/: run pnpm build first");
  }
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  log("packing @sable/ui (pnpm pack)…");
  await mustExec("pnpm", ["pack", "--pack-destination", WORK], { cwd: ROOT });
  const tarball = readdirSync(WORK).find((file) => file.endsWith(".tgz"));
  if (!tarball) throw new Error(`pnpm pack wrote no .tgz into ${WORK}`);
  return join(WORK, tarball);
}

/**
 * Build the base consumer project in `dir`: template, versions, tarball
 * (copied in, so nothing in the project points back at the repo), npm install,
 * then the empty project must type-check and build.
 */
export async function prepareBase(dir, tarball, { log = console.log } = {}) {
  rmSync(dir, { recursive: true, force: true });
  copyTree(FIXTURE, dir);
  rmSync(join(dir, "node_modules"), { recursive: true, force: true });
  rmSync(join(dir, "dist"), { recursive: true, force: true });
  const name = tarball.split("/").pop();
  mkdirSync(join(dir, "vendor"), { recursive: true });
  copyFileSync(tarball, join(dir, "vendor", name));
  writeJson(join(dir, "package.json"), fixturePackage(name));
  log(`installing the consumer fixture in ${dir} (npm install)…`);
  await mustExec("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], {
    cwd: dir,
  });
  await mustExec(join(dir, "node_modules/.bin/tsc"), ["--noEmit", "-p", "."], {
    cwd: dir,
  });
  await mustExec(join(dir, "node_modules/.bin/vite"), ["build", "--logLevel", "error"], {
    cwd: dir,
  });
  rmSync(join(dir, "dist"), { recursive: true, force: true });
  log("fixture ok: the empty project type-checks and builds.");
}

/**
 * A cell must not inherit instructions from a parent folder: Claude Code reads
 * CLAUDE.md / AGENTS.md upward from the working directory.
 */
export function assertNoInheritedInstructions(dir) {
  let current = dirname(resolve(dir));
  while (true) {
    for (const name of ["CLAUDE.md", "AGENTS.md", ".claude", ".git"]) {
      if (existsSync(join(current, name))) {
        throw new Error(
          `${join(current, name)} sits above the cell ${dir}; move the work dir (SABLE_BENCH_TMP)`,
        );
      }
    }
    const parent = dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

// ─── Parallel cells ──────────────────────────────────────────────────────────

/**
 * The most cells `--parallel` runs at once. Each cell is a full `claude -p`
 * session; more than four side by side runs into the account's API rate
 * limits, and a throttled agent's turns stretch or fail.
 */
export const MAX_PARALLEL = 4;

/** `--parallel <n>` as a number: a whole number from 1 to MAX_PARALLEL, or it throws. */
export function parseParallel(value) {
  const text = String(value).trim();
  const n = Number(text);
  if (!/^\d+$/.test(text) || n < 1) {
    throw new Error(
      `--parallel takes a whole number from 1 to ${MAX_PARALLEL}, not "${value}"`,
    );
  }
  if (n > MAX_PARALLEL) {
    throw new Error(
      `--parallel ${n} is refused: at most ${MAX_PARALLEL} cells run at once. Each cell is a full claude -p session on the account that is logged in, and more side by side hit the API rate limits (throttled turns, failed cells).`,
    );
  }
  return n;
}

/**
 * Run `task(item, index)` over `items` with at most `size` in flight. Resolves,
 * in the order of `items` whatever order they finish in, with one settled
 * result per item — `{ status: "fulfilled", value }` or `{ status: "rejected",
 * reason }` — so a task that throws never stops the others.
 */
export async function pool(items, size, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await task(items[index], index) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  };
  const workers = Math.max(1, Math.min(size, items.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}
