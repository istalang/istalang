/**
 * `Fn`'s prelude declaration and form-variance.ts say one thing (proposal 23, Rule 2): each of its
 * type parameters written `takes` is a contravariant position, `gives` a covariant one, and one
 * written with neither relates by neither (sendability, ordered until proposal 23's phase 3).
 */

import { expect, it } from 'vitest';
import { languageModules } from '../../../../foundation/language/well-known/index.ts';
import { stdModuleSources } from '../../../../stdlib/std-sources.ts';
import { parseText } from '../../../parser/parse.test-kit.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import { type FormRole, formPosition } from './form-variance.ts';
import { neverType } from './primitives.ts';

/** The function-type position each of `Fn`'s type parameters stands for, in declared order. */
const roles: readonly FormRole[] = ['pack', 'result', 'mark', 'send'];

const written = { takes: 'contravariant', gives: 'covariant' } as const;

it("writes in Fn's declaration the variance form-variance.ts gives each of its positions", () => {
  const prelude = parseText(stdModuleSources[languageModules.prelude]);
  const fn = prelude.root.items.find(
    (item) => item.kind === 'ExternStructDeclaration' && item.name.text === 'Fn',
  );
  const parameters =
    fn?.kind === 'ExternStructDeclaration' ? typeParametersOf(fn.typeParameters) : [];
  expect(parameters.map(({ variance }) => variance && written[variance])).toEqual(
    roles.map((role) => {
      const { kind } = formPosition(role, neverType).variance;
      return kind === 'covariant' || kind === 'contravariant' ? kind : undefined;
    }),
  );
});
