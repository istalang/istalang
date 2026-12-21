// The module generated from a form's JSON: its imports, translations, and one section per unit.

import { formatText } from 'istalang/formatter';
import type { ValidatedForm } from './document.ts';
import { Uses } from './emitter.ts';
import { camel, declType, indent, istaString, pascal } from './istalang-text.ts';
import { catalogAlias, catalogPath, collect, Unit } from './model.ts';
import { ModelTypes } from './model-types.ts';
import { ViewGen } from './view-gen.ts';
import { REACTIVES, RUNTIME } from './widgets.ts';

/**
 * The module generated from `doc`, read from the file `sourceName`. `library` is this library's
 * module path as the generated module imports it (`/pkg/form-builder`, `/lib/forms`).
 */
export function generate(doc: ValidatedForm, sourceName: string, library: string): string {
  const units: Unit[] = Object.entries(doc.defs ?? {}).map(
    ([name, def]) => new Unit(name, def, doc),
  );
  const main = new Unit(doc.id, doc, doc);
  units.push(main);
  for (const u of units) collect(u, doc);

  const uses = new Uses();
  for (const always of ['Graph', 'Group', 'User', 'ViewNode']) uses.name(always);
  const sections = units.map((u) => unitSection(u, doc, uses));
  sections.push(entries(main));

  const imported = (module: string, names: string[]) => {
    const used = names.filter((n) => uses.names.has(n));
    return used.length ? [`from '${module}' import ${used.join(', ')}`] : [];
  };
  const imports = [
    ...imported(REACTIVES.module, REACTIVES.names),
    ...(uses.checks ? [`from '${library}/forms/checks' import * as checks`] : []),
    ...RUNTIME.flatMap(({ path, names }) => imported(`${library}/${path}`, names)),
    ...Object.entries(doc.imports ?? {}).map(
      ([alias, path]) => `from '${path}' import * as ${alias}`,
    ),
    ...[...uses.catalogs].map((r) => `from '${catalogPath(r)}' import * as ${catalogAlias(r)}`),
  ];

  const translations = doc.localization
    ? `const translations: Map<String, Map<String, String>> = [\n${Object.entries(doc.localization)
        .map(
          ([orig, langs]) =>
            `  ${istaString(orig)}: [${Object.entries(langs)
              .map(([l, t]) => `${istaString(l)}: ${istaString(t)}`)
              .join(', ')}],`,
        )
        .join('\n')}\n]`
    : undefined;

  const header = `# ${doc.id}.gen.ista — generated from ${sourceName} ${doc.version}. Do not edit.
#
# The generated part of a form: per form and per local def, a model (one node per path), made
# from its type, and a view whose expressions are closures over what they see: each node's scope,
# a group's read field by field, so every read is tracked. forms/ does the rest.
# Expressions are pasted from the schema verbatim.`;
  const text = [header, imports.join('\n'), translations, ...sections]
    .filter((part) => part !== undefined)
    .join('\n\n');
  const formatted = formatText(`${text}\n`);
  if (formatted === undefined)
    throw new Error(`the module generated from ${sourceName} doesn't parse`);
  return formatted;
}

/** A unit's declarations: params, ctx, model, and its view. */
function unitSection(u: Unit, doc: ValidatedForm, uses: Uses): string {
  const types = new ModelTypes(u, uses);
  const P = pascal(u.name),
    c = camel(u.name);
  const aliases: string[] = [];
  const modelFields = [...u.model.fields].map(
    ([k, f]) => `  ${k}: ${types.modelType(f, `data.${k}`, aliases)}`,
  );
  const params = Object.entries<any>(u.def.params ?? {}).map(([k, t]) => `  ${k}: ${declType(t)}`);
  if (!u.isForm) for (const name of ['Thunk', 'eval']) uses.name(name);
  const ctx = u.isForm
    ? `struct ${P}Ctx:\n  params: ${P}Params\n  user: User`
    : `struct ${P}Ctx:\n  user: User\n  paramsFrom: Thunk<${P}Params>\n\n` +
      `# Its params as its mount gives them, read when an expression reads them.\n` +
      `fn get params(self: ${P}Ctx) -> ${P}Params: self.paramsFrom.eval()`;
  const body = new ViewGen(u, doc, uses, types).view(
    u.def.root,
    { lazy: new Map() },
    new Map(),
    'm',
    [],
  );
  const sig = u.isForm
    ? `fn ${c}View(m: ${P}Model, ctx: ${P}Ctx) -> ViewNode:`
    : `fn ${c}View(m: ${P}Model, ctx: ${P}Ctx, k: String) -> ViewNode:`;
  const view = `${sig}\n  const data = Group{fields: m}.scope()\n  ${indent(body, 2)}`;

  const parts = [
    `# ═══════════ ${u.isForm ? `form "${doc.id}"` : `def "#${u.name}"`} ═══════════`,
    params.length ? `struct ${P}Params:\n${params.join('\n')}` : `struct ${P}Params`,
    ctx,
    `struct ${P}Model:\n${modelFields.join('\n')}`,
    aliases.length ? aliases.join('\n') : undefined,
    view,
  ];
  if (u.isForm) {
    uses.name('Form');
    uses.name('Problems');
    parts.push(
      `# The form on a graph of its own.\nfn open${P}(params: ${P}Params, user: User) -> Form<${P}Model>:\n  const graph = new Graph{}\n  const model = Group.make<${P}Model>(graph, none)\n  Form.open(graph, model, ${c}View(model.fields, ${P}Ctx{params, user}))`,
    );
  }
  return parts.filter((part) => part !== undefined).join('\n\n');
}

/** The form's entry points: the browser's and the backend's live functions. */
function entries(main: Unit): string {
  const P = pascal(main.name),
    c = camel(main.name);
  return [
    '# ═══════════ The entry points its hosts start ═══════════',
    `# The browser's: serves the form until a valid submit, and gives the value to submit.\nlive async fn ${c}Form(params: ${P}Params, user: User) -> Group<${P}Model>.Seen:\n  await open${P}(params, user).serve()`,
    `# The backend's: validates a whole value.\nlive fn validate${P}(esc params: ${P}Params, user: User, esc value: Group<${P}Model>.Seen) -> Result<Group<${P}Model>.Data, Problems>:\n  open${P}(params, user).validate(value)`,
  ].join('\n\n');
}
