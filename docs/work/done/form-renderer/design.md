---
description: final layout and contracts of examples/FormBuilder as a reusable form-builder library plus an example React app — read before building or examining a form-renderer phase
owner: tech-lead
status: active
applies_to: examples/FormBuilder
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [design, form-builder, react]
---

# Form renderer: design

## Layout

`examples/FormBuilder/` is a Node package (`package.json`, private, ESM) and an npm workspace of the
root package. It is one Istalang package, its manifest `package.ista` at that root, so `/pkg/` is
`examples/FormBuilder/` wherever an `ista` command starts (a demo run from its own folder included).

```
examples/FormBuilder/
  package.json            scripts: generate, check, test (P1); build:forms, dev, build (P2)
  package.ista            the Istalang manifest
  README.md               layout and scripts, a few lines
  form-builder/           the reusable library: everything another package takes
    docs/                 form-builder-spec.md, ista-alignment.md
    schema/               form-spec.ts, form-spec.test.ts (the JSON's types and their type tests)
    generator/            generate.ts
    computed/             computed.ista, computed.test.ista
    forms/                the runtime (.ista): form, model, views, checks, tree, form.test
    renderer/             the generic React renderer (P2)
  src/                    the example app
    forms/order/          order.form.json, order.gen.ista, order.ista (logic), order.test.ista,
                          order-demo.ista, order-demo.host.mjs
    forms/supplier/       the same, plus what only supplier uses: crm, forms-catalog, catalog/
    sources/              geo, approvals: sources both forms import, and their JS mocks
    main.tsx, App.tsx…    the app shell (P2)
  index.html, vite.config.ts (P2)
```

The sample forms are the folders of `src/forms/`, each holding `<form>.form.json`, `<form>.gen.ista`
and its demo, `<form>-demo.ista` with `<form>-demo.host.mjs`. Scripts and tests derive the list from
the folders (`npm run generate`, `test/form-builder.ts`). A unit used by one sample form lives in
that form's folder. A unit both use lives in `src/sources/`.
Nothing under `form-builder/` imports from `src/`.

## Contracts

**Generator.** `node form-builder/generator/generate.ts <form>.form.json` prints the module that is
checked in as `<form>.gen.ista` beside the JSON. Its imports of the library (`forms/…`, `computed`)
are relative paths from the JSON's folder to the library's real location, derived from the
generator's own location (`import.meta`) in one place. A form's `imports` stay relative to the
JSON's folder, and are pasted unchanged.

**Host extern keys** follow the module paths (`/pkg/form-builder/forms/form.nextEvent()`,
`/pkg/src/sources/geo.countries(String)`). Each key is spelled in one place per consumer.

**Root wiring.** The root `package.json` lists `examples/FormBuilder` in `workspaces`. FormBuilder
depends on `istalang` (`file:../..`) for `istalang/formatter` and `istalang/live`.
`test/examples.test.ts` keeps every check it makes today, at the new paths: `ista check`, `ista
test`, the schema's `tsc --strict`, generation equal to the checked-in `.gen.ista`, and both demos
through `ista run --host`. The `biome.jsonc` and `knip.jsonc` FormBuilder entries cover the new
layout.

## Renderer (P2)

**Running a form.** `ista build` compiles each sample form's generated module to a JS module
(`--start <form>Form`) under a gitignored build folder. The app starts it with `istalang/live`'s
`program(…).start({ function, arguments: [params, user], externs })` on the **main thread**, in
the page's realm, so `show` hands React the runtime's stable frozen objects. Spec §3's "inside a Web
Worker" is corrected to this.

**The host seam** (`form-builder/renderer/`) is generic. It turns a started form into React state:
- `show(tree)` stores the latest tree and re-renders.
- `nextEvent()` returns a promise that the next UI event resolves. Events sent before it is awaited
  queue in order.
- The form's run ending (a valid submit) gives the whole value.
A consumer adds its own source externs (mocks here) beside the seam's two.

**Drawing.** One recursive component dispatches on `Node._type` (Layout, Field, Repeat, Variant,
Mount) and on each widget's `_type` through typed tables (`satisfies Record<…>`). It uses plain HTML
controls and minimal CSS, keyed by node key, and sends `FormEvent`s by key:
- `Set` with JSON-encoded values, typed by the value kind the generator puts on each `Field` node
  (a text input alone can't tell `"10115"` from `10115`);
- `Search` for autocomplete;
- `AddRow` and `RemoveRow`;
- `Submit`.

Every widget in `forms/tree.ista` draws something usable. `Mount` draws a "dynamic form not
supported" placeholder, with a text box that takes the mounted form's data as JSON and sends it as a
`Set` once it parses, so a form holding a required mount can still be submitted. Errors show as the
tree gives them.

**The app.** It has a picker for order or supplier. Each form uses the params and user from its
demo, and the source mocks from `src/sources/`. The demo hosts import the same mocks rather than
keeping their own copies. After a valid submit, the app shows the submitted value as JSON.

## Out of scope

Styling, a Worker, dynamic mounts, an editor/preview, and splitting `form-builder/` into an Istalang
package of its own (a manifest of its own, mounted by the app).
