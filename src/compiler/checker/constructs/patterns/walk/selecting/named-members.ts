/**
 * The members of a union a name written in a pattern selects (§11.3): a type, a variant or a
 * constant, as types/written/patterns/pattern-types.ts says, and with type arguments the instances
 * they give, a variant's those of its enum (`case Ok<Int, String>(v)`). members.ts applies it to a
 * pattern, reporting what selects several members where it must select one.
 */

import type { NamePattern } from '../../../../../syntax/patterns/index.ts';
import { isMissingName, lastName } from '../../../../../syntax/tree/node.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { comparisonOf } from '../../../../surface/body/equality-fit.ts';
import { areDisjoint } from '../../../../types/algebra/questions.ts';
import { numericDiagnostic } from '../../../../types/fitting/fit/numeric/diagnostics.ts';
import { sameNormalForm } from '../../../../types/identity/identity.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { mustHold } from '../../../../types/type/answers.ts';
import type { UnionType } from '../../../../types/type/index.ts';
import {
  namedSelection,
  selectionRefused,
} from '../../../../types/written/patterns/named-selection.ts';
import type { MemberCoverage } from '../../../../types/written/patterns/pattern-types.ts';
import { variantOwners } from '../../../../types/written/patterns/pattern-types.ts';
import type { HeadName } from '../taking/covers.ts';
import type { Reporting } from '../taking/taking.ts';

/** A referring name compares a constant, selects a type or variant, or names this whole union. */
export function referredMembers(
  walk: Reporting,
  node: NamePattern,
  head: HeadName | undefined,
  union: UnionType,
): MemberCoverage | 'refused' | undefined {
  const named = head?.binding?.type;
  if (
    isMissingName(lastName(node.path)) ||
    (named?.kind === 'type' && named.type.kind === 'union' && sameNormalForm(named.type, union))
  ) {
    return undefined;
  }
  return head?.binding?.entity.kind === 'variable'
    ? constantMembers(walk, head, union)
    : (namedMembers(walk, head, union) ?? 'refused');
}

/**
 * Compare with the constant's fitted member when it enters one. A reverse conversion, or a
 * conversion between unions, compares the whole subject. Unrelated types select no members.
 */
function constantMembers(
  walk: Reporting,
  name: HeadName,
  union: UnionType,
): MemberCoverage | 'refused' | undefined {
  const { checker, module } = walk.context;
  const constant = checker.constantNamed(module, name.identifier);
  if (constant === undefined) {
    return { members: [], undecided: [] };
  }
  const input = checker.producerOf(module, name.identifier, constant.type);
  const match = comparisonOf(checker, { type: union }, input);
  if (match !== undefined && 'problem' in match) {
    walk.report(
      numericDiagnostic(match.problem, name.identifier.span, match.producer.type, match.target),
    );
    return 'refused';
  }
  // An open union can admit the constant once its parameters are instantiated.
  if (
    match === undefined &&
    mustHold(areDisjoint(union, constant.type, checker.typeRules), 'fails')
  ) {
    return { members: [], undecided: [] };
  }
  const member = match?.side === 'right' ? match.fit.into?.member : undefined;
  return member === undefined ? undefined : { members: [member], undecided: [] };
}

/**
 * The members selected by a type or variant name, with type arguments selecting an instance;
 * undefined after a report, or for a name naming nothing, reported where it was written. A type's
 * name sharing a member enum's variant's (`case Shared` where the prelude declares the type) is
 * qualified instead (§5.3).
 */
export function namedMembers(
  walk: Reporting,
  head: HeadName | undefined,
  union: UnionType,
): MemberCoverage | undefined {
  const { context } = walk;
  if (head?.binding === undefined) {
    return undefined;
  }
  const { binding: resolved, written, identifier: name } = head;
  const { entity } = resolved;
  const { members } = union;
  const selecting = namedSelection(context.checker, resolved, union);
  const named = selecting.candidates();
  const owners = entity.kind === 'type' ? variantOwners(context.checker, members, name.text) : [];
  if (named.members.length === 0 && owners.length > 0) {
    const texts = owners.map(typeText);
    const qualified = `qualify it, as in '${texts[0]}.${name.text}'`;
    walk.report(checkerDiagnostics.severalMembers(written.span, typeText(union), texts, qualified));
    return undefined;
  }
  const given =
    written.typeArguments.length === 0
      ? undefined
      : written.typeArguments.map((argument) => context.resolveType(argument));
  const selection = selecting.withArguments(given);
  if (selection === undefined || selection.kind === 'members') {
    return selection;
  }
  const at = { span: written.span, name: name.text, given: given?.length ?? 0 };
  walk.report(selectionRefused(selection, at));
  return undefined;
}
