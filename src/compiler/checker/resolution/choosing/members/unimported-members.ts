/**
 * The import that would give a receiver the member a call names and found none of (§13.1, §8.2),
 * asked for that call's report alone (5214), so a reader is told what to write, not only what is
 * missing:
 *
 * - a function of that name another module of the program exports, taking the receiver as its
 *   `self`: one declared apart from its type's module, which argument-dependent lookup doesn't
 *   reach, such as `testing`'s on an `Instance`;
 * - on a union, which has no module, a trait another module exports requiring a function of that
 *   name: visible, a call on the union goes through it to its members' functions (§8.2). Whether
 *   the members meet it is judged once it is imported, as it is for a visible one.
 *
 * Only what the calling module may import is offered: never another package's internal module, nor
 * `testing` or a test module to a module that is no test (§13.1, §18). A module the program
 * doesn't load can't be found, so the search is the program's modules, the first in their order
 * that gives one, which keeps the report the same from run to run.
 */

import { languageModules } from '../../../../../foundation/language/well-known/index.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import { directFunction } from '../../../../binder/function-names.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { inOnePackage, isInternalModule } from '../../../../program/modules.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { MemberImport } from '../../../diagnostics/values.ts';
import { traitCallsThrough } from '../candidates.ts';
import { methodsAmong } from './member-meaning.ts';
import type { LookedUpReceiver } from './receivers.ts';

/** The import giving `receiver` a method `name` in `module`, if a module of the program has one. */
export function importGivingMethod(
  checker: CheckerContext,
  module: ModuleId,
  name: string,
  receiver: LookedUpReceiver,
): MemberImport | undefined {
  const wanted = { kind: 'named', name } as const;
  const others = checker.inputs
    .modules()
    .filter((other) => other !== module && mayImport(checker, module, other));
  for (const other of others) {
    const exported = checker.bindings.exportsOf(other);
    const functions = exported.get(name);
    if (
      functions?.kind === 'functions' &&
      methodsAmong(checker, functions.overloads.map(directFunction), receiver).met.length > 0
    ) {
      return { kind: 'function', module: other, name };
    }
    for (const [traitName, entity] of exported) {
      const trait = traitOf(entity);
      if (
        trait !== undefined &&
        traitCallsThrough(checker, [trait], wanted, receiver.type).length > 0
      ) {
        return { kind: 'trait', module: other, name: traitName };
      }
    }
  }
  return undefined;
}

/** Whether `reader` may import `imported` (the banner). */
function mayImport(checker: CheckerContext, reader: ModuleId, imported: ModuleId): boolean {
  const { inputs } = checker;
  const forTests =
    imported === inputs.role(languageModules.testing) || inputs.isTestModule(imported);
  return (
    (!forTests || inputs.isTestModule(reader)) &&
    (!isInternalModule(imported) || inOnePackage(reader, imported))
  );
}

/** The trait `entity` declares, if it declares one. */
function traitOf(entity: Entity): TraitDeclaration | undefined {
  return entity.kind === 'type' && entity.declaration.kind === 'TraitDeclaration'
    ? entity.declaration
    : undefined;
}
