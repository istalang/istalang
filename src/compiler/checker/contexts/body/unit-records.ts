/** What each unit of a checked body records: the records its facts answer with (BodyContext’s tables). */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { Index, MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../syntax/expressions/calls/index.ts';
import type { ArrayLiteral, MapLiteral } from '../../../syntax/expressions/collections.ts';
import type { Propagate } from '../../../syntax/expressions/control/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Pattern, PatternPart } from '../../../syntax/patterns/index.ts';
import type { Assignment, Break, Continue } from '../../../syntax/statements/index.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import type { Identifier, NodeOf } from '../../../syntax/tree/node.ts';
import type { LabelResolution } from '../../surface/body/checked-body.ts';
import type {
  CollectionForm,
  Iteration,
  IterationForm,
} from '../../surface/body/checked-iteration.ts';
import type { DecidedNode, Decision, TestRoutes } from '../../surface/body/decisions.ts';
import type { Propagation } from '../../surface/body/propagation.ts';
import type { Binding } from '../../surface/calls/call-bindings.ts';
import type { FunctionNaming, ImplicitRole, ResolvedSite } from '../../surface/calls/call-sites.ts';
import type { CallCandidate, ResolvedCall } from '../../surface/calls/resolved-call.ts';
import type { FieldRead, FieldReading } from '../../surface/fields/checked-field.ts';
import type { CheckedPattern, FieldsPattern } from '../../surface/patterns/checked-pattern.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';

/** The calls a body makes (resolution/calls/call-records.ts). */
export interface CallRecord {
  readonly record: (site: ResolvedSite, call: ResolvedCall) => void;
  /** The call recorded at `site`; undefined for one not checked yet or that couldn't be made. */
  readonly of: (site: ResolvedSite) => ResolvedCall | undefined;
  /** Records the function `naming` names as a value (§6.4), which calls nothing yet. */
  readonly recordValue: (naming: FunctionNaming, named: ResolvedCall) => void;
  /** The function `naming` names as a value; undefined where it names none. */
  readonly valueOf: (naming: FunctionNaming) => ResolvedCall | undefined;
  /** Records the functions the call at `site` chooses among (resolution/calls/resolve/index.ts). */
  readonly recordCandidates: (site: ResolvedSite, candidates: readonly CallCandidate[]) => void;
  /** Records the element an assignment ends at, which a call is to write. */
  readonly recordEnd: (element: EndElement) => void;
  /** The element `node`, a step of a place, was found to write; undefined for one writing none. */
  readonly endOf: (node: EndElement['node']) => EndElement | undefined;
}

/** What checking decides of which code of a body runs (rules/flow/flow-decisions.ts). */
export interface DecisionRecord {
  readonly recordPropagation: (node: Propagate, propagation: Propagation) => void;
  /** Records that `operation` never runs past `operands`, the last of which has no value (§4.1). */
  readonly stopAt: (operation: Expression | Assignment, operands: readonly Expression[]) => void;
  /**
   * Records the value `node` always has, by its operands' types, or, as false, that `node`, a branch
   * or a case, never runs, so it is neither checked nor lowered
   * (constructs/expressions/operators/decided-conditions.ts).
   */
  readonly decide: (node: DecidedNode, value: boolean) => void;
  /** What `node`, a comparison, `is`, condition, branch or case, was decided. */
  readonly decisionOf: (node: DecidedNode) => Decision | undefined;
  /**
   * Records the types `node`, a test or the body of the case testing them, learns of what it tests
   * where it holds and where it fails (surface/body/decisions.ts).
   */
  readonly test: (node: DecidedNode, routes: TestRoutes) => void;
  /**
   * Records that `node` learns what `tested`, checked as it, does: the same, or swapped where
   * `negated` (`not`).
   */
  readonly testAs: (node: Expression, tested: Expression, negated: boolean) => void;
  /**
   * Records that `node`, `and` (`all`) or `or` of `sides` checked as conditions, holds learning what
   * each side does where it holds (`and`), or fails learning what each does where it fails (`or`).
   */
  readonly testJoined: (node: Expression, sides: readonly Expression[], all: boolean) => void;
}

/** Calls the language makes where none is written (resolution/applying/implicit.ts). */
export interface ImplicitRecord {
  readonly record: (node: NodeOf<string>, role: ImplicitRole, call: ResolvedCall) => void;
  readonly of: (node: NodeOf<string>, role: ImplicitRole) => ResolvedCall | undefined;
}

/** What each collection literal builds (constructs/expressions/collections/collections.ts). */
export interface CollectionRecord {
  readonly record: (literal: ArrayLiteral | MapLiteral, form: CollectionForm) => void;
}

/** The calls of function values (constructs/expressions/calls/value-calls.ts, §6.4). */
export interface ValueCallRecord {
  /** Remembers a named local function for its use diagnostics once value calls have settled. */
  readonly readLocal: (name: Identifier, declaration: FunctionDeclaration) => void;
  /** The local functions the body reads as values, by the name reading each, called by none. */
  readonly localValues: () => ReadonlyMap<Identifier, FunctionDeclaration>;
  /** The local function `node` calls by its name; undefined for a call of any other value. */
  readonly localCalled: (node: Call) => FunctionDeclaration | undefined;
  /** Records that `node` calls a function value, its arguments not judged yet. */
  readonly record: (node: Call) => void;
  /** Records how `node`'s arguments fill the value's parameters, as judging them bound them. */
  readonly bind: (node: Call, binding: Binding) => void;
  readonly has: (node: Call) => boolean;
}

/** How each iteration runs (constructs/loops/iteration.ts). */
export interface IterationRecord {
  readonly record: (iteration: Iteration, form: IterationForm) => void;
  /** The form recorded for `iteration`; undefined for one not checked to run, its value having none. */
  readonly formOf: (iteration: Iteration) => IterationForm | undefined;
}

/**
 * An element an assignment ends at (§10.2), as typing its target found it, which checking its place
 * and its value read rather than decide again: the index or the member naming it, its container and
 * key, the types its container's `op_setIndex` functions take a value as, one for each telling them
 * apart, and whether any takes the container by `&`.
 */
export interface EndElement {
  readonly node: Index | MemberAccess;
  readonly container: Type;
  readonly key: Type;
  /** The key as written, but where a compound assignment read it, which fitted it for both. */
  readonly keyNode: Expression | undefined;
  readonly types: readonly Type[];
  readonly byReference: boolean;
}

/**
 * How each field read reaches its field (constructs/expressions/access/member-access.ts), which a
 * place reaching it asks again: a field a key reads is a place's field, never an element
 * (resolution/calls/places.ts).
 */
export interface FieldReadRecord {
  readonly set: (reading: FieldReading, read: FieldRead) => void;
  readonly of: (reading: FieldReading) => FieldRead | undefined;
}

/**
 * Each pattern's tests and bindings, the type each pattern and part was matched against, and the
 * fields a struct or call pattern names (constructs/patterns/matching.ts).
 */
export interface PatternRecord {
  readonly record: (pattern: Pattern, checked: CheckedPattern) => void;
  readonly recordMatched: (node: Pattern | PatternPart, type: Type) => void;
  readonly recordFields: (pattern: FieldsPattern, fields: readonly FieldMember[]) => void;
}

/** The loop each exit names, recorded as constructs/statements/loops.ts resolves it. */
export interface LabelRecord extends LabelResolution {
  readonly recordExit: (exit: Break | Continue, target: Loop) => void;
  /** Whether some exit names `scope` by its label. */
  readonly isNamed: (scope: Loop) => boolean;
}
