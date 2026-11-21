/**
 * The one walk over a pattern (§11.3, §4.5): what it binds, the tests a value must pass to match
 * it, and its shape for exhaustiveness. Every pattern is walked here: a declaration's or loop's
 * targets, a `match` case's and an `is`'s.
 *
 * - The walk owns the structure every use shares: names and `_`, `as`, tuples, struct patterns
 *   (walk/kinds/struct-fields.ts), arrays, call patterns' arguments (walk/kinds/variant-calls.ts),
 *   or-patterns, and the parts each reaches (parts.ts). A tuple or struct is taken apart
 *   as an assignment's target is (taking.ts). What could fail to match (a literal, a comparison,
 *   a referring name, a variant, an array's length, a range) is checked by its own kind (kinds/)
 *   in a `match` case or `is`, and refused in a target, which must always match (refusals.ts).
 * - A target's `_` holds its part (§4.5, §16): a binding with no name. A case's binds nothing.
 * - A bare name binds when the binder made it a variable, as it does for every bare name of a
 *   target and for a camelCase one in a case (§11.3); otherwise it refers.
 * - Tests come out in the order lowering runs them: a variant is tested before its fields are read.
 * - An or-pattern walks each alternative on its own, into one `or` test. Its alternatives bind the
 *   first's variables (binder), so a binding is named by its variable's declaring name, and the
 *   alternatives must agree on the names and their types (walk/kinds/alternatives.ts). An
 *   alternative its part's type rules out (a `never` test, §11.3) is left out; with none left, the
 *   pattern never matches.
 * - What a pattern selects of its part comes first (selections.ts): a downcast of an `any`
 *   value, or the members of a union's. Type arguments are written only there, on a union's
 *   members, and in a parameter's own pattern, whose head names the parameter's type (§6.1,
 *   `typed`).
 * - Each pattern and part walks to what it takes (takes.ts), from which what it surely matches and
 *   its shape for exhaustiveness are both read. It acts as a guard for exhaustiveness where it
 *   compares by more than `==` against a literal or variant, tests one field twice, or is a range
 *   (§11.3).
 * - What tools read of a pattern being written is recorded as the walk takes it (../matching.ts):
 *   the type each pattern and part is matched against, and the fields a struct or call pattern
 *   names, so no tool walks a pattern again.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type {
  NamePattern,
  OrPattern,
  Pattern,
  PatternPart,
  StructPattern,
  WildcardPattern,
} from '../../../../syntax/patterns.ts';
import { unparenthesizedPattern } from '../../../../syntax/patterns.ts';
import { type Identifier, isMissingName, lastName } from '../../../../syntax/tree/node.ts';
import { type AnchoredSpan, spanAcross } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import {
  cantMatch,
  neverTest,
  type PartBinding,
  type PatternTest,
  type TargetBinding,
} from '../../../surface/checked-pattern.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import {
  anyShape,
  type CaseShape,
  nothingShape,
  type Shape,
} from '../exhaustiveness/exhaustiveness.ts';
import { coverOf } from './covers.ts';
import { partSelected, sameNames } from './kinds/alternatives.ts';
import { takeArray } from './kinds/arrays.ts';
import { comparison, literal } from './kinds/comparisons.ts';
import { rangeLeaf } from './kinds/ranges.ts';
import { reference } from './kinds/references.ts';
import { takeStruct } from './kinds/struct-fields.ts';
import { takeVariantCall } from './kinds/variant-calls.ts';
import { narrowedTo, ownTypeOf, testedPart, type ValuePart } from './parts.ts';
import type { Leaf, Selection } from './pattern-tests.ts';
import { bindAt, type Refusing, refused, refusedBraces, refusedCall } from './refusals.ts';
import { refuseTypeArguments, selectionOf } from './selections.ts';
import { coversOf, reachOf, rowOf, shapedTake, surelyOf, type Take, typedTake } from './takes.ts';
import { takeApart, takeTargets } from './taking.ts';

/**
 * A pattern as walked, and what of its value it surely matches: values of `surely` pass every test
 * it makes, so a case taking them leaves the rest to later cases (Rule 14.4). For exhaustiveness,
 * the values that may reach it and those it surely covers, as its take says (takes.ts).
 */
export interface WalkedPattern extends CaseShape {
  readonly tests: readonly PatternTest[];
  readonly bindings: readonly PartBinding[];
  readonly surely: Type;
  /**
   * Whether it takes any value of any type: `_`, or a name it binds, through `as` too; or a pattern
   * refused after a report, taken as anything so its one mistake is reported once.
   */
  readonly takesAnything: boolean;
  /**
   * Whether a part of it was refused after a report: an error its walk reported, or a selection or
   * construct refused for one reported where it was checked. Its case covers nothing, and
   * neither the `match` reports what its cases leave nor an `is` its decided value, so the one
   * mistake is reported once.
   */
  readonly refused: boolean;
}

/** Walks `pattern`, a `match` case's or an `is`'s, which may fail to match, over a value of `part`. */
export function walkPattern(
  context: BodyContext,
  pattern: Pattern,
  part: ValuePart,
): WalkedPattern {
  const walk = newWalk(context, true, { site: pattern, typed: undefined });
  // Which values a pattern takes is chosen by its subject's type now (Rule 2).
  const subject = { ...part, type: context.scopes.choosing(part.type, pattern) };
  const { take, anything } = takeMatched(walk, pattern, subject);
  const rules = context.checker.typeRules;
  const own = ownTypeOf(subject);
  return {
    tests: walk.found,
    bindings: walk.bindings,
    reaches: reachOf(rules, own, take),
    covers: coversOf(rules, own, take),
    surely: surelyOf(rules, take, { own, left: subject.type }),
    takesAnything: anything === true,
    refused: walk.refused,
  };
}

/**
 * The names a declaration's or loop's `targets` bind in a value of `type`, each with its part
 * (§4.5), the construct they belong to being the `site` a choice made on it names. A target
 * refuses whatever could fail to match before taking it apart (`refused`), so its parts are fields
 * and tuple elements only. `typed` is a struct pattern among them whose written type is the
 * value's own, a parameter's (§6.1), so its type arguments are that type's.
 */
export function walkTargets(
  context: BodyContext,
  targets: readonly Pattern[],
  type: Type,
  at: Pick<Walk, 'site' | 'typed'>,
): readonly TargetBinding[] {
  const walk = newWalk(context, false, at);
  takeTargets(walk, targets, { type, path: [] }, spanOf(targets));
  return [...walk.bindings, ...walk.unnamed].map(({ path, ...binding }) => ({
    ...binding,
    path: path.map((step) =>
      typeof step === 'number' || step.kind === 'field' || step.kind === 'fieldRest'
        ? step
        : unreachable('A target took an array apart, or tested a member.'),
    ),
  }));
}

/** A pattern's walk: what it found so far. */
interface Walk extends Refusing {
  /** Whether it was refused (`WalkedPattern.refused`): an error it reported through `report`. */
  refused: boolean;
  /** The struct pattern whose written type arguments are its value's type's (`walkTargets`). */
  readonly typed: StructPattern | undefined;
  readonly found: PatternTest[];
  readonly bindings: PartBinding[];
  /** A target's `_`s, each holding its part (§4.5); a pattern that may fail holds none. */
  readonly unnamed: (Omit<PartBinding, 'name'> & { readonly name: WildcardPattern })[];
}

/**
 * A pattern or part as walked: what it takes (takes.ts), the part it matched at, and the test
 * selecting it, if it selected what its part is.
 */
interface Matched {
  readonly take: Take;
  readonly part: ValuePart;
  readonly selected?: PatternTest | undefined;
  /** Whether it takes any value of any type (`WalkedPattern.takesAnything`). */
  readonly anything?: true;
}

function newWalk(context: BodyContext, refutable: boolean, at: Pick<Walk, 'site' | 'typed'>): Walk {
  const walk: Walk = {
    ...at,
    context,
    refutable,
    found: [],
    bindings: [],
    refused: false,
    unnamed: [],
    report: (diagnostic) => {
      walk.refused ||= isError(diagnostic);
      context.report(diagnostic);
    },
    take: (node, part) =>
      rowOf(context.checker.typeRules, ownTypeOf(part), takeMatched(walk, node, part).take),
  };
  return walk;
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const patternHandlers: Handlers<Walk, Pattern | PatternPart, [ValuePart], Shape | undefined> = {
  WildcardPattern: (walk, node, part) => {
    if (!walk.refutable) {
      walk.unnamed.push({ name: node, ...part });
    }
    return anyShape;
  },
  Missing: () => anyShape,
  Invalid: () => anyShape,
  OrPattern: (walk, node, part) => walk.take(node, part),
  ArrayPattern: (walk, node, part) =>
    walk.refutable
      ? takeArray(walk, { site: node, elements: node.elements }, part)
      : refused(walk, node, part),
  RangePattern: (walk, node, part) => tested(walk, node, part, () => rangeLeaf(walk, node, part)),
  // What it selects of a union or an `any` value comes first (selections.ts); reached here, it
  // matches every value of its part, as a type pattern naming the part's type does.
  AnyPattern: (walk, node, part) =>
    tested(walk, node, part, () => ({ tests: [], shape: anyShape })),
  RestPattern: (walk, node, part) => {
    if (node.target.kind === 'Identifier') {
      walk.bindings.push({ name: node.target, ...part });
    }
    return anyShape;
  },
  NamePattern: (walk, node, part) => {
    // `a.` cut short, as code being typed leaves it, names nothing: the parser reported it.
    if (isMissingName(lastName(node.path))) {
      return;
    }
    return tested(walk, node, part, () => reference(walk, node, part));
  },
  LiteralPattern: (walk, node, part) => tested(walk, node, part, () => literal(walk, node, part)),
  ParenthesizedPattern: () => unreachable('Parenthesized patterns are unwrapped before dispatch.'),
  AsPattern: () => unreachable('An as-pattern is taken before dispatch.'),
  TuplePattern: (walk, node, part) =>
    takeApart(walk, { kind: 'tuple', elements: node.elements, span: node.span }, part),
  StructPattern: (walk, node, part) => takeStruct(walk, node, part),
  VariantCallPattern: (walk, node, part) =>
    walk.refutable ? takeVariantCall(walk, node, part) : refused(walk, node, part),
  NamedPatternArgument: (walk, item, part) => walk.take(item.pattern, part),
  OtherFieldsPattern: () => anyShape,
  BindFieldPattern: (walk, item, part) => {
    walk.bindings.push({ name: item.alias ?? item.field, ...part });
    return anyShape;
  },
  NestedFieldPattern: (walk, item, part) => walk.take(item.pattern, part),
  CompareFieldPattern: (walk, item, part) =>
    tested(walk, item, part, () => comparison(walk, item, part)),
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/**
 * `node` matched at `part`: an or-pattern's alternatives each on its own, a name binding the part
 * and an as-pattern's inner pattern, each binding what earlier cases left of it (Rule 14.4), a call
 * pattern naming no variant, or braces after a variant's name, refused before anything else is
 * asked of them (`refusedCall`, `refusedBraces`), any other pattern as `takeSelecting` takes it.
 */
function takeMatched(walk: Walk, written: Pattern | PatternPart, part: ValuePart): Matched {
  const node =
    written.kind === 'ParenthesizedPattern' ? unparenthesizedPattern(written.pattern) : written;
  walk.context.patterns.recordMatched(node, ownTypeOf(part));
  switch (node.kind) {
    case 'OrPattern':
      return takeAlternatives(walk, node, part);
    case 'AsPattern': {
      const matched = takeMatched(walk, node.pattern, part);
      walk.bindings.push({ name: node.name, ...matched.part });
      return matched;
    }
    case 'NamePattern':
      if (binds(walk, node)) {
        const [name] = node.path;
        walk.bindings.push({ name, ...part });
        return { take: typedTake(ownTypeOf(part)), part, anything: true };
      }
      break;
    case 'WildcardPattern':
      return { ...takeSelecting(walk, node, part), anything: true };
    default:
      break;
  }
  const asTested = testedPart(part);
  const refusal = refusedCall(walk, node, asTested) ?? refusedBraces(walk, node, asTested);
  return refusal === undefined
    ? takeSelecting(walk, node, part)
    : { take: shapedTake(refusal.shape), part: refusal.part };
}

/**
 * `node`, no or-pattern, as-pattern or binding name, matched at `part`, what it selects of the part
 * first (selections.ts), each judged against the part's own type and taken apart past it. A part
 * already in error, or a selection refused, was reported where it arose; it takes anything, for
 * exhaustiveness, and a refused one still binds its names, at the error type (`bindAt`). A part of
 * type `Never` has no value (§4.1), so the pattern never runs: it takes anything and binds its
 * names at `Never`, testing and reporting nothing (resolution/calls/stopped-operations.ts).
 */
function takeSelecting(walk: Walk, node: Pattern | PatternPart, part: ValuePart): Matched {
  const asTested = testedPart(part);
  if (isPrimitive(asTested.type, 'Never')) {
    bindAt(walk, node, asTested, neverType);
    return { take: shapedTake(anyShape), part };
  }
  const selection = walk.refutable ? selectionOf(walk, node, part) : undefined;
  if (selection === 'refused') {
    bindAt(walk, node, asTested, errorType);
    // A refused selection was a mistake, reported once: it takes anything, covering nothing.
    walk.refused = true;
    const none = { type: errorType, path: part.path };
    return { take: shapedTake(undefined), part: none, anything: true };
  }

  if (selection === undefined) {
    refuseUnwritten(walk, node);
    return takeRest(walk, node, part);
  }
  return selection === 'ruledOut'
    ? takeRuledOut(walk, node, part)
    : takeSelected(walk, node, selection);
}

/** Refuses type arguments `node` gives, unless they write its value's own type (`typed`). */
function refuseUnwritten(walk: Walk, node: Pattern | PatternPart): void {
  if (node !== walk.typed) {
    refuseTypeArguments(walk, node);
  }
}

/**
 * `node` past what it selected: the selection's test, then the rest of it against the selection,
 * unless the selection says all there is to match, taking the type it selects.
 */
function takeSelected(walk: Walk, node: Pattern | PatternPart, selection: Selection): Matched {
  if (selection.test.kind !== 'member') {
    refuseTypeArguments(walk, node);
  }
  walk.found.push(selection.test);
  const { part, selects } = selection;
  if (selection.decided) {
    return { take: typedTake(selects), part, selected: selection.test };
  }
  const rest = takeRest(walk, node, part);
  return {
    take: { kind: 'selected', type: selects, inner: rest.take },
    part: rest.part,
    selected: selection.test,
  };
}

/**
 * `node` taken apart at `part`, as tested against its own type, by its kind's handler: what it
 * leaves to what binds it, and what it takes: all of the part where it made no test, a literal's
 * value where it compared with one, else what its shape says.
 */
function takeRest(walk: Walk, node: Pattern | PatternPart, part: ValuePart): Matched {
  const rules = walk.context.checker.typeRules;
  const before = walk.found.length;
  const shape = handlerOf(patternHandlers, node)(walk, node, testedPart(part));
  const own = ownTypeOf(part);
  const cover = coverOf(walk.context, node, own);
  const left = cover === undefined ? part : narrowedTo(part, cover.covers, rules);
  // Past its head's own test, a pattern that tests nothing more takes what its head surely does.
  const beyond = walk.found
    .slice(before)
    .filter((test) => !(cover?.tests === true && isHeadTest(test, part)));
  // A type says what it takes unless it tests more, names nothing, or is no type's values (§11.3).
  const typed = cover?.surely ?? (shape === undefined ? undefined : own);
  const take =
    beyond.length === 0 && typed !== undefined && !isPrimitive(typed, 'Never')
      ? typedTake(typed)
      : shapedTake(shape);
  return { take, part: left };
}

/**
 * Whether `test` is a pattern's head's own, of `part` itself: a literal's comparison or a variant's
 * tag, which tests what the head covers; any other is of a part inside, or an alternative's.
 */
function isHeadTest(test: PatternTest, part: ValuePart): boolean {
  return (
    (test.kind === 'equal' || test.kind === 'variant') && test.path.length === part.path.length
  );
}

/**
 * `node`, its part's type ruling it out (§11.3): a `never` test, covering nothing, binding `Never`.
 */
function takeRuledOut(walk: Walk, node: Pattern | PatternPart, part: ValuePart): Matched {
  walk.found.push(neverTest);
  const none = { type: neverType, path: part.path };
  bindAt(walk, node, none, neverType);
  return { take: shapedTake(nothingShape), part: none };
}

/**
 * Whether a name pattern binds a new variable, rather than referring: every bare name of a target,
 * and in a case a bare name the binder made a variable (§11.3).
 */
function binds(walk: Walk, node: NamePattern): boolean {
  const [name, ...rest] = node.path;
  return rest.length === 0 && (!walk.refutable || walk.context.entityOf(name)?.kind === 'variable');
}

/**
 * `A | B`: each alternative walked on its own, as one alternative of an `or` test. Where each
 * selects members of the part's union, what binds the whole has the union of those (`case Int |
 * String as v`); else the part's own type.
 */
function takeAlternatives(walk: Walk, node: OrPattern, part: ValuePart): Matched {
  if (!walk.refutable) {
    return { take: shapedTake(refused(walk, node, part)), part };
  }
  const alternatives = node.alternatives.map((alternative) => {
    const own = newWalk(walk.context, true, { site: walk.site, typed: undefined });
    const { take, selected } = takeMatched(own, alternative, part);
    walk.refused ||= own.refused;
    const bindings = own.bindings.map((binding) => ({
      ...binding,
      name: declaringName(walk, binding.name),
    }));
    return { span: alternative.span, take, selected, tests: own.found, bindings };
  });
  // An alternative its part's type rules out never runs, so it neither binds nor covers anything.
  const live = alternatives.filter((alternative) => !cantMatch(alternative.tests));
  const [first, ...others] = live;
  if (first === undefined) {
    return takeRuledOut(walk, node, part);
  }
  const rules = walk.context.checker.typeRules;
  for (const other of others) {
    if (!sameNames(first.bindings, other.bindings)) {
      walk.report(checkerDiagnostics.differentAlternatives(other.span));
    }
  }
  walk.found.push({
    kind: 'or',
    alternatives: live.map(({ tests: own, bindings }) => ({ tests: own, bindings })),
  });
  return {
    take: { kind: 'alternatives', takes: live.map(({ take }) => take) },
    part: partSelected(
      part,
      live.map(({ selected }) => selected),
      rules,
    ),
  };
}

/** The name declaring the variable `name` binds: the first alternative's, for a later one's. */
function declaringName(walk: Walk, name: Identifier): Identifier {
  const entity = walk.context.entityOf(name);
  return entity?.kind === 'variable' ? entity.name : name;
}

/**
 * A construct that could fail to match: tested in a pattern that may fail, refused in a target.
 * One refused after a report refuses the pattern, testing nothing: a guard for exhaustiveness.
 */
function tested(
  walk: Walk,
  node: Pattern | PatternPart,
  part: ValuePart,
  check: () => Leaf | 'refused',
): Shape | undefined {
  if (!walk.refutable) {
    return refused(walk, node, part);
  }
  const leaf = check();
  if (leaf === 'refused') {
    walk.refused = true;
    return undefined;
  }
  walk.found.push(...leaf.tests);
  return leaf.shape;
}

/** From the first of `targets` to the last; the parser reads at least one. */
function spanOf(targets: readonly Pattern[]): AnchoredSpan {
  const [first] = targets;
  const last = targets.at(-1);
  return first === undefined || last === undefined
    ? unreachable('A declaration has no targets.')
    : spanAcross(first.span, last.span);
}
