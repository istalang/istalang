/**
 * The hints (§5.5): annotations whose text words the diagnostics about the declaration carrying
 * them, each with the codes it words. Where each may stand is its placement
 * (rules/annotations/placements.ts); its text is a template (templates.ts).
 *
 * - `@OnEmpty` on a type alias: a value meeting a `Never` a use of the alias gave (5001), or a call
 *   no overload takes since an argument's type holds one (5002).
 * - `@OnUnmet` on a trait: a type not meeting it (5101).
 * - `@MustUse` on a struct or an enum: a value of it left unused (5025); the annotation also makes
 *   its values must-use (rules/disposal/must-use.ts).
 * - `@Warn` on a function: each use of the function (5915), a warning only the annotation makes.
 */

import {
  type GenericDeclaration,
  typeParametersOf,
} from '../../../../syntax/declarations/binders.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { Known } from '../../../surface/declared/annotations/checked-annotation.ts';

const hintCodes = {
  onEmpty: [checkerDiagnostics.typeMismatch.code, checkerDiagnostics.noMatchingOverload.code],
  onUnmet: [checkerDiagnostics.notConforming.code],
  mustUse: [checkerDiagnostics.unusedValue.code],
  warn: [checkerDiagnostics.warnedFunction.code],
} as const satisfies Partial<Record<Known, readonly number[]>>;

export type Hint = keyof typeof hintCodes;

/** The hints wording each code, by code. */
export const hintsWording: ReadonlyMap<number, readonly Hint[]> = new Map(
  Object.values(hintCodes)
    .flat()
    .map((code) => [
      code,
      (Object.keys(hintCodes) as Hint[]).filter((hint) =>
        (hintCodes[hint] as readonly number[]).includes(code),
      ),
    ]),
);

/** Whether the toolchain's annotation `known` is a hint. */
export function isHint(known: Known): known is Hint {
  return Object.hasOwn(hintCodes, known);
}

/**
 * What a hint on `declaration` may name: its type parameters, and `Self` on a trait; none on a
 * function, whose uses `@Warn` words with no type arguments known.
 */
export function placeholdersOf(declaration: GenericDeclaration): readonly string[] {
  if (declaration.kind === 'FunctionDeclaration') {
    return [];
  }
  const names = typeParametersOf(declaration.typeParameters).map(({ name }) => name.text);
  return declaration.kind === 'TraitDeclaration' ? ['Self', ...names] : names;
}
