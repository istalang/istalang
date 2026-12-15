/**
 * Heads (§2.2): a head's modifiers stack in any order, giving the tree their print order gives, in
 * every form, and one implying another of its group (`sendable inert`) gives the tree of the
 * stronger. A repeated, conflicting or misplaced one is a conformance test
 * (test/conformance/02-lexical-structure/02-reserved-words-and-modifiers/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type HeadForm, headForms } from '../../../syntax/tokens/words/head-forms.ts';
import {
  type ModifierGroup,
  type ModifierWord,
  modifierGroups,
} from '../../../syntax/tokens/words/modifiers.ts';
import { type Category, dumpClean } from '../../parse.test-kit.ts';

/** Where a form stands in a test: how its text is parsed, and what follows its head. */
interface Place {
  readonly form: HeadForm;
  readonly category: Category;
  /** The words every head of the place holds, `extern` an extern's, in print order. */
  readonly required: readonly ModifierWord[];
  /** The groups a head of the place may take a word of, or none. */
  readonly optional: readonly ModifierGroup[];
  readonly rest: string;
}

const places: readonly Place[] = [
  {
    form: headForms.functionType,
    category: 'type',
    required: [],
    optional: ['send', 'kind', 'async'],
    rest: '(A) -> R',
  },
  {
    form: headForms.lambda,
    category: 'expression',
    required: [],
    optional: ['kind', 'async'],
    rest: '(x): x',
  },
  {
    form: headForms.function,
    category: 'module',
    required: [],
    optional: ['kind', 'async'],
    rest: ' f(): 1',
  },
  {
    form: headForms.function,
    category: 'module',
    required: ['extern'],
    optional: ['kind', 'async'],
    rest: ' f() -> Int',
  },
  {
    form: headForms.externStruct,
    category: 'module',
    required: ['extern'],
    optional: ['handle'],
    rest: ' H',
  },
  {
    form: headForms.sharedStruct,
    category: 'module',
    required: ['shared'],
    optional: [],
    rest: ' S',
  },
];

/** `place`'s required words and a word of each optional group or none, in print order. */
function modifiersOf(place: Place): fc.Arbitrary<readonly ModifierWord[]> {
  return fc
    .tuple(
      ...place.optional.map((group) =>
        fc.option(fc.constantFrom(...modifierGroups[group]), { nil: undefined }),
      ),
    )
    .map((chosen) => [...place.required, ...chosen.filter((word) => word !== undefined)]);
}

function headText(place: Place, modifiers: readonly string[]): string {
  return `${[...modifiers, place.form.keyword].join(' ')}${place.rest}`;
}

describe('modifiers in any order', () => {
  it.each(places)('give $form.name the tree of their print order', (place) => {
    fc.assert(
      fc.property(
        modifiersOf(place).chain((modifiers) =>
          fc.tuple(
            fc.constant(modifiers),
            fc.shuffledSubarray([...modifiers], { minLength: modifiers.length }),
          ),
        ),
        ([inOrder, shuffled]) => {
          const tree = dumpClean(place.category, headText(place, inOrder));
          expect(tree).not.toContain('NOT CLEAN');
          expect(dumpClean(place.category, headText(place, shuffled))).toBe(tree);
        },
      ),
    );
  });

  it('keep each word under its meaning', () => {
    expect(dumpClean('type', 'async ista sendable fn(A)')).toBe(
      '(FunctionType sendable ista async [(NamedType [A] [])] _)',
    );
    expect(dumpClean('module', 'shared extern struct H')).toContain(
      '(ExternStructDeclaration shared H [] [] [])',
    );
  });
});

describe('a modifier implying another of its group', () => {
  it('is what a head writing both means, in either order, with no report', () => {
    const sendable = dumpClean('type', 'sendable live fn(A)');
    expect(dumpClean('type', 'sendable inert live fn(A)')).toBe(sendable);
    expect(dumpClean('type', 'inert live sendable fn(A)')).toBe(sendable);
  });

  it('leaves the implied word a head of its own, and a name elsewhere', () => {
    expect(dumpClean('type', 'inert live async fn(A)')).toBe(
      '(FunctionType inert live async [(NamedType [A] [])] _)',
    );
    expect(dumpClean('module', 'fn f(inert: Int) -> Int: inert')).not.toContain('NOT CLEAN');
  });
});
