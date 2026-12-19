/**
 * A struct's spread, `...S` (§5.2): its layout is the struct's own fields and `S`'s, in name order,
 * once `S` is known (index.ts). Until then, in a generic body, `X<S>` stores fields known only by
 * name: its row is the mapped struct type of its own fields and one for each of `S`'s keys,
 * `{ id: Int, [F in keyof(S)]: S[F] }`, the open row keys, reads and patterns already take apart,
 * and which reduces to the flat layout once `S` is known.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { DeclaredStruct, StructDeclaration } from '../../../../syntax/declarations/structs.ts';
import type { CheckerContext, Instantiable } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  type Substitution,
  substitute,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import {
  type FieldMember,
  keyParameter,
  type NominalType,
  type Type,
} from '../../../types/type/index.ts';
import { keyedFieldType, knownKeys } from '../../../types/type/type-rules.ts';
import { fieldNamesOfDeclaration } from './named-fields.ts';

/**
 * The struct type `...S` spreads among a struct declaration's own fields, as written in its module;
 * undefined for a struct spreading none.
 */
export function declaredSpreadOf(
  checker: Pick<CheckerContext, 'resolveType' | 'moduleOf'>,
  declaration: DeclaredStruct,
): Type | undefined {
  const { spread } = declaration;
  return spread && checker.resolveType(checker.moduleOf(declaration), spread.type);
}

/** The struct type `type`'s declaration spreads, for `type`'s arguments; undefined for none. */
export function spreadOf(
  checker: Pick<CheckerContext, 'resolveType' | 'moduleOf' | 'typeRules'>,
  type: NominalType,
): Type | undefined {
  const { declaration } = type.entity;
  const spread =
    declaration.kind === 'StructDeclaration' ? declaredSpreadOf(checker, declaration) : undefined;
  return (
    spread &&
    substitute(
      spread,
      substitutionFor(declaration.typeParameters, type.arguments),
      checker.typeRules,
    )
  );
}

/** A struct type whose spread isn't known yet: its own fields, its spread, and its row. */
export interface OpenSpread {
  readonly own: readonly FieldMember[];
  readonly spread: Type;
  readonly row: Type;
}

/** `declaration`'s type whose `spread` isn't known yet, beside its `own` fields. */
export function openSpread(
  checker: CheckerContext,
  {
    own,
    spread,
    declaration,
  }: Pick<OpenSpread, 'own' | 'spread'> & { readonly declaration: StructDeclaration },
): OpenSpread | undefined {
  const rules = checker.typeRules;
  const node = declaration.spread ?? unreachable('A struct spreading a type writes its spread.');
  const keys = knownKeys(
    rules.keysOf(
      spread,
      own.map((field) => field.name),
    ),
  );
  const row =
    keys &&
    rules.mappedType({
      origin: node,
      named: own,
      parameter: node,
      keys,
      value: keyedFieldType(rules, spread, keyParameter(node, keys)),
      keySources: [spread],
    });
  return row && { own, spread, row };
}

/**
 * Reports a struct's spread that isn't a struct type (§5.2), or stands in a shared struct, whose
 * fields are its value's, never spread (§5.4).
 */
export function checkSpread(checker: CheckerContext, declaration: DeclaredStruct): void {
  const { spread } = declaration;
  const type = declaredSpreadOf(checker, declaration);
  if (spread === undefined || type === undefined) {
    return;
  }
  const module = checker.moduleOf(declaration);
  if (declaration.kind === 'SharedStructDeclaration') {
    checker.report(module, checkerDiagnostics.sharedSpread(spread.span));
  } else if (knownKeys(checker.typeRules.keysOf(type, [])) === undefined && type.kind !== 'error') {
    checker.report(module, checkerDiagnostics.spreadNotStruct(spread.type.span, typeText(type)));
  }
}

/**
 * The first field the spread of `declaration`, instantiated by `typeArguments`, gives that the
 * struct declares itself; undefined where none is, or the spread isn't known yet.
 */
export function spreadClash(
  checker: CheckerContext,
  declaration: Instantiable,
  typeArguments: Substitution,
): string | undefined {
  if (declaration.kind !== 'StructDeclaration') {
    return undefined;
  }
  const spread = declaredSpreadOf(checker, declaration);
  const names =
    spread && checker.fieldNamesOf(substitute(spread, typeArguments, checker.typeRules));
  const own = fieldNamesOfDeclaration(declaration);
  return names?.find((name) => own.includes(name));
}
