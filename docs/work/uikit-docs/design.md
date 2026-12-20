---
description: uikit-docs final state — how a uikit component's or type's help text is declared in its schema and generated into its ista for the LSP
status: active
applies_to: examples/hosted-app/uikit
last_updated: 2026-12-20
---

# Design

## Contract (schema side)

- `defineComponent(name, props, { doc })`: `doc` is required:
  - `shows`: what it is and how it looks;
  - `behaves`: interaction, states, and responsive changes (size classes, narrow boxes);
  - `use`: where it belongs and where not, and what it pairs with;
  - `notes?`: any other usage consideration;
  - `props: Record<keyof P, string>`: one line per prop. The type makes every prop documented.
- `enumOf`, `variantsOf` and `structOf` take a `doc` too: a sentence for the type, plus one line per variant or field (`Record<…, string>`).
- `externOf` takes a `doc` string.
- `handWritten` components (`when`) declare a doc too. Their ista is hand-written, so a test checks that the ista's comment is the one the doc generates.
- The text is a Markdown subset: paragraphs (parted by a blank line), top-level `- ` items, `` `code` `` spans and inline emphasis. The renderer refuses anything else (numbered or nested lists, headings, fences, quotes), because reflowing those would break them.
- Prose that says what the doc fields now say moves out of a schema file's TS banner; the banner keeps implementation decisions only, and no boilerplate banner is repeated across schemas.

## Output (generated ista)

The LSP shows the block of `#` comments right above a declaration (`src/editor/language-service/reading/documentation.ts`).

- **Above the constructor function** (what an app calls), the full help:
  - a summary line, `shows`;
  - **Behaves**, **Use** and **Notes** paragraphs;
  - a props list of `` `key: IstaType = default` — line ``, with each type and default spelled by the same code that writes the parameter, so the props' types and defaults are never written by hand.
- **Above the struct:** the summary line. **Above each struct field:** its prop line.
- **Above enums and structs:** the type's sentence. **Above each variant or field:** its line.
- **Comments, not docstrings (§2.3):** the human asked for comments, and comments work everywhere. Fields and variants take no docstring, so docstrings would mean two mechanisms, and neither std nor the examples use docstrings. The cost is that the generator wraps the text itself.
- Comments are wrapped at 100 columns. The formatter keeps them, so the generated text stays canonical.
