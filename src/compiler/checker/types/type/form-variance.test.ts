/**
 * `Fn`'s prelude declaration and form-variance.ts say one thing (proposal 23, Rules 2 and 5): each of its
 * type parameters written `takes` is a contravariant position, `gives` a covariant one.
 */

import { expect, it } from 'vitest';
import { languageModules } from '../../../../foundation/language/well-known/index.ts';
import { stdModuleSources } from '../../../../stdlib/std-sources.ts';
import { parseText } from '../../../parser/parse.test-kit.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { type FormRole, formPosition } from './form-variance.ts';
import { neverType } from './primitives.ts';

/** The function-type position each of `Fn`'s type parameters stands for, in declared order. */
const roles: readonly FormRole[] = ['pack', 'result', 'mark', 'send', 'context'];

/** The variance a parameter's word writes, none invariant. */
const written = { takes: 'contravariant', gives: 'covariant', none: 'same' } as const;

it("writes in Fn's declaration the variance form-variance.ts gives each of its positions", () => {
  const prelude = parseText(stdModuleSources[languageModules.prelude]);
  const fn = prelude.root.items.find(
    (item) => item.kind === 'ExternStructDeclaration' && item.name.text === 'Fn',
  );
  const parameters =
    fn?.kind === 'ExternStructDeclaration' ? typeParametersOf(fn.typeParameters) : [];
  expect(parameters.map(({ variance }) => written[variance ?? 'none'])).toEqual(
    roles.map((role) => formPosition(role, neverType).variance.kind),
  );
});
