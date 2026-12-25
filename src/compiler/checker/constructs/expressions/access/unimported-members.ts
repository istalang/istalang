/**
 * The import that would give a receiver the member a call or a read names and found none of
 * (§13.1, §8.2), asked for its report alone (5214, 5013), so a reader is told what to write, not
 * only what is missing:
 *
 * - a function of that name another module of the program exports, taking the receiver as its
 *   `self`, a method for a call and a getter for a read: one declared apart from its type's module, which argument-dependent lookup doesn't
 *   reach, such as `testing`'s on an `Instance`;
 * - on a union, which has no module, a trait another module exports requiring a function of that
 *   name, which every member meets: visible, a call on the union goes through it to its members'
 *   functions (§8.2). One the members don't meet is never offered, imported already or not: the
 *   call's candidates are judged as a visible trait's are (`membersAmong`).
 *
 * Only what the calling module may import is offered (`inputs.mayImport`, the binder's rule), by a
 * path it can write, the module's own. A module the program
 * doesn't load can't be found, so the search is the program's modules, the first in their order
 * that gives one, which keeps the report the same from run to run.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { importPathOf } from '../../../../../foundation/language/names/import-paths.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import { directFunction } from '../../../../binder/function-names.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { MemberImport } from '../../../diagnostics/values.ts';
import { traitCallsThrough } from '../../../resolution/choosing/candidates.ts';
import { membersAmong } from '../../../resolution/choosing/members/member-meaning.ts';
import type { LookedUpReceiver } from '../../../resolution/choosing/members/receivers.ts';
import { typeText } from '../../../types/text/type-text.ts';

/**
 * The report of `member`, which `receiver` has none of, called (`methods`, 5214) or read as a field
 * is (`getters`, 5013), with the import that would give it one, if a module of the program has it.
 */
export function missingMember(
  { checker, module }: Pick<BodyContext, 'checker' | 'module'>,
  member: Identifier,
  reached: 'methods' | 'getters',
  receiver: LookedUpReceiver,
): Diagnostic<AnchoredSpan> {
  const name = member.text;
  const giving = importGivingMember(checker, module, { name, reached }, receiver);
  const report =
    reached === 'methods' ? checkerDiagnostics.noMember : checkerDiagnostics.unknownField;
  return report(member.span, typeText(receiver.type), name, giving);
}

/**
 * The import giving `receiver` the member `name` in `module`, called (`methods`) or read as a field
 * is (`getters`), if a module of the program has one.
 */
function importGivingMember(
  checker: CheckerContext,
  module: ModuleId,
  { name, reached }: { readonly name: string; readonly reached: 'methods' | 'getters' },
  receiver: LookedUpReceiver,
): MemberImport | undefined {
  const others = checker.inputs
    .modules()
    .filter(
      (other) =>
        other !== module &&
        importPathOf(other) !== undefined &&
        checker.inputs.mayImport(module, other),
    );
  for (const other of others) {
    const exported = checker.bindings.exportsOf(other);
    const functions = exported.get(name);
    if (
      functions?.kind === 'functions' &&
      membersAmong(checker, functions.overloads.map(directFunction), receiver)[reached].met.length >
        0
    ) {
      return { kind: 'function', module: other, name };
    }
    const through =
      reached === 'methods' ? traitCalling(checker, exported, name, receiver) : undefined;
    if (through !== undefined) {
      return { kind: 'trait', module: other, name: through };
    }
  }
  return undefined;
}

/** The name of the trait among `exported` through which a call of `name` on `receiver` would go. */
function traitCalling(
  checker: CheckerContext,
  exported: ReadonlyMap<string, Entity>,
  name: string,
  receiver: LookedUpReceiver,
): string | undefined {
  const wanted = { kind: 'named', name } as const;
  for (const [traitName, entity] of exported) {
    const trait = traitOf(entity);
    const calls =
      trait === undefined ? [] : traitCallsThrough(checker, [trait], wanted, receiver.type);
    // Only a trait the members meet: one they don't would be advised again once imported.
    if (membersAmong(checker, calls, receiver).methods.met.length > 0) {
      return traitName;
    }
  }
  return undefined;
}

/** The trait `entity` declares, if it declares one. */
function traitOf(entity: Entity): TraitDeclaration | undefined {
  return entity.kind === 'type' && entity.declaration.kind === 'TraitDeclaration'
    ? entity.declaration
    : undefined;
}
