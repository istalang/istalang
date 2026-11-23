/**
 * A head's contents are checked after its member or downcast is selected. Refutable leaves enter
 * their tests at this point so field access always follows the enclosing variant test (§11.3).
 */
import type { Handlers } from '../../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Pattern, PatternPart, WildcardPattern } from '../../../../syntax/patterns.ts';
import { isMissingName, lastName } from '../../../../syntax/tree/node.ts';
import type { PartBinding, PatternTest } from '../../../surface/checked-pattern.ts';
import { anyShape, guardShape } from '../exhaustiveness/shape-forms.ts';
import type { PatternHead } from './covers.ts';
import { takeArray } from './kinds/arrays.ts';
import { comparison, literal } from './kinds/comparisons.ts';
import { rangeLeaf } from './kinds/ranges.ts';
import { reference } from './kinds/references.ts';
import { takeStruct } from './kinds/struct-fields.ts';
import { takeVariantCall } from './kinds/variant-calls.ts';
import type { ValuePart } from './parts.ts';
import type { Leaf } from './pattern-tests.ts';
import { type Refusing, refused } from './refusals.ts';
import { byHead, type KindTake, shapedTake, takenWhole } from './takes.ts';
import { takeApart } from './taking.ts';

export interface KindWalk extends Refusing {
  /** A diagnostic refused this pattern for further coverage. */
  refused: boolean;
  readonly found: PatternTest[];
  /** A target's wildcards keep their values; a refutable case's wildcards bind nothing. */
  readonly unnamed: (Omit<PartBinding, 'name'> & { readonly name: WildcardPattern })[];
}
// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
/** Each kind of pattern taken at its part, as tested: what it takes, or what its head decides. */
export const patternHandlers: Handlers<
  KindWalk,
  Pattern | PatternPart,
  [ValuePart, PatternHead],
  KindTake
> = {
  WildcardPattern: (walk, node, part) => {
    if (!walk.refutable) {
      walk.unnamed.push({ name: node, ...part });
    }
    return takenWhole(part);
  },
  Missing: (_walk, _node, part) => takenWhole(part),
  Invalid: (_walk, _node, part) => takenWhole(part),
  OrPattern: (walk, node, part) => walk.take(node, part),
  ArrayPattern: (walk, node, part) =>
    walk.refutable
      ? takeArray(walk, { site: node, elements: node.elements }, part)
      : refused(walk, node, part),
  RangePattern: (walk, node, part) => tested(walk, node, part, () => rangeLeaf(walk, node, part)),
  // What it selects of a union or an `any` value comes first (selections.ts); reached here, it
  // matches every value of its part, as a type pattern naming the part's type does.
  AnyPattern: (walk, node, part) =>
    tested(walk, node, part, () => ({ tests: [], take: byHead(() => anyShape) })),
  RestPattern: (walk, node, part) => {
    if (node.target.kind === 'Identifier') {
      walk.bindings.push({ name: node.target, ...part });
    }
    return takenWhole(part);
  },
  NamePattern: (walk, node, part, head) => {
    // `a.` cut short, as code being typed leaves it, names nothing: the parser reported it.
    if (isMissingName(lastName(node.path))) {
      return shapedTake(guardShape);
    }
    return tested(walk, node, part, () => reference(walk, node, part, head));
  },
  LiteralPattern: (walk, node, part) => tested(walk, node, part, () => literal(walk, node, part)),
  ParenthesizedPattern: () => unreachable('Parenthesized patterns are unwrapped before dispatch.'),
  AsPattern: () => unreachable('An as-pattern is taken before dispatch.'),
  TuplePattern: (walk, node, part) =>
    takeApart(walk, { kind: 'tuple', elements: node.elements, span: node.span }, part),
  StructPattern: (walk, node, part, head) => takeStruct(walk, node, part, head.name),
  VariantCallPattern: (walk, node, part, head) =>
    walk.refutable
      ? takeVariantCall(walk, node, part, head.name?.binding?.entity)
      : refused(walk, node, part),
  NamedPatternArgument: (walk, item, part) => walk.take(item.pattern, part),
  OtherFieldsPattern: (_walk, _node, part) => takenWhole(part),
  BindFieldPattern: (walk, item, part) => {
    walk.bindings.push({ name: item.alias ?? item.field, ...part });
    return takenWhole(part);
  },
  NestedFieldPattern: (walk, item, part) => walk.take(item.pattern, part),
  CompareFieldPattern: (walk, item, part) =>
    tested(walk, item, part, () => comparison(walk, item, part)),
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/**
 * A construct that could fail to match: tested in a pattern that may fail, refused in a target.
 * One refused after a report refuses the pattern, testing nothing: a guard for exhaustiveness.
 */
function tested(
  walk: KindWalk,
  node: Pattern | PatternPart,
  part: ValuePart,
  check: () => Leaf | 'refused',
): KindTake {
  if (!walk.refutable) {
    return refused(walk, node, part);
  }
  const leaf = check();
  if (leaf === 'refused') {
    walk.refused = true;
    return shapedTake(guardShape);
  }
  walk.found.push(...leaf.tests);
  return leaf.take;
}
