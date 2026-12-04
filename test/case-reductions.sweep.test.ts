/**
 * What every use of a type `match` alias or associated type reduces to, across the std, the corpus,
 * FormBuilder and the spec's whole-module examples, held to `case-reductions.json`: recorded before
 * the migration flips what a case's pattern means (proposal 22, Rule 7), so every migrated case is
 * held to the reductions it gave (docs/work/type-conditions/phases.md §5, step 1).
 *
 * A use is keyed by its module, the item holding it and its order there, never by its line or its
 * text, which the migration rewrites; its reduction is the type's text written through no alias,
 * since one written through an alias prints as the alias alone. One inside a generic body keeps
 * what it reduces to there, unreduced or not. `GOLDEN=update` records instead
 * of checking (sweep/swept.ts).
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../src/compiler/binder/bind.test-kit.ts';
import { checkedApart } from '../src/compiler/checker/check.test-kit.ts';
import { unaliased } from '../src/compiler/checker/types/parts/spellings.ts';
import { typeText } from '../src/compiler/checker/types/text/type-text.ts';
import { namedPathOf } from '../src/compiler/checker/types/written/names/named-paths.ts';
import type { ModuleId } from '../src/compiler/program/module-ids.ts';
import type { SyntaxNode } from '../src/compiler/syntax/tree/index.ts';
import { nodesUnder } from '../src/compiler/syntax/tree/traversal.ts';
import type { TypeNode } from '../src/compiler/syntax/types/index.ts';
import { corpusFiles } from './corpus/programs.ts';
import { sectionKey, specExamples } from './corpus/spec-examples.ts';
import { recording } from './sweep/swept.ts';

const recordPath = fileURLToPath(new URL('./case-reductions.json', import.meta.url));
const root = fileURLToPath(new URL('../', import.meta.url));

/** A program whose modules are recorded, each under its key's prefix. */
interface Subject {
  readonly name: string;
  readonly files: Readonly<Record<string, string>>;
}

/** Whether a module's text declares a type `match` alias, its body on the same line or below. */
const typeMatchAlias = /\btype\s+\w+[^=\n]*=\s*match\b/u;

const istaExtension = /\.ista$/u;

/** `.ista` files under `directory`, each keyed as a module importing it names it: its path, bare. */
function istaFilesUnder(directory: string): Readonly<Record<string, string>> {
  return Object.fromEntries(
    readdirSync(directory, { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.ista'))
      .map((path) => [
        path.replace(istaExtension, ''),
        readFileSync(join(directory, path), 'utf8'),
      ]),
  );
}

/** A module importing every one of `files`, so one program loads them all. */
function importingAll(files: Readonly<Record<string, string>>): string {
  return Object.keys(files)
    .map((path, index) => `import * as m${index} from './${path}'`)
    .join('\n');
}

const formBuilder = istaFilesUnder(join(root, 'examples/FormBuilder'));

const subjects: readonly Subject[] = [
  { name: 'std', files: { 'main.ista': '' } },
  ...corpusFiles
    .filter(({ text }) => typeMatchAlias.test(text))
    .map(({ name, text }) => ({ name: `test/corpus/${name}`, files: { 'main.ista': text } })),
  {
    name: 'examples/FormBuilder',
    files: { 'all.ista': importingAll(formBuilder), ...formBuilder },
  },
  ...specExamples
    .filter((example) => example.form === 'module' && !example.elided)
    .filter((example) => typeMatchAlias.test(example.code))
    .map((example, index) => ({
      name: `${sectionKey(example)} #${index}`,
      files: { 'main.ista': example.code },
    })),
];

/**
 * Every use of a type `match` in `subject`'s modules, the std's for the std alone, each reduced and
 * written through no alias, so the record holds what it reduces to rather than how it was written.
 */
function reductionsOf(subject: Subject): Readonly<Record<string, string>> {
  const program = stdProgramOf(subject.files);
  const checker = checkedApart(program);
  const modules = [...program.modules.values()].filter(
    (module) => (subject.name === 'std') === module.isStd && !module.id.endsWith('/all.ista'),
  );
  const associated = new Set(
    modules.flatMap(({ tree }) =>
      nodesUnder(tree, tree.root).flatMap((node) =>
        node.kind === 'AssociatedType' && node.type.kind === 'TypeMatch' ? [node.name.text] : [],
      ),
    ),
  );
  const recorded: Record<string, string> = {};
  for (const module of modules) {
    const { tree } = module;
    const where = subject.name === 'std' ? module.id : `${subject.name}${module.id.slice(4)}`;
    for (const [label, item] of labelledItems(tree.root.items)) {
      const uses = nodesUnder(tree, item).filter((node) =>
        isTypeMatchUse(checker, module.id, node, associated),
      );
      for (const [index, use] of uses.entries()) {
        const reduced = unaliased(checker.resolveType(module.id, use));
        recorded[`${where} ${label} #${index + 1}`] = typeText(reduced);
      }
    }
  }
  return recorded;
}

/**
 * A module's items, each labelled by the name it declares, its kind where it declares none, and
 * its count among items labelled alike: a key a rewrite of the items' text leaves as it is.
 */
function labelledItems<Item extends SyntaxNode>(
  items: readonly Item[],
): readonly (readonly [string, Item])[] {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const name = 'name' in item && item.name?.kind === 'Identifier' ? item.name.text : item.kind;
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    return [count === 1 ? name : `${name}#${count}`, item] as const;
  });
}

/**
 * Whether `node` uses a type `match`: an alias's by its name, or an associated type's, named
 * `associated`, read past a type (`S.Data`) or bare inside its own declaration.
 */
function isTypeMatchUse(
  checker: ReturnType<typeof checkedApart>,
  module: ModuleId,
  node: SyntaxNode,
  associated: ReadonlySet<string>,
): node is Extract<TypeNode, { readonly kind: 'MemberType' | 'NamedType' }> {
  if (node.kind === 'MemberType') {
    return associated.has(node.name.text);
  }
  if (node.kind !== 'NamedType') {
    return false;
  }
  const { entity, members } = namedPathOf(checker.bindings, module, node);
  const last = members.at(-1);
  if (last !== undefined) {
    return associated.has(last.text);
  }
  const declaration = entity?.kind === 'type' ? entity.declaration : undefined;
  return (
    (declaration?.kind === 'TypeAliasDeclaration' || declaration?.kind === 'AssociatedType') &&
    declaration.type.kind === 'TypeMatch'
  );
}

describe.skipIf(recording)(
  'every use of a type match reduces as recorded before the migration',
  () => {
    const subjectsByName = subjects.map((subject) => [subject.name, subject] as const);

    it.each(subjectsByName)('in %s', (_, subject) => {
      const recorded: Record<string, Record<string, string>> = JSON.parse(
        readFileSync(recordPath, 'utf8'),
      );
      expect(reductionsOf(subject)).toEqual(recorded[subject.name] ?? {});
    });
  },
);

describe.runIf(recording)('the reductions of every use of a type match', () => {
  it('are recorded', () => {
    const all = Object.fromEntries(
      subjects.map((subject) => [subject.name, reductionsOf(subject)]),
    );
    writeFileSync(recordPath, `${JSON.stringify(all, undefined, 2)}\n`);
    expect(Object.keys(all)).toHaveLength(subjects.length);
  });
});
