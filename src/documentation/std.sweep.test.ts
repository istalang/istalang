/**
 * The std documents itself, in its own source: every module says what it is for with an example, every
 * public declaration what it does, and every example checks. The site, the skill and a hover show
 * that text, so it speaks to a program's author, never of the spec, the toolchain or its natives.
 *
 * An operator and another name of a function (`@AliasFor`) may say nothing: the operator's symbol
 * and the function named tell what they do.
 */

import { expect, it } from 'vitest';
import { operatorNames } from '../foundation/language/names/naming.ts';
import { checkExample, describeStd, examplesOf } from './index.ts';

const described = describeStd();

/** A section of the spec, a proposal, a file of the toolchain, a native, or a private name. */
const internal = /§|\bproposals? \d|\b(?:docs|src)\/|\.ts\b|\bnatives?\b|`_(?!_)\w+/iu;

const comment = /^\s*#.*$/gmu;

const documented = described.map(({ path, doc, declarations }) => {
  const own = declarations.filter(({ declaredIn }) => declaredIn === path);
  return {
    path,
    own,
    texts: [
      { name: 'the module', text: doc ?? '' },
      ...own.map(({ name, head, doc: said = '' }) => ({
        name,
        text: [said, ...(head.match(comment) ?? [])].join('\n'),
      })),
    ],
  };
});

it.each(described)('$path says what it is for, with an example', ({ doc = '' }) => {
  expect(examplesOf(doc)).not.toEqual([]);
});

it.each(documented)('$path documents every public declaration', ({ own }) => {
  const silent = own.filter(
    ({ name, doc, aliasFor }) =>
      doc === undefined && aliasFor === undefined && !operatorNames.has(name),
  );
  expect(silent.map(({ head }) => head)).toEqual([]);
});

it.each(documented)('$path documents itself in the words of its users', ({ texts }) => {
  expect(texts.filter(({ text }) => internal.test(text))).toEqual([]);
});

it.each(documented)('the examples in $path check', ({ path, texts }) => {
  const refused = texts.flatMap(({ name, text }) =>
    examplesOf(text, `${path}, ${name}`).flatMap((example) => {
      const { refusal } = checkExample(example);
      return refusal === undefined ? [] : [`${name}: ${refusal}`];
    }),
  );
  expect(refused).toEqual([]);
});
