/**
 * The members of a union a name written in a pattern selects (§11.3): a type, a variant or a
 * constant, as types/written/pattern-types.ts says, and with type arguments the instances they
 * give, a variant's those of its enum (`case Ok<Int, String>(v)`). members.ts applies it to a
 * pattern, reporting what selects several members where it must select one.
 */

import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { UnionType } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/primitives.ts';
import { namedSelection, selectionRefused } from '../../../types/written/named-selection.ts';
import type { MemberCoverage } from '../../../types/written/pattern-types.ts';
import { variantOwners } from '../../../types/written/pattern-types.ts';
import type { HeadName } from './covers.ts';
import type { Reporting } from './taking.ts';

/**
 * The members a pattern naming a type, variant or constant selects (types/written/pattern-types.ts
 * `membersNamed`), a constant those of its base, and with type arguments the instance they give;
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
  if (entity.kind === 'variable') {
    const type = context.checker.constantNamed(context.module, name)?.type;
    return {
      members:
        type === undefined ? [] : members.filter((member) => sameNormalForm(member, baseOf(type))),
      undecided: [],
    };
  }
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
