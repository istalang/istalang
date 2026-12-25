/**
 * A struct's spread, `...S` (§5.2): its layout is the struct's own fields and `S`'s, in name order,
 * once `S` is known (index.ts). Until then, in a generic body, `X<S>` stores fields known only by
 * name: its row is the mapped struct type of its own fields and one for each of `S`'s keys,
 * `{ id: Int, [F in keyof(S)]: S[F] }`, the open row keys, reads and patterns already take apart,
 * and which reduces to the flat layout once `S` is known.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { validFields } from '../../../../syntax/declarations/fields.ts';
import type { DeclaredStruct, StructDeclaration } from '../../../../syntax/declarations/structs.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { OpenSpread } from '../../../surface/declared/checked-layout.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { withoutKeys } from '../../../types/traits/fields/struct-keys.ts';
import { keyParameter, type NominalType, type Type } from '../../../types/type/index.ts';
import { keyedFieldType, knownKeys } from '../../../types/type/type-rules.ts';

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
  const all = knownKeys(rules.keysOf(spread));
  const keys =
    all &&
    withoutKeys(
      rules,
      all,
      own.map((field) => field.name),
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
 * fields are its value's, never spread (§5.4); and each default of a field of a struct spreading
 * one: a literal leaving it out builds through the fields function, which takes the struct's own
 * fields alone (syntax/declarations/field-defaults.ts).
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
  } else if (knownKeys(checker.typeRules.keysOf(type)) === undefined && type.kind !== 'error') {
    checker.report(module, checkerDiagnostics.spreadNotStruct(spread.type.span, typeText(type)));
  }
  for (const field of validFields(declaration.fields)) {
    if (field.defaultValue !== undefined) {
      checker.report(module, checkerDiagnostics.spreadDefault(field.name.span, field.name.text));
    }
  }
}
