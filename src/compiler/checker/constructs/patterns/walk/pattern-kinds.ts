/**
 * A head's contents are checked after its member or downcast is selected. Refutable leaves enter
 * their tests at this point so field access always follows the enclosing variant test (§11.3).
 */
import type { Handlers } from '../../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Pattern, PatternPart } from '../../../../syntax/patterns/index.ts';
import { cutShort } from '../../../../syntax/tree/node.ts';
import type { PatternTest } from '../../../surface/patterns/checked-tests.ts';
import { anyShape, guardShape } from '../exhaustiveness/shape-forms.ts';
import { takeArray } from './kinds/arrays.ts';
import { comparison, literal } from './kinds/comparisons.ts';
import { rangeLeaf } from './kinds/ranges.ts';
import { reference } from './kinds/references.ts';
import { takeStruct } from './kinds/struct-fields.ts';
import { takeVariantCall } from './kinds/variant-calls.ts';
import type { Leaf } from './outcomes/pattern-tests.ts';
import { type Refusing, refused } from './outcomes/refusals.ts';
import type { HeadReading } from './taking/covers.ts';
import type { ValuePart } from './taking/parts.ts';
import { byHead, type KindTake, shapedTake, takenWhole } from './taking/takes.ts';
import { takeApart } from './taking/taking.ts';

export interface KindWalk extends Refusing {
  /** A diagnostic refused this pattern for further coverage. */
  refused: boolean;
  readonly found: PatternTest[];
}
// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
/**
 * Each kind of pattern taken at its part, as tested, with what its head reads (taking/covers.ts):
 * what it takes, or what its head decides.
 */
export const patternHandlers: Handlers<
  KindWalk,
  Pattern | PatternPart,
  [ValuePart, HeadReading],
  KindTake
> = {
  WildcardPattern: (walk, node, part) => {
    walk.bind(node, part);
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
  // What it selects of a union or an `any` value comes first (selecting/selections.ts); reached
  // here, it matches every value of its part, as a type pattern naming the part's type does.
  AnyPattern: (walk, node, part) =>
    tested(walk, node, part, () => ({ tests: [], take: byHead(() => anyShape) })),
  RestPattern: (walk, node, part) => {
    walk.bind(node.target, part);
    return takenWhole(part);
  },
  NamePattern: (walk, node, part, head) => {
    // `a.` cut short, as code being typed leaves it, names nothing: the parser reported it.
    if (cutShort(node.path)) {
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
    walk.bind(item.alias ?? item.field, part);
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
  // A part in error was reported where it arose (a field's cycle, §5.2): comparing it decides
  // nothing, so the case covers nothing and the match reports no coverage, as for any refusal.
  const leaf = part.type.kind === 'error' ? 'refused' : check();
  if (leaf === 'refused') {
    walk.refused = true;
    return shapedTake(guardShape);
  }
  walk.found.push(...leaf.tests);
  return leaf.take;
}
