/** Bound stores over hand-made variables, whose bounds agree only as the very same type. */

import type { TypeBinder } from '../../../../../../syntax/declarations/binders.ts';
import { sameNormalForm } from '../../../../identity/identity.ts';
import type { OpenKey } from '../../../../type/index.ts';
import type { BoundRules } from './bound-rules.ts';
import { BoundStore } from './index.ts';

/** A key standing for a variable, as a call's variable for a type parameter is. */
export const variable = (name: string): OpenKey =>
  ({ kind: 'TypeBinder', name }) as unknown as TypeBinder;

/** A store whose rules are the kit's, but for those `rules` gives. */
export function store(rules: Partial<BoundRules> = {}): BoundStore {
  return new BoundStore({
    fits: (found, expected) => sameNormalForm(found.type, expected),
    same: sameNormalForm,
    isOpen: () => false,
    notesRefused: () => false,
    handed: (_, bound) => bound,
    matchedAgainst: () => [],
    takesAnonymousStruct: () => false,
    constrain: (found, expected) => sameNormalForm(found, expected),
    equate: sameNormalForm,
    constrainAnonymousStruct: () => false,
    ...rules,
  });
}
