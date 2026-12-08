# 06 · Adding a component

*An excerpt from the guide of the private Sable repository as of `bb7600e`. Paths and commands in code font name files in that repository. Chapters 02–05, 08 and 09 are not published.*

The flow is the same for an item, a pattern or an organism, and the same for a person or an agent. Agents run it through the `ship-component` skill; this chapter is the method without the tool.

## 1. Find a match first

Read the barrels (`src/components/*/index.ts`) and look for a component with the same name, purpose or shape. "A card with an image" is Card with `Card.Media`; "show a person" is Person Card. If something scores close, extend it — a new variant, a new part — instead of adding a sibling. A second component that does nearly the same job is the most expensive kind of debt a design system has.

## 2. Decide the tier, out loud

Say which tier and why, in one sentence from [01 · The method](01-method.md): one indivisible element is an item; a reusable arrangement of items is a pattern; a region of a screen is an organism. The folder and the Storybook title follow from that one decision.

## 3. Scaffold

In `src/components/<tier>/<name>/`, kebab-case, copying the shape of the nearest existing component:

| File                 | Holds                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `<name>.tsx`         | The component: CVA variants, semantic tokens only, `className` merged with `cn()`            |
| `<name>.stories.tsx` | `title: "<tier>/<Name>"`; Overview, Gallery, Playground                                      |
| `<name>.test.tsx`    | What it promises: variants render, interactions fire, slots fill, loading shows placeholders |
| `<name>.doc.ts`      | What it is for: summary, when to use it and what instead, do and don't, accessibility        |
| `index.ts`           | The component, its `*Props` types and its doc object                                         |

Then add it, by name and alphabetically, to the tier's `index.ts`.

The doc object is the one place that says what the component is for. Write it from what already exists — the props' JSDoc, the Overview's job table and rules, the test names (they are the states it owns) and the rules in `AGENTS.md` it restates (`rule: "4"`) — and never a preference the code does not keep. The Docs page renders it and the package ships it as `@sable/ui/docs` and `component-docs.json`, so a person in Storybook and an agent in an app read the same sentences. Leave `tokens` empty at first: `pnpm component-docs` prints the list the source reads, to paste, and then writes the JSON; `pnpm component-docs --check` (pre-push and the CI `tokens` check) fails when the committed `src/component-docs.json` is stale. A new Base UI entry point (`@base-ui/react/<part>`) also goes into `optimizeDeps.include` in `vitest.config.ts`, or the first story run stalls.

## 4. What every root carries

- `data-slot="<name>"`, plus `data-variant`, `data-size`, `data-intent`, `data-tone` for each axis it has. Parts carry `data-slot="<name>-<part>"`.
- `className`, merged onto the root.
- `size` from `sm | md | lg` (default `md`), `variant` for style, `intent` for meaning — never a `"default"` size.
- An accessible name that contains the visible label; icon-only controls take their label as children.
- `loading` if it displays data, rendering skeletons the size of the content.
- Icons from Lucide by their `*Icon` name, sized and stroked by `ICON[px]` (`icon-chrome.ts`: a size on the icon scale and that size's stroke, together); icon slots typed `IconComponent`.
- If it is a surface: an opaque fill, and its root in `OPAQUE_SURFACES` (chapter 04, not published); if it is a block on the page, the `content` role through `useSurface` (the panel backing, `nested` for what it becomes inside a block), held only while solid.
- If it floats: a material role through `Surface` or `useMaterial`, never a hand-made `backdrop-blur`.
- Anything that appears after first paint (a count, a clear button, a badge) gets a reserved slot that is there with or without content, so nothing moves when it fills.
- If it is built from other items (a pattern or an organism), it takes their sizes as they are: a control on the ladder (`sm` 36 · `md` 44 · `lg` 48, a `sm` text field 40, `xs` 32 in the densest rows), a panel's padding (24 / 32 — never stepped back down to save room), the corner of what it is — a panel 24 (a Card, a Data Table), a floating System Banner or Top Bar a panel 24, the Bottom Bar two capsules whose active tab's face is a lit lens (its main action floats above at the end, 16 inside the bar, 12 over it); an avatar takes an interface size (`xs` 32 … `xl` 56) in a row, bar or card and a large one (`2xl` 64 … `5xl` 120) for a profile or hero, always with the depth rim, and a Badge its one 24 size, and an icon on a bright fill takes the on-fill stroke through its parent (`DARK_INK`), never a hand-set `stroke-width`; it imports the `*Round` sibling where Lucide has one (`UserRoundIcon`, not `UserIcon` — `src/icons/round-icons.test.ts` fails the square one). In a table, leave `size` off what sits in a cell: the row's density sizes it (`compact` 48 · `default` 56 · `comfortable` 72). In a row of actions the main one leads and the one beside it is a filled `secondary`, never a ghost (a Dialog / Sheet footer and Empty State's slots set this for you; a Button's own `variant` wins); ghost is only for a standalone tertiary action. Its skeletons take the box and corner of what they stand in for. A list that runs to its frame ends with the inset it starts with, so its last row never touches the rounded edge. Check it in [Page Content → Gallery](https://sable-ui.vercel.app/?path=/story/02-patterns-page-content--gallery) and [Top Bar → Gallery](https://sable-ui.vercel.app/?path=/story/03-organisms-top-bar--gallery) beside the others.

### Markup: one box, one named element

A person pointing at a component in DevTools should land on a part with a name, a few levels from its root. So, when you write the JSX:

- **Name every box.** A `div` or `span` that draws or lays out a box carries `data-slot="<name>-<part>"`. Native tags that say what they are (`ul` / `li`, table parts, `input`, `svg`, `img`, `label`), `sr-only` text and `aria-hidden` glyphs stay unnamed.
- **Lay out on the named parent.** Reach for grid areas on the part before adding a row or column `div`. Toast is the example: its content is one grid (`mark title close` / `. description close` / `. action close`), with no text column inside it. A box that exists for mechanics gets a name that says its job: `…-clip`, `…-sizer`, `…-ruler`, `…-sentinel`, `…-scroller`, `…-collapse` (System Banner's `system-banner-collapse`).
- **Lay nothing over content.** A whole-row target is the row's own click forwarded to the real link inside it, never a stretched `::after`; Notification Feed's item shows how (⌘ / Ctrl-click and middle-click forwarded, no click when text is selected). Decoration is a background of the part it decorates: the feed's hairline between items is a gradient on the item's own box.
- **Stay shallow.** Root to deepest named part: Items 4, Patterns 7, Organisms 9 levels; Base UI's Portal, Positioner, ScrollArea Viewport / Content and Field Root are free.
- **Name scrollers after their owner.** `<ScrollArea slot="notification-feed" contentRender={<div …list… />}>` gives `notification-feed-scroller`, and the list is the scroll content.
- **List the slots** in the doc object's `anatomy`.

`src/__tests__/markup.test.tsx` holds all of it as a ratchet against `markup-baseline.json`: a count may only fall, and when it falls, run `pnpm markup:baseline` to lock it in. In a Gallery play, `expectPartsPickable(canvasElement)` checks that the picker lands on every named part. With **Slots** on in the toolbar, every named part shows its outline and name. The waves that bring the rest of the library to zero are in `docs/research/markup-waves.md`.

## 5. Stories

Leaves sort Docs → Overview → `Gallery*` → the rest A→Z (chapter 08, not published).

- **Overview** — what it is for, in ten seconds, and static: the component in context, a table comparing it with its neighbours by job, three rules, and related collections (chapter 08). Read [Button → Overview](https://sable-ui.vercel.app/?path=/story/01-items-button--overview), the reference.
- **Gallery** — every variant, size and state, laid out to fit a 390 px phone, like every story (frames `w-full max-w-…`, or a matrix that scrolls inside its own frame). Layers are shown held open.
- **Playground** — the real, interactive component with controls, followed by `[data-slot="page-probe"]` (`PageProbe` from `_swatch.tsx`) so the layout audit can see whether it pushes the page.

Story demos use decorative colour (aura, identity, greys), never the accent or a status colour as decoration.

## 6. Tests and gates

Run them in this order, cheapest first:

```sh
pnpm check && pnpm lint:tokens && pnpm typecheck && pnpm test
pnpm test:stories
pnpm test:stories:desktop
pnpm storybook        # then, in another shell:
pnpm audit:layout <your-component>
```

**Layout audit.** Add one audit per component to `scripts/layout-audits.mjs` (id `<component>`, or `<component>-<variant>`), opening with a comment that names the promise it guards; list every runtime state change in `scripts/layout-coverage.inventory.mjs`; then `pnpm coverage:layout` to regenerate `docs/layout-stability-coverage.md`. `layout-registry.test.ts` fails when a probe story is unaudited or a Playground control is not in the inventory. A component with no runtime state says so in the inventory, with a reason.

## 7. Review in Storybook

Open the Overview in the local Storybook, then switch the toolbar: **Backdrop** = wash, **Palette** = Warm and Cool, **Material** = solid and glass, **Transparency** = reduced. Tab through it. Check the a11y panel.

## 8. Changeset and pull request

Every change a consumer can see gets a changeset: `pnpm changeset`, a one-paragraph note in plain words, **Breaking** called out with the old and the new name. Then a pull request to `main` with a conventional title (`feat(items): …`); CI runs the ten checks. Mariia reviews in Storybook and merges.

Next: [07 · Gates](07-gates.md).
