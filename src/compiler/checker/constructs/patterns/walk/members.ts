/**
 * The members of a union a pattern selects (§11.3): against a union, every pattern that could fail
 * to match tests which member the value is, then matches the rest of itself against that member's
 * value, as a downcast does on an `any` value (walk/kinds/downcasts.ts). What a name, a literal or
 * a pattern's kind selects is types/written/pattern-types.ts's rule, which completion reads too;
 * this module applies it to a written pattern and reports what goes wrong.
 *
 * - A type pattern, or a literal selecting its own literal member or `None`, says all there is to
 *   match. Any other pattern takes one member's value apart, so it must select exactly one.
 * - A pattern selecting no member never matches, a case its union rules out (§11.3). One selecting
 *   several where it must name one is refused: a variant several member enums declare is qualified,
 *   a generic type several members instantiate, or a variant of one, is given its type arguments,
 *   written in full, since the member names them all (`case Box<Int>{value}`,
 *   `case Ok<Int, String>(v)`, named-members.ts), and several shapes having the fields are named
 *   through their aliases (`case Point as p`). A type's name a member enum's variant shares is
 *   qualified too.
 * - What binds the selection is what earlier cases left of the part, met with the members selected
 *   (Rule 14.4), through the alias the pattern names when that is all of them.
 */

import type { Pattern, PatternPart } from '../../../../syntax/patterns.ts';
import { isMissingName, lastName } from '../../../../syntax/tree/node.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { PatternTest } from '../../../surface/checked-pattern.ts';
import { unionOf } from '../../../types/algebra/index.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type, UnionType } from '../../../types/type/index.ts';
import { intType, isLiteralOrNone } from '../../../types/type/primitives.ts';
import {
  kindMembers,
  literalMembers,
  type MemberCoverage,
  membersOfType,
} from '../../../types/written/pattern-types.ts';
import type { PatternHead } from './covers.ts';
import { rangeHolds } from './kinds/ranges.ts';
import { namedMembers } from './named-members.ts';
import { narrowedTo, partWithin, type ValuePart } from './parts.ts';
import type { Selection } from './pattern-tests.ts';
import type { Reporting } from './taking.ts';

/**
 * The member `node` selects of `part`, a part whose own type is `union`; undefined after a report.
 * A type pattern, or a literal selecting its own literal member or `None`, says all there is to
 * match; a type pattern naming a literals' base selects every such member, and binds their union,
 * as far as earlier cases left them.
 */
export function memberTaken(
  walk: Reporting,
  head: PatternHead,
  part: ValuePart,
  union: UnionType,
): Selection | 'ruledOut' | 'refused' | undefined {
  const { node } = head;
  const { context } = walk;
  const rules = context.checker.typeRules;
  const named = head.name?.binding?.type;
  const isTypePattern = headIsType(head);
  const choice = candidates(walk, head, union);
  if (choice === undefined || choice === 'refused') {
    return choice;
  }
  const { members, undecided } = choice;
  if (members.length === 0) {
    return 'ruledOut';
  }
  if (!(isTypePattern || node.kind === 'RangePattern') && members.length > 1) {
    const texts = members.map(typeText);
    const how = variantTelling(head, members) ?? telling(node, texts);
    walk.report(checkerDiagnostics.severalMembers(node.span, typeText(union), texts, how));
    return 'refused';
  }
  const selected = isTypePattern ? [...members, ...undecided] : members;
  const test: PatternTest = { kind: 'member', path: part.path, union, members: selected };
  const [only] = selected;
  if (only === undefined || selected.length > 1) {
    const selects = unionOf(selected, rules);
    const left = narrowedTo(part, selects, rules);
    return {
      test,
      part:
        node.kind === 'NamePattern' &&
        named?.kind === 'type' &&
        sameNormalForm(named.type, left.type)
          ? { ...left, type: named.type }
          : left,
      selects,
      decided: true,
    };
  }
  return {
    test,
    part: isLiteralOrNone(only)
      ? narrowedTo(part, only, rules)
      : partWithin(part, only, [...part.path, { kind: 'member', union, member: only }], rules),
    selects: only,
    decided: isTypePattern || isLiteralOrNone(only),
  };
}

/** A type pattern can select several members and keeps slices decided only at instantiation. */
function headIsType({ node, name }: PatternHead): boolean {
  return (
    node.kind === 'AnyPattern' ||
    (node.kind === 'NamePattern' &&
      name?.binding !== undefined &&
      name.binding.type.kind !== 'none')
  );
}

/**
 * How a pattern matching the members `texts` names one: a variant qualified by its enum, a shape
 * through its alias, any other member by its type.
 */
function telling(node: Pattern | PatternPart, texts: readonly string[]): string {
  const [first = 'T'] = texts;
  switch (node.kind) {
    case 'NamePattern':
      return `qualify it, as in '${first}.${lastName(node.path).text}'`;
    case 'StructPattern':
      return node.type === undefined
        ? "name the member through its alias, as in 'case Point as p'"
        : `give its type arguments, as in 'case ${first}{…}'`;
    case 'TuplePattern':
      // A tuple pattern selects every tuple member of its size, a written tuple type too (B146).
      return "name the member through its alias, as in 'case Pair as p'";
    default:
      return `name the one it takes apart, as in 'case ${first} as x'`;
  }
}

/**
 * How a call pattern names one of the enum `members` declaring its variant: qualified by its enum
 * among several enums, else with the type arguments of one instance; undefined for any other
 * pattern.
 */
function variantTelling({ node, name }: PatternHead, members: readonly Type[]): string | undefined {
  if (node.kind !== 'VariantCallPattern') {
    return undefined;
  }
  const variant = name?.identifier;
  const entity = name?.binding?.entity;
  const [first] = members;
  if ((entity?.kind !== 'variant' && entity?.kind !== 'variants') || first?.kind !== 'nominal') {
    return undefined;
  }
  const { declaration } = first.entity;
  return members.every(
    (member) => member.kind === 'nominal' && member.entity.declaration === declaration,
  )
    ? `give its type arguments, as in 'case ${variant?.text}<${first.arguments.map(typeText).join(', ')}>(…)'`
    : `qualify it, as in 'case ${declaration.name.text}.${variant?.text}(…)'`;
}

/** The members `node` may select, as its kind says; undefined for a name naming nothing. */
function candidates(
  walk: Reporting,
  head: PatternHead,
  union: UnionType,
): MemberCoverage | 'refused' | undefined {
  const { node } = head;
  const { context } = walk;
  const { members } = union;
  const rules = context.checker.typeRules;
  let selected: readonly Type[];
  switch (node.kind) {
    case 'LiteralPattern': {
      const literal = head.at(union)?.covers;
      selected = literal === undefined ? [] : literalMembers(members, literal, rules);
      break;
    }
    case 'RangePattern':
      selected = membersOfType(rules, intType, members).members.filter(
        (member) =>
          member.kind !== 'literal' ||
          (typeof member.value === 'bigint' && rangeHolds(node, member.value)),
      );
      break;
    case 'TuplePattern':
      selected = kindMembers(
        context.checker,
        { kind: 'tuple', count: node.elements.length },
        members,
      );
      break;
    case 'ArrayPattern':
      selected = kindMembers(context.checker, { kind: 'array' }, members);
      break;
    case 'AnyPattern': {
      const covered = head.at(union)?.covers;
      return covered === undefined ? undefined : membersOfType(rules, covered, members);
    }
    case 'NamePattern': {
      const named = head.name?.binding?.type;
      if (
        isMissingName(lastName(node.path)) ||
        (named?.kind === 'type' && named.type.kind === 'union' && sameNormalForm(named.type, union))
      ) {
        return undefined;
      }
      return namedMembers(walk, head.name, union) ?? 'refused';
    }
    case 'VariantCallPattern':
      return namedMembers(walk, head.name, union) ?? 'refused';
    case 'StructPattern': {
      if (node.type !== undefined) {
        return namedMembers(walk, head.name, union) ?? 'refused';
      }
      const fields = node.fields.flatMap((item) =>
        item.kind === 'Invalid' ? [] : [item.field.text],
      );
      selected = kindMembers(context.checker, { kind: 'shape', fields }, members);
      break;
    }
    default:
      return undefined;
  }
  return { members: selected, undecided: [] };
}
