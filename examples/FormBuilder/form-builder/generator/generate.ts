// generate.ts — turns a form's JSON (form-spec.ts) into its Istalang module.
//
// It never parses an expression. Expressions are pasted into closures; the only text handling is
// splitting paths on ".", finding the ${…} spans of a Template (to pass their values to
// localization), and finding whether an expression names a single-field row's variable, which
// the closure then reads off the row as it runs.
//
// Output, per form and per local def (docs/work/done/computed/design.md):
//   a params struct and a ctx struct;
//   a model struct (one node per path), which forms/ makes on a graph from its type;
//   a view function building the view at a place, every expression a closure over what it sees:
//   each scope variable a node's scope (forms/model.ista), a group's read field by field through
//   its keyed `index`, so every read is tracked;
//   for the form, its opening on a graph of its own and the entry points its hosts start.
// The Istalang formatter lays the text out, so the generated module is canonical. It imports the
// runtime by a relative path from beside its JSON, where it is kept, to this library, wherever
// the two lie in one Istalang package.
//
// The parts: document.ts (the JSON read), model.ts (one node per path), emitter.ts and
// unit-gen.ts (each unit's views), module.ts (the whole module), with widgets.ts and
// istalang-text.ts beneath them.
//
//   node generate.ts order.form.json > order.gen.ista

import { readFileSync } from 'node:fs';
import { basename, dirname, relative } from 'node:path';
import { generate } from './module.ts';

/** This library's folder as an import path from `folder`. */
function libraryFrom(folder: string): string {
  const path = relative(folder, dirname(import.meta.dirname))
    .split('\\')
    .join('/');
  if (path === '') return '.';
  return path.startsWith('../') ? path : `./${path}`;
}

if (process.argv[1] === import.meta.filename) {
  const file = process.argv[2];
  if (file === undefined) throw new Error('usage: node generate.ts <form>.json');
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  process.stdout.write(generate(doc, basename(file), libraryFrom(dirname(file))));
}
