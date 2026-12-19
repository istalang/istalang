/**
 * The kinds the checker keeps as entries of its own (proposal 8, Rules 2–4): each function's mark,
 * the kinds what a type's values hold are of, and what each type parameter qualifies functions by, so each is found once per revision however many
 * signatures and calls ask, and a later revision takes it over where what it read answers alike.
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { functionMarkOf } from '../marks/function-marks.ts';
import { sameNormalFormSpelled } from '../parts/spellings.ts';
import { simpleMark } from '../type/functions/code-marks.ts';
import type { NominalEntity, Type } from '../type/index.ts';
import {
  composedKindsOf,
  declaredKindsOf,
  heldKindsOf,
  type KeptKinds,
  walkedKindsOf,
} from './value-kinds.ts';

/** The checker's kind queries over `checker`'s entries. */
export function programKinds(
  checker: CheckerContext,
): Pick<CheckerContext, 'markOf' | 'valueKindsOf'> {
  const functions = checker.entries.table({
    name: 'function kinds',
    compute: (declaration: Parameters<CheckerContext['markOf']>[0]) =>
      functionMarkOf(checker, declaration),
    equal: sameNormalFormSpelled,
  });
  const declarations = checker.entries.table({
    name: 'declared kinds',
    compute: (entity: NominalEntity) => declaredKindsOf(checker, entity),
    equal: (first, second) =>
      sameNormalFormSpelled(first.kinds, second.kinds) &&
      sameItems(sameNormalFormSpelled)(first.dependent, second.dependent),
    cyclic: { standIn: () => ({ kinds: simpleMark, dependent: [] }) },
  });
  const walked = checker.entries.table({
    name: 'walked kinds',
    compute: (_key: string, type: Type) => walkedKindsOf(checker, type),
    equal: sameNormalFormSpelled,
    cyclic: { standIn: () => simpleMark },
  });
  const composed = checker.entries.table({
    name: 'composed kinds',
    compute: (_key: string, type: Type) => composedKindsOf(checker, type, kept),
    equal: sameNormalFormSpelled,
    cyclic: { standIn: () => simpleMark },
  });
  const kept: KeptKinds = {
    declaredOf: (entity) => declarations.get(entity),
    composedOf: (type) => composed.get(checker.typeKeys.typeKey(type), type),
    walkedOf: (type) => walked.get(checker.typeKeys.typeKey(type), type),
  };
  return {
    markOf: (declaration) => functions.get(declaration),
    valueKindsOf: (type) => heldKindsOf(checker, type, kept),
  };
}
