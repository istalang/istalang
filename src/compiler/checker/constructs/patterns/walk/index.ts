/**
 * The one walk over a pattern (§11.3, §4.5): what it binds, the tests a value must pass to match
 * it, and its shape for exhaustiveness. Every pattern is walked here: a declaration's or loop's
 * targets, a `match` case's and an `is`'s.
 *
 * - The walk owns the structure every use shares: names and `_`, `as`, tuples, struct patterns
 *   (walk/kinds/struct-fields.ts), arrays, call patterns' arguments (walk/kinds/variant-calls.ts),
 *   or-patterns, and the parts each reaches (taking/parts.ts). A tuple or struct is taken apart as
 *   an assignment's target is (taking/taking.ts). What could fail to match (a literal, a
 *   comparison, a referring name, a variant, an array's length, a range) is checked by its own kind
 *   (kinds/) in a `match` case or `is`, and refused in a target, which must always match
 *   (outcomes/refusals.ts).
 * - A wildcard binds nothing. A variable declaration checks whether the part it discards needs an owner (§16).
 * - A bare name binds when the binder made it a variable, as it does for every bare name of a
 *   target and for a camelCase one in a case (§11.3); otherwise it refers.
 * - Tests come out in the order lowering runs them: a variant is tested before its fields are read.
 * - An or-pattern walks each alternative on its own, into one `or` test. Its alternatives bind the
 *   first's variables (binder), so a binding is named by its variable's declaring name, and the
 *   alternatives must agree on the names and their types (walk/kinds/alternatives.ts). An
 *   alternative its part's type rules out (a `never` test, §11.3) is left out; with none left, the
 *   pattern never matches.
 * - What a pattern selects of its part comes first (selecting/selections.ts): a downcast of an
 *   `any` value, or the members of a union's. Type arguments are written only there, on a union's
 *   members, and in a parameter's own pattern, whose head names the parameter's type (§6.1,
 *   `typed`).
 * - Each pattern and part walks to what it takes (taking/takes.ts), from which what it surely
 *   matches and its shape for exhaustiveness are both read. It acts as a guard for exhaustiveness
 *   where it compares by more than `==` against a literal or variant, tests one field twice, or is
 *   a range (§11.3).
 * - What a pattern's parts prove of their own values is gathered as it walks them (`parts`,
 *   outcomes/proofs.ts, proposal 19). An or-pattern's alternatives each walk on their own, so no
 *   part of one proves anything of the whole.
 * - What tools read of a pattern being written is recorded as the walk takes it (../matching.ts):
 *   the type each pattern and part is matched against, and the fields a struct or call pattern
 *   names, so no tool walks a pattern again.
 */

import { isError } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { isUnnamed } from '../../../../../foundation/language/names/naming.ts';
import { handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type {
  NamePattern,
  OrPattern,
  Pattern,
  PatternPart,
} from '../../../../syntax/patterns/index.ts';
import { unparenthesizedPattern } from '../../../../syntax/patterns/readings.ts';
import type { StructPattern } from '../../../../syntax/patterns/structs.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { type AnchoredSpan, spanAcross } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { BoundPart, PartProof } from '../../../contexts/narrowing-facts.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { checkExplicitDiscard } from '../../../rules/disposal/must-use.ts';
import type { PartBinding, TargetBinding } from '../../../surface/patterns/checked-pattern.ts';
import { cantMatch, neverTest, type PatternTest } from '../../../surface/patterns/checked-tests.ts';
import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType, isPrimitive, neverType } from '../../../types/type/primitives.ts';
import type { PatternName } from '../../../types/written/patterns/pattern-types.ts';
import { anyShape, guardShape, nothingShape, type Shape } from '../exhaustiveness/shape-forms.ts';
import { partSelected, sameNames } from './kinds/alternatives.ts';
import { refusedBraces } from './kinds/variant-calls.ts';
import type { Selection } from './outcomes/pattern-tests.ts';
import { noteBound, partProofOf } from './outcomes/proofs.ts';
import { bindAt, refused, refusedCall } from './outcomes/refusals.ts';
import { type KindWalk, patternHandlers } from './pattern-kinds.ts';
import {
  refuseTypeArguments,
  refuseUnwritten,
  selectionOf,
  writesAnotherMember,
} from './selecting/selections.ts';
import { type PatternHead, resolveHead } from './taking/covers.ts';
import { narrowedTo, ownTypeOf, testedPart, type ValuePart } from './taking/parts.ts';
import { rowOf, surelyOf } from './taking/rows.ts';
import { headedTake, shapedTake, type Take, takenWhole, typedTake } from './taking/takes.ts';
import { takeTargets } from './taking/taking.ts';

/**
 * A pattern as walked, and what of its value it surely matches: values of `surely` pass every test
 * it makes, so a case taking them leaves the rest to later cases (Rule 14.4). Its shape and
 * `surely` are both read from what it takes (taking/takes.ts).
 */
export interface WalkedPattern {
  readonly tests: readonly PatternTest[];
  readonly bindings: readonly PartBinding[];
  readonly shape: Shape;
  /**
   * Its shape over a value of `type`, another split of its subject's values: the bound a type
   * parameter's cases are read against (Rule 6), whose constructors key its values their own way.
   * It takes the rules of the checker asking, so a walk a later revision takes over keeps none.
   */
  readonly shapeOver: (rules: AlgebraRules, type: Type) => Shape;
  readonly surely: Type;
  /** What of its subject it takes where it matches: what `case P as x` binds `x` to. */
  readonly matched: Type;
  /** What it proves of its subject's parts where it matches (the module's banner). */
  readonly parts: readonly PartProof[];
  /** The names it binds, with what it proves of the parts they bind (outcomes/proofs.ts). */
  readonly bound: readonly BoundPart[];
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

/**
 * Walks `pattern`, a `match` case's or an `is`'s, which may fail to match, over a value of `part`,
 * `declared` as its type before narrowing where narrowing narrowed it (`Walk.declared`).
 */
export function walkPattern(
  context: BodyContext,
  pattern: Pattern,
  { part, declared }: { readonly part: ValuePart; readonly declared?: Type | undefined },
): WalkedPattern {
  const walk = newWalk(context, true, { site: pattern, typed: undefined, declared });
  // Which values a pattern takes is chosen by its subject's type now (Rule 2).
  const subject = { ...part, type: context.locals.choosing(part.type, pattern) };
  const { take, anything, part: matched } = takeMatched(walk, pattern, subject);
  const rules = context.checker.typeRules;
  const own = ownTypeOf(subject);
  return {
    tests: walk.found,
    bindings: walk.bindings,
    shape: rowOf(rules, own, take),
    shapeOver: (asking, type) => rowOf(asking, type, take, own),
    surely: surelyOf(rules, take, { own, left: subject.type }),
    matched: matched.type,
    parts: walk.parts,
    bound: walk.bound,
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
  return walk.bindings.map(({ path, ...binding }) => ({
    ...binding,
    path: path.map((step) =>
      typeof step === 'number' || step.kind === 'field' || step.kind === 'fieldRest'
        ? step
        : unreachable('A target took an array apart, or tested a member.'),
    ),
  }));
}

/** A pattern's walk: what it found so far. */
interface Walk extends KindWalk {
  /** The struct pattern whose written type arguments are its value's type's (`walkTargets`). */
  readonly typed: StructPattern | undefined;
  /**
   * The subject's type before narrowing narrowed it (selecting/selections.ts `refuseUnwritten`).
   */
  readonly declared?: Type | undefined;
  /** What the parts walked so far prove of their values (`WalkedPattern.parts`). */
  readonly parts: PartProof[];
  /** The names bound so far, with what they prove (`WalkedPattern.bound`). */
  readonly bound: BoundPart[];
}

/**
 * A pattern or part as walked: what it takes (taking/takes.ts), the part it matched at, and the
 * test selecting it, if it selected what its part is.
 */
interface Matched {
  readonly take: Take;
  readonly part: ValuePart;
  readonly selected?: PatternTest | undefined;
  /** Whether it takes any value of any type (`WalkedPattern.takesAnything`). */
  readonly anything?: true;
}

function newWalk(
  context: BodyContext,
  refutable: boolean,
  at: Pick<Walk, 'site' | 'typed' | 'declared'>,
): Walk {
  const walk: Walk = {
    ...at,
    context,
    refutable,
    found: [],
    bindings: [],
    parts: [],
    bound: [],
    bind: (target, part) => {
      if (target.kind === 'Identifier' && !isUnnamed(target.text)) {
        walk.bindings.push({ name: target, ...part });
      } else if (at.site.kind === 'VariableDeclaration') {
        checkExplicitDiscard(context, target, part.type);
      }
    },
    refused: false,
    report: (diagnostic) => {
      walk.refused ||= isError(diagnostic);
      context.report(diagnostic);
    },
    take: (node, part) => takeMatched(walk, node, part).take,
  };
  return walk;
}

/** `node` matched at `part`, noting what it proves of the part (`WalkedPattern.parts`). */
function takeMatched(walk: Walk, written: Pattern | PatternPart, part: ValuePart): Matched {
  const matched = takeMatchedAt(walk, written, part);
  const proof = walk.refutable
    ? partProofOf(walk.context.checker.typeRules, part, matched)
    : undefined;
  if (proof !== undefined) {
    walk.parts.push(proof);
  }
  return matched;
}

/**
 * `node` matched at `part`: an or-pattern's alternatives each on its own, a name binding the part
 * and an as-pattern's inner pattern, each binding what earlier cases left of it (Rule 14.4), a call
 * pattern naming no variant, or braces after a variant's name, refused before anything else is
 * asked of them (`refusedCall`, `refusedBraces`), any other pattern as `takeSelecting` takes it.
 */
function takeMatchedAt(walk: Walk, written: Pattern | PatternPart, part: ValuePart): Matched {
  const node =
    written.kind === 'ParenthesizedPattern' ? unparenthesizedPattern(written.pattern) : written;
  walk.context.patterns.recordMatched(node, ownTypeOf(part));
  const head = resolveHead(walk.context, node);
  switch (node.kind) {
    case 'OrPattern':
      return takeAlternatives(walk, node, part);
    case 'AsPattern': {
      const matched = takeMatched(walk, node.pattern, part);
      walk.bind(node.name, matched.part);
      noteBound(walk, node.name, { part, matched: matched.part.type, take: matched.take });
      return matched;
    }
    case 'NamePattern':
      if (binds(walk, node, head.name?.binding)) {
        const [binding] = node.path;
        walk.bind(binding, part);
        const take = takenWhole(part);
        noteBound(walk, binding, { part, matched: part.type, take });
        return { take, part, anything: true };
      }
      break;
    case 'WildcardPattern':
      return { ...takeSelecting(walk, head, part), anything: true };
    default:
      break;
  }
  const asTested = testedPart(part);
  const refusal = refusedCall(walk, head, asTested) ?? refusedBraces(walk, head, asTested);
  return refusal === undefined
    ? takeSelecting(walk, head, part)
    : { take: shapedTake(refusal.shape), part: refusal.part };
}

/**
 * `head`'s node, no or-pattern, as-pattern or binding name, matched at `part`, what it selects of
 * the part first (selecting/selections.ts), each judged against the part's own type and taken apart
 * past it. A part already in error, or a selection refused, was reported where it arose; it takes
 * anything, for exhaustiveness, and a refused one still binds its names, at the error type
 * (`bindAt`). A part of type `Never` has no value (§4.1), so the pattern never runs: it takes
 * anything and binds its names at `Never`, testing and reporting nothing
 * (constructs/expressions/stopped-operations.ts).
 */
function takeSelecting(walk: Walk, head: PatternHead, part: ValuePart): Matched {
  const { node } = head;
  const asTested = testedPart(part);
  if (isPrimitive(asTested.type, 'Never')) {
    bindAt(walk, node, asTested, neverType);
    return { take: shapedTake(anyShape), part };
  }
  const selection = walk.refutable ? selectionOf(walk, head, part) : undefined;
  if (selection === 'refused') {
    bindAt(walk, node, asTested, errorType);
    // A refused selection was a mistake, reported once: it takes anything, covering nothing.
    walk.refused = true;
    const none = { type: errorType, path: part.path };
    return { take: shapedTake(guardShape), part: none, anything: true };
  }

  if (selection === undefined) {
    if (writesAnotherMember(walk, head, part)) {
      return takeRuledOut(walk, node, part);
    }
    refuseUnwritten(walk, node, part);
    return takeRest(walk, head, part);
  }
  return selection === 'ruledOut'
    ? takeRuledOut(walk, node, part)
    : takeSelected(walk, head, selection);
}

/**
 * `node` past what it selected: the selection's test, then the rest of it against the selection,
 * unless the selection says all there is to match, taking the type it selects.
 */
function takeSelected(walk: Walk, head: PatternHead, selection: Selection): Matched {
  const { node } = head;
  if (selection.test.kind !== 'member') {
    refuseTypeArguments(walk, node);
  }
  walk.found.push(selection.test);
  const { part, selects } = selection;
  if (selection.decided) {
    return { take: typedTake(selects), part, selected: selection.test };
  }
  const rest = takeRest(walk, head, part);
  return {
    take: { kind: 'selected', type: selects, inner: rest.take },
    part: rest.part,
    selected: selection.test,
  };
}

/**
 * `node` taken apart at `part`, as tested against its own type, by its kind's handler, its head
 * surely taking what it covers (taking/covers.ts), else the part's own type (taking/takes.ts
 * `headedTake`): what it takes, and what it leaves to what binds it.
 */
function takeRest(walk: Walk, head: PatternHead, part: ValuePart): Matched {
  const { node } = head;
  const rules = walk.context.checker.typeRules;
  const own = ownTypeOf(part);
  const cover = head.at(own);
  const taken = handlerOf(patternHandlers, node)(walk, node, testedPart(part), head);
  const take = taken.kind === 'byHead' ? headedTake(rules, cover?.surely ?? own, taken) : taken;
  return { take, part: cover === undefined ? part : narrowedTo(part, cover.covers, rules) };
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
function binds(walk: Walk, node: NamePattern, name: PatternName | undefined): boolean {
  return node.path.length === 1 && (!walk.refutable || name?.entity.kind === 'variable');
}

/**
 * `A | B`: each alternative walked on its own, as one alternative of an `or` test. Where each
 * selects members of the part's union, what binds the whole has the union of those (`case Int |
 * String as v`); else the part's own type.
 */
function takeAlternatives(walk: Walk, node: OrPattern, part: ValuePart): Matched {
  if (!walk.refutable) {
    return { take: refused(walk, node, part), part };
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

/** From the first of `targets` to the last; the parser reads at least one. */
function spanOf(targets: readonly Pattern[]): AnchoredSpan {
  const [first] = targets;
  const last = targets.at(-1);
  return first === undefined || last === undefined
    ? unreachable('A declaration has no targets.')
    : spanAcross(first.span, last.span);
}
