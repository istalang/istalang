/**
 * Which unions cross as JSON (§17.4): an optional, through the json module's codecs of `T?`, which
 * write `T`'s JSON or `null`, and a union of literals, by its derived form, each literal's JSON
 * saying which it is. Any other union would need a tag of its own on each member, and how codecs
 * read an untagged member is left open until codecs move into the language (§21), so it has none.
 * json-forms.ts derives a literal union's form here; what writes a union's member by hand (the
 * constant export, whose functions no codec writes) asks `tellsMembersApart`.
 */

import type { DerivedForm } from '../../surface/declared/json-form.ts';
import { optionalInner, sameNormalForm } from '../../types/identity/identity.ts';
import type { LiteralType, Type, UnionType } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';

/** Whether a value of `union` says in its JSON which member it is. */
export function tellsMembersApart(union: Type): boolean {
  const inner = optionalInner(union);
  if (inner !== undefined) {
    return inner.kind !== 'union' || tellsMembersApart(inner);
  }
  return union.kind === 'union' && literalsForm(union) !== undefined;
}

/** The form of `union` when its members are literals, grouped by base; undefined otherwise. */
export function literalsForm(union: UnionType): DerivedForm | undefined {
  const literals = union.members.filter((member) => member.kind === 'literal');
  if (literals.length < union.members.length) {
    return undefined;
  }
  const groups: { base: Type; literals: LiteralType[] }[] = [];
  for (const literal of literals) {
    const base = baseOf(literal);
    const group = groups.find((each) => sameNormalForm(each.base, base));
    if (group === undefined) {
      groups.push({ base, literals: [literal] });
    } else {
      group.literals.push(literal);
    }
  }
  return { kind: 'literals', type: union, groups };
}
