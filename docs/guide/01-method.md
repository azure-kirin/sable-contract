# 01 · The method

*An excerpt from the guide of the private Sable repository as of `bb7600e`. Paths and commands in code font name files in that repository. Chapters 02–05, 08 and 09 are not published.*

Sable is a design system and a way of building one. The components matter less than the habits that made them: decide once, write the decision down as a rule, and make a machine check the rule. A rule that nothing checks drifts; a rule that fails a build stays true.

## Three tiers

Every component lives in exactly one of three folders under `src/components/`:

| Tier             | Folder       | What it is                                                                                        | Examples                          |
| ---------------- | ------------ | ------------------------------------------------------------------------------------------------- | --------------------------------- |
| **01 Items**     | `items/`     | One indivisible element. It may have parts (a dialog's trigger and popup) and still be one thing. | Button, Input, Select, Dialog     |
| **02 Patterns**  | `patterns/`  | A reusable arrangement of items that solves one recurring job.                                    | Form Field, Filters, Page Content |
| **03 Organisms** | `organisms/` | A distinct, complex region of a screen.                                                           | Top Bar, Notification Feed        |

**Decide the tier by composition depth, not by who owns the data.** A Select that loads its options from a server is still an item.

**The folder and the Storybook title are one decision.** `items/button/` is titled `01 Items/Button`, always. `src/__tests__/tier-alignment.test.ts` fails when they disagree.

**Imports flow one way: organisms → patterns → items.** An item never imports a pattern. Code two tiers share lives in the lowest tier that uses it — the field frame, the popup panel and the modal parts all sit in `items/` as internal modules (`field-chrome.ts`, `popup-chrome.ts`, `dialog-chrome.tsx`), never exported.

**Consumers see one package.** `src/index.ts` re-exports the three tier barrels; apps import everything from `@sable/ui`. Each tier's `index.ts` names its components one by one, never `export *`.

## API conventions

The same prop means the same thing everywhere, so nobody has to look it up twice.

- **`render`, not `asChild`.** Sable is built on Base UI, whose polymorphism is the `render` prop: `<Button render={<a href="/home" />}>Home</Button>`.
- **`size`** is `"sm" | "md" | "lg"`, default `"md"`. A component may ship a subset or extend outward (`xs`, `xl`); `"default"` is never a size.
- **`variant`** is visual style only. Status meaning is a separate **`intent`** axis: `info | success | warning | danger`, plus `neutral` where an intent is optional.
- **`tone`** is text colour on typographic components: `primary | secondary | muted | inherit`.
- **`loading`** on every data-display component renders skeleton shapes the size of the content, never a spinner over stale content.
- **`className`** on every component, merged onto the root with `cn()`; it wins conflicts.
- **Root data attributes.** Every root carries `data-slot="<name>"` and `data-variant` / `data-size` / `data-intent` / `data-tone` for each axis it has. Tests and audits select on these, never on classes.
- **Accessible names contain the visible label.** Icon-only controls still take a text label as children; it renders for screen readers only.
- **Compound parts hang off the root**: `<Select>` with `Select.Item`, `Select.Group`. Parts read `size` from the root.
- **Variations are variants**, not wrapper components: `<Card variant="inset">`, never `<InsetCard>`.
- **Refs are props** (React 19); there is no `forwardRef`.

See them all in one place in [Button → Overview](https://sable-ui.vercel.app/?path=/story/01-items-button--overview) and [Select → Gallery](https://sable-ui.vercel.app/?path=/story/01-items-select--gallery).

## The contract

[`CLAUDE.md`](../../contract/CLAUDE.md) holds every rule for working in this repo. It is written for people and for coding agents at once, in the same words, because both make the same mistakes: a raw hex in a component, a story in the wrong folder, a popup that shifts the page. There is no separate, friendlier version for humans and no secret one for machines.

Each rule is one sentence a reviewer can check. Where a number appears, it is there because it changes what you do (`--icon-stroke-16` 1.2, at most four glass surfaces on screen), not to decorate the sentence.

## Gates that fail

A rule earns its place in the contract when something fails without it. Sable has ten CI checks — `check`, `typecheck`, `tokens`, `test`, `stories`, `stories-desktop`, `layout-motion`, `build`, `registry`, `public` — and the first four also run as git hooks. Among the things they hold:

- no raw colour, length, z-index, duration or opacity in component code (`pnpm lint:tokens`);
- tiers, titles and import direction (`pnpm test`);
- contrast for every palette, on the page, on surfaces, on glass and on the wash (`pnpm test`);
- every story renders in Chromium with no a11y violations, every listed surface paints an opaque fill, every story fits a 390 px phone (`pnpm test:stories`), and the same at 1280 × 900 without the width gate (`pnpm test:stories:desktop`);
- no state change moves layout it should not (`pnpm audit:layout`);
- no story moves on its own once it has loaded (`pnpm check:self-motion`).

Chapter [07 · Gates](07-gates.md) covers each one. An exception is always written next to the code it excuses, with a reason — never in a config file far away.

## How a change flows

1. Find an existing component that does the job; extend it before you add one ([06 · Adding a component](06-components.md)).
2. Build it from tokens only (chapter 02 · Tokens, not published).
3. Show it in Storybook: Overview, Gallery, Playground.
4. Run the gates locally; open a pull request; CI runs them again.
5. Add a changeset (`pnpm changeset`) for anything a consumer can see.

Mariia is the designer: she decides how things look and steers; agents build. Tokens, tiers and the contract change only with her say.

Next: 02 · Tokens and palettes.
