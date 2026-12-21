/**
 * Whether a type names only the std's declarations (`namesOnlyStd`): then its table key, the
 * checker's durable key of it (checker/rules/durable-keys/), means one type in every program over
 * the same std, so an entry the std lowers once serves each (std-lowering.ts). Read off the walk
 * table keys are spelled by, each identity checked as it is spelled; an `any` type's variants and
 * a trait object are a program's own.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { qualifiedIdentities } from '../../../checker/surface/qualified-names.ts';
import type { IdentitySpelling } from '../../../checker/types/identity/type-keys/structure.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import type { LoweringChecker } from '../../declared-types.ts';

/** Identities spelled as table keys spell them, none of a type lowering finds still open. */
function loweredIdentities(checker: LoweringChecker): IdentitySpelling {
  return memo(qualifiedByProgram, checker, () =>
    qualifiedIdentities(checker, (type) => unreachable(`A ${type.kind} type reached lowering.`)),
  );
}

const qualifiedByProgram = new WeakMap<LoweringChecker, IdentitySpelling>();

/**
 * Whether `type` names only declarations the std's modules make, and no `any` type, whose variants
 * are a program's own: then its table key means one type in every program over the same std.
 */
export function namesOnlyStd(checker: LoweringChecker, type: Type): boolean {
  const byKey = memo(onlyStdByProgram, checker, () => new Map<string, boolean>());
  return memo(byKey, checker.typeKeys.typeKey(type), () => {
    let onlyStd = true;
    const qualified = loweredIdentities(checker);
    const spelling: IdentitySpelling = {
      ...qualified,
      entity: (entity) => {
        onlyStd &&= checker.isStd(checker.moduleOf(entity.declaration));
        return qualified.entity(entity);
      },
      trait: (trait) => {
        onlyStd = false;
        return qualified.trait(trait);
      },
    };
    checker.typeKeys.keyWith(type, spelling, (part) => {
      onlyStd &&= namesOnlyStd(checker, part);
      return checker.keys.type(part);
    });
    return onlyStd;
  });
}

const onlyStdByProgram = new WeakMap<LoweringChecker, Map<string, boolean>>();
