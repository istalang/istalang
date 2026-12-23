/**
 * Every public declaration of the std is described, held against what each module's own text declares:
 * its names as the outline lists them, the static functions of every type it offers, wherever they
 * are declared, and the type every function on a type is found under.
 */

import { expect, it } from 'vitest';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import type { ModuleId } from '../compiler/program/module-ids.ts';
import { declaredFunctionName } from '../compiler/syntax/declarations/field-defaults.ts';
import { declaredFunctions } from '../compiler/syntax/declarations/functions.ts';
import type { SyntaxTree } from '../compiler/syntax/tree/index.ts';
import { spanIn } from '../compiler/syntax/tree/positions.ts';
import { symbolsOf } from '../editor/language-service/outline/symbols.ts';
import { isPrivate } from '../foundation/language/names/naming.ts';
import { textOf } from '../foundation/text/span.ts';
import { stdSourceOf } from '../stdlib/stdlib-loader.ts';
import { describeStd } from './index.ts';

const described = describeStd();

const treeOf = (path: string): SyntaxTree => parseText(stdSourceOf(path as ModuleId) ?? '');

/** The names of the functions of `tree` whose first parameter's type is private, by their place. */
function onPrivateTypes(tree: SyntaxTree): ReadonlySet<number> {
  return new Set(
    declaredFunctions(tree.root)
      .filter(({ parameters: [first] }) => {
        const type = first?.kind === 'Parameter' ? first.type : undefined;
        return type !== undefined && isPrivate(textOf(tree.source, spanIn(tree, type.span)));
      })
      .map(({ name }) => spanIn(tree, name.span).start),
  );
}

/** The public names `path`'s own text declares, a name once per declaration of it. */
function declaredIn(path: string): readonly string[] {
  const tree = treeOf(path);
  const hidden = onPrivateTypes(tree);
  return symbolsOf(tree)
    .filter(
      ({ kind, name, nameSpan }) =>
        kind !== 'module' && !name.split('.').some(isPrivate) && !hidden.has(nameSpan.start),
    )
    .map(({ name }) => name);
}

/** What `wanted` holds beyond `listed`, each counted as often as it stands. */
function missingFrom(listed: readonly string[], wanted: readonly string[]): readonly string[] {
  const left = [...listed];
  return wanted.filter((name) => {
    const index = left.indexOf(name);
    if (index !== -1) {
      left.splice(index, 1);
    }
    return index === -1;
  });
}

it.each(described)('$path lists every public declaration of its own', ({ path, declarations }) => {
  const names = declarations.map(({ name }) => name);
  expect(names.length).toBeGreaterThan(0);
  expect(missingFrom(names, declaredIn(path))).toEqual([]);
});

it.each(described)('$path offers every type with its static functions', ({ declarations }) => {
  const names = declarations.map(({ name }) => name);
  const statics = declarations
    .filter(({ kind }) => kind === 'type')
    .flatMap((type) =>
      declaredFunctions(treeOf(type.declaredIn).root)
        .filter(({ owner, name }) => owner?.text === type.name && !isPrivate(name.text))
        .map(declaredFunctionName),
    );
  expect(missingFrom(names, statics)).toEqual([]);
});

/** An operator or a static function. */
const onType = /^op_|\./u;

/** What takes any type, as `max(self: T, other: T)` does, or a function, whose type has no name. */
const namesNoType = /self: (?:T,|inert fn\()/u;

it.each(described)('$path groups every function on a type', ({ declarations }) => {
  const ungrouped = declarations
    .filter(({ kind, belongsTo }) => kind === 'function' && belongsTo === undefined)
    .filter(
      ({ name, head }) => onType.test(name) || head.includes('(self:') || head.includes('  self:'),
    )
    .map(({ head }) => head)
    .filter((head) => !namesNoType.test(head));
  expect(ungrouped).toEqual([]);
});
