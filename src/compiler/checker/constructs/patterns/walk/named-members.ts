/**
 * The members of a union a name written in a pattern selects (§11.3): a type, a variant or a
 * constant, as types/written/pattern-types.ts says, and with type arguments the instances they
 * give, a variant's those of its enum (`case Ok<Int, String>(v)`). members.ts applies it to a
 * pattern, reporting what selects several members where it must select one.
 */

import type { NamePattern } from '../../../../syntax/patterns.ts';
import { lastName } from '../../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type, UnionType } from '../../../types/type/index.ts';
import { baseOf } from '../../../types/type/primitives.ts';
import {
  membersNamed,
  namedSelection,
  selectionRefused,
  variantOwners,
} from '../../../types/written/pattern-types.ts';

/**
 * The members a pattern naming a type, variant or constant selects (types/written/pattern-types.ts
 * `membersNamed`), a constant those of its base, and with type arguments the instance they give;
 * undefined after a report, or for a name naming nothing, reported where it was written. A type's
 * name sharing a member enum's variant's (`case Shared` where the prelude declares the type) is
 * qualified instead (§5.3).
 */
export function namedMembers(
  context: BodyContext,
  written: WrittenName,
  union: UnionType,
): readonly Type[] | undefined {
  const name = lastName(written.path);
  const entity = context.entityOf(name);
  if (entity === undefined) {
    return undefined;
  }
  const { members } = union;
  if (entity.kind === 'variable') {
    const type = context.checker.constantNamed(context.module, name)?.type;
    return type === undefined
      ? []
      : members.filter((member) => sameNormalForm(member, baseOf(type)));
  }
  const named = membersNamed(context.checker, entity, members);
  const owners = entity.kind === 'type' ? variantOwners(context.checker, members, name.text) : [];
  if (named.length === 0 && owners.length > 0) {
    const texts = owners.map(typeText);
    const qualified = `qualify it, as in '${texts[0]}.${name.text}'`;
    context.report(
      checkerDiagnostics.severalMembers(written.span, typeText(union), texts, qualified),
    );
    return undefined;
  }
  const given =
    written.typeArguments.length === 0
      ? undefined
      : written.typeArguments.map((argument) => context.resolveType(argument));
  const selection = namedSelection(context.checker, entity, given, union);
  if (selection === undefined || selection.kind === 'members') {
    return selection?.members;
  }
  const at = { span: written.span, name: name.text, given: given?.length ?? 0 };
  context.report(selectionRefused(selection, at));
  return undefined;
}

/** A name a pattern writes, with the type arguments written after it. */
interface WrittenName {
  readonly path: NamePattern['path'];
  readonly typeArguments: readonly TypeNode[];
  readonly span: NamePattern['span'];
}
