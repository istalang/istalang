/**
 * The marks of code as types (proposal 8, Rules 1–4): what a function's mark slot holds, the mark
 * itself being marks.ts's.
 *
 * A function's mark is its head's, never implied (Rule 2): a word, or the mark parameter it names
 * (`M fn`, `Self.Mode fn`), else simple. A function made from a declaration's fields, a struct's
 * defaults or a variant's constructor, has no head: it makes its owner's values, so it is of the
 * kind its fields' written types hold. A field whose type its default gives adds nothing, since
 * that type is found by checking the function: its default is judged there, of that kind.
 * Resolving what a head names reads the bindings, so the checker keeps each answer as an entry
 * (`Checker.markOf`).
 */

import { isFieldsFunction } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { requiringTrait } from '../../../syntax/declarations/type-declarations.ts';
import type { Checker } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { simpleMark } from '../type/functions/code-marks.ts';
import { writtenMarkTypeOf } from '../type/functions/function-qualifiers.ts';
import type { Type } from '../type/index.ts';
import { isMarkVariable, oneKindHeldBy } from './marks.ts';

/** What reading a kind asks of the checker, which keeps each answer as an entry of its own. */
export type FunctionMarkLookup = Pick<Checker, 'markOf' | 'typeRules'>;

/** What finding a function's mark looks up: the mark its head names, or what its fields hold. */
type MarkNames = Pick<
  CheckerContext,
  'moduleOf' | 'resolveType' | 'valueKindsOf' | 'typeRules' | 'inputs' | 'wellKnownType'
>;

/**
 * The one kind the written field types of `declaration`, a fields function, hold; simple where they
 * hold none, or both kinds, which the owner is refused for where its fields are judged.
 */
function fieldsMarkOf(names: MarkNames, declaration: FunctionDeclaration): Type {
  const module = names.moduleOf(declaration);
  const types = declaration.parameters.flatMap((field) =>
    field.kind === 'Parameter' && field.type !== undefined
      ? [names.resolveType(module, field.type)]
      : [],
  );
  return oneKindHeldBy(names, types) ?? simpleMark;
}

/** The kind of `declaration`'s code (the banner), as the checker keeps it. */
export function markOfFunction(lookup: FunctionMarkLookup, declaration: FunctionDeclaration): Type {
  return writtenMarkTypeOf(lookup.typeRules, declaration.qualifiers) ?? lookup.markOf(declaration);
}

/**
 * The kind of `declaration`'s code (the banner): its head's word, else the mark it names, else
 * simple; what the checker keeps (`markOfFunction`).
 */
export function functionMarkOf(names: MarkNames, declaration: FunctionDeclaration): Type {
  const written = writtenMarkTypeOf(names.typeRules, declaration.qualifiers);
  if (written !== undefined) {
    return written;
  }
  if (isFieldsFunction(declaration)) {
    return fieldsMarkOf(names, declaration);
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
  names: Pick<MarkNames, 'moduleOf' | 'resolveType' | 'typeRules' | 'inputs'>,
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
  const trait = requiringTrait(names.inputs.treeOf(module), declaration);
  const ownSelf =
    named.kind !== 'associated' ||
    (trait !== undefined && named.of.kind === 'parameter' && named.of.declaration === trait);
  return ownSelf ? named : undefined;
}
