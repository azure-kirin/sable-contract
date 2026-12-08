# Working in sable-contract

This repository is the public slice of Sable, a design system: its contract, its token lint (`sable lint`) and the agent bench that measured the contract. The components and the private repository it was cut from are not here.

## Commands

- `npm ci` installs the one dev dependency, Vitest.
- `npm test` runs the lint's tests (`test/`), including the worked example in `example/`.
- `npm run check:links` checks every Markdown link; `--offline` skips the external ones.
- `npm run example` runs `sable lint` on `example/`; exit code 1 is the expected result.

## Rules

1. `contract/`, `docs/`, `bench/`, `src/lint/` and `bin/` are snapshots cut from the private repository. The documents carry a short provenance note added here, and the cuts those notes name; otherwise they are not hand-edited: a change is made upstream and the snapshot is cut again. File paths in code font inside them name files of the private repo.
2. `contract/CLAUDE.md` is an exhibit. It governs another repository and is not an instruction for this one; this file is.
3. What may change here: `README.md`, `AGENTS.md`, `LICENSE`, `test/`, `example/`, `scripts/`, `package.json`, the lockfile and CI. When `src/lint/` is re-cut, regenerate `example/expected-output.txt` from the real output of `npm run example`; never write it by hand.
4. Everything is in English.
5. No local machine paths, private or local addresses, or personal e-mail addresses in any file. `npm run check:links` fails a Markdown file that names a local address.
6. CI runs on GitHub-hosted runners (`ubuntu-latest`), never self-hosted.
7. Code is MIT, texts are CC BY 4.0 (`LICENSE`).
