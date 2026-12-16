/**
 * The names a Definition gives what it lowers: qualified by the declaring module's canonical name
 * (its `ModuleId`), so traces and messages depend neither on where a module's file lives nor
 * on where the toolchain runs (docs/arch/definition.md, "Types and locations").
 *
 * - Names are labels for traces, identifying nothing: a declared type's entry is named by its
 *   declaration, with its type arguments beside it, and a function instance's name spells its type
 *   arguments by their table keys (instances/index.ts); definition.md, "Names", has the rule.
 * - A type's table key is its key (types/identity/type-keys/index.ts) with each identity spelled by
 *   its qualified name in place of a number, from the same structural walk: canonical, injective
 *   over keys, and a function of the type alone, never of an alias it was written through or of
 *   what else the program declares (§4.6), so it is persisted. A union orders its variants by their
 *   members' table keys and names each by one, and an entry a declaration doesn't name is named by
 *   its own (type-table/index.ts).
 * - Extern keys spell types their own way, stored (extern-keys.ts).
 * - Whether a type names only the std's declarations is read off the same walk, so a type spelled
 *   alike in two programs over one std is one type in both (std/std-lowering.ts).
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { qualifiedNameOf, qualifiedTraitNameOf } from '../../../checker/surface/qualified-names.ts';
import type { IdentitySpelling } from '../../../checker/types/identity/type-keys/structure.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { isTrait } from '../../../checker/types/type/traits/trait.ts';
import type { LoweringChecker } from '../../declared-types.ts';

/** `type`'s table key (the banner), computed once per key of each program. */
export function tableKey(checker: LoweringChecker, type: Type): string {
  const byKey = memo(tableKeysByProgram, checker, () => new Map<string, string>());
  return memo(byKey, checker.typeKeys.typeKey(type), () =>
    checker.typeKeys.keyWith(type, qualifiedIdentities(checker), (part) => tableKey(checker, part)),
  );
}

/** Each program's table key of each type key. */
const tableKeysByProgram = new WeakMap<LoweringChecker, Map<string, string>>();

/** Identities spelled by their declarations' qualified names, as table keys spell them. */
function qualifiedIdentities(checker: LoweringChecker): IdentitySpelling {
  return memo(qualifiedByProgram, checker, () => ({
    entity: (entity) => qualifiedNameOf(checker, entity.declaration),
    trait: (trait) => qualifiedTraitNameOf(checker, trait),
    parameter: (type) =>
      isTrait(type.declaration)
        ? `'${qualifiedTraitNameOf(checker, type.declaration)}`
        : unreachable("A type parameter other than a constraint's `Self` reached lowering."),
    variable: () => unreachable('An inference variable reached lowering.'),
    unreduced: (type) => unreachable(`A ${type.kind} type reached lowering.`),
  }));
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
    const qualified = qualifiedIdentities(checker);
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
      return tableKey(checker, part);
    });
    return onlyStd;
  });
}

const onlyStdByProgram = new WeakMap<LoweringChecker, Map<string, boolean>>();
