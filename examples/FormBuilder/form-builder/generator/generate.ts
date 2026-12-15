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
// runtime by module path: `/pkg/…` when the form lies in this library's package, else under the
// mount the caller gives, as a package importing this library sees it.
// The JSON is checked against schema/form-spec.ts first (validate.ts), so a mistake is reported at
// its place in the JSON, never as an error in the generated module.
//
// The parts: validate.ts (the schema check), document.ts (the JSON read), model.ts (one node per
// path), model-types.ts (each unit's model types), emitter.ts and view-gen.ts (each unit's views),
// module.ts (the whole module), with widgets.ts and istalang-text.ts beneath them.
//
//   node generate.ts order.form.json [--library /lib/forms/form-builder] > order.gen.ista

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { generate } from './module.ts';
import { schemaErrors } from './validate.ts';

/** The folder of the Istalang package holding `path`: the nearest one with a package.ista. */
function packageOf(path: string): string | undefined {
  for (let dir = resolve(path); ; dir = dirname(dir)) {
    if (existsSync(resolve(dir, 'package.ista'))) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}

/**
 * This library's import path for a module generated into `folder`: by module path under `/pkg/`
 * when the two share a package, else the mount the caller gives (`--library /lib/forms`), so a
 * generated module imports the library the way any module imports a package's.
 */
export function libraryFor(folder: string, mount: string | undefined): string {
  if (mount !== undefined) return mount;
  const library = dirname(import.meta.dirname);
  const root = packageOf(library);
  if (root === undefined || packageOf(folder) !== root)
    throw new Error(`the form lies outside ${library}'s package: give its mount, --library <path>`);
  return `/pkg/${relative(root, library).split('\\').join('/')}`;
}

if (process.argv[1] === import.meta.filename) {
  const [file, flag, mount] = process.argv.slice(2);
  if (file === undefined || (flag !== undefined && (flag !== '--library' || mount === undefined)))
    throw new Error('usage: node generate.ts <form>.json [--library <import path>]');
  const text = readFileSync(file, 'utf8');
  const errors = schemaErrors(text, file);
  if (errors.length > 0) {
    process.stderr.write(`${errors.join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(
    generate(JSON.parse(text), basename(file), libraryFor(dirname(file), mount)),
  );
}
