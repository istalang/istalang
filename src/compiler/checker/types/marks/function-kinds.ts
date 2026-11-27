/**
 * The marks of code as types (proposal 8, Rules 1–4): what a function type's mark slot and a
 * future's `K` hold. A mark is a literal of the prelude's `Mark`: `"live"` or `"ista"`, the
 * two kinds, `Persistence`'s members, or `"simple"`, an unmarked function's, which either kind may
 * call; a generic one's a mark parameter, as the checker knows one by what its union holds
 * (types/properties/qualifiers.ts).
 *
 * A function's kind is its head's, never implied (Rule 2): a word, or the mark parameter it names
 * (`M fn`, `Self.Mode fn`), else simple. A function made from a declaration's fields, a struct's
 * defaults or a variant's constructor, has no head: it makes its owner's values, so it is of the
 * kind its fields' written types hold. A field whose type its default gives adds nothing, since
 * that type is found by checking the function: its default is judged there, of that kind.
 * Resolving what a head names reads the bindings, so the checker keeps each answer as an entry
 * (`Checker.kindOf`).
 */

import { isFieldsFunction } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { FunctionQualifiers } from '../../../syntax/tokens/words/qualifiers.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { Checker } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { sameNormalForm } from '../identity/identity.ts';
import type { Type } from '../type/index.ts';
import { markType, simpleMark } from '../type/mark-orders.ts';
import { isMarkVariable } from './marks.ts';

/** What reading a kind asks of the checker, which keeps each answer as an entry of its own. */
export type KindLookup = Pick<Checker, 'kindOf'>;

/** What finding a function's kind looks up: the mark its head names, or what its fields hold. */
type KindNames = Pick<
  CheckerContext,
  'moduleOf' | 'resolveType' | 'valueKindsOf' | 'typeRules' | 'inputs'
>;

/**
 * The one kind the written field types of `declaration`, a fields function, hold; simple where they
 * hold none, or both kinds, which the owner is refused for where its fields are judged.
 */
function fieldsKindOf(names: KindNames, declaration: FunctionDeclaration): Type {
  const module = names.moduleOf(declaration);
  const kinds = declaration.parameters.flatMap((field) =>
    field.kind === 'Parameter' && field.type !== undefined
      ? names.valueKindsOf(names.resolveType(module, field.type))
      : [],
  );
  const [first] = kinds;
  return first !== undefined && kinds.every((kind) => sameNormalForm(kind, first))
    ? first
    : simpleMark;
}

/** The kind a head writes; undefined where it writes none. */
export function writtenKindOf(qualifiers: FunctionQualifiers): Type | undefined {
  return qualifiers.kind === undefined ? undefined : markType(qualifiers.kind);
}

/** The kind of `declaration`'s code (the banner), as the checker keeps it. */
export function kindOfFunction(lookup: KindLookup, declaration: FunctionDeclaration): Type {
  return writtenKindOf(declaration.qualifiers) ?? lookup.kindOf(declaration);
}

/**
 * The kind of `declaration`'s code (the banner): its head's word, else the mark it names, else
 * simple; what the checker keeps (`kindOfFunction`).
 */
export function functionKindOf(names: KindNames, declaration: FunctionDeclaration): Type {
  const written = writtenKindOf(declaration.qualifiers);
  if (written !== undefined) {
    return written;
  }
  if (isFieldsFunction(declaration)) {
    return fieldsKindOf(names, declaration);
  }
  // A name that is no mark is reported where the signature is (rules/kinds/signature-kinds.ts);
  // its function is then simple, so its calls report nothing more.
  return namedMarkOf(names, declaration) ?? simpleMark;
}

/**
 * The mark `declaration`'s head names (`M fn`), where it names one: a mark parameter, or on a
 * trait's requirement a member-bounded associated type of its own `Self` (`Self.Mode fn`);
 * undefined for a head naming none, or anything else.
 */
export function namedMarkOf(
  names: Pick<KindNames, 'moduleOf' | 'resolveType' | 'typeRules' | 'inputs'>,
  declaration: FunctionDeclaration,
): Type | undefined {
  if (declaration.mark === undefined) {
    return undefined;
  }
  const module = names.moduleOf(declaration);
  const named = names.resolveType(module, declaration.mark);
  if (!isMarkVariable(names, named)) {
    return undefined;
  }
  const trait = parentOf(names.inputs.treeOf(module), declaration);
  const ownSelf =
    named.kind !== 'associated' ||
    (trait?.kind === 'TraitDeclaration' &&
      named.of.kind === 'parameter' &&
      named.of.declaration === trait);
  return ownSelf ? named : undefined;
}
