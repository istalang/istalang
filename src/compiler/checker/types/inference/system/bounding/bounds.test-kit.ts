/** Bound stores over hand-made variables, whose bounds agree only as the very same type. */

import type { TypeParameter } from '../../../../../syntax/declarations/type-parameters.ts';
import { sameNormalForm } from '../../../identity/identity.ts';
import type { OpenKey } from '../../../type/index.ts';
import { BoundStore } from './bounds.ts';

/** A key standing for a variable, as a call's variable for a type parameter is. */
export const variable = (name: string): OpenKey =>
  ({ kind: 'TypeParameter', name }) as unknown as TypeParameter;

export function store(): BoundStore {
  return new BoundStore({
    fits: (found, expected) => sameNormalForm(found.type, expected),
    orderOf: () => undefined,
    same: sameNormalForm,
    isOpen: () => false,
    takesAnonymousStruct: () => false,
    constrain: (found, expected) => sameNormalForm(found, expected),
    equate: sameNormalForm,
    constrainAnonymousStruct: () => false,
  });
}
