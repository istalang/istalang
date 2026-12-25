/**
 * The context one function body is checked in, as interfaces, so per-construct modules depend on
 * these and never on each other or on the class implementing them (body-checker/index.ts).
 *
 * - `BodyContext` checks one body: it records every expression's type and every call's target for
 *   lowering (CheckedBody), and asks program-wide questions of its `CheckerContext`
 *   (../context.ts).
 * - The facts a body's own rules gather live in per-concern units beside those rules (variables,
 *   returns, loops), each declared here as the narrow interface construct modules use, so a
 *   feature adds a unit, not methods on the context. As the body's contract, it names nothing
 *   above the type model but inference, whose constraint scopes a body holds (scopes.ts), and only
 *   what checks a body imports it, never the type model (.dependency-cruiser.mjs).
 */

import type { Entity } from '../../../binder/entities/index.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { SharedStructDeclaration } from '../../../syntax/declarations/structs.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { FieldsLiteral } from '../../../syntax/expressions/structs/index.ts';
import type { Assignment, Block, Statement } from '../../../syntax/statements/index.ts';
import type { Identifier, Invalid, NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { NestedParameter } from '../../check.ts';
import type {
  ChainLink,
  ContextProvisions,
  FieldGiver,
  FieldSource,
} from '../../surface/body/checked-body.ts';
import type { AssignedPart, RecordedFit, ValueSite } from '../../surface/body/checked-fit.ts';
import type { CoreExpression, Sugar } from '../../surface/body/sugars.ts';
import type { FieldRead, FieldReading } from '../../surface/fields/checked-field.ts';
import type { KeySource } from '../../surface/fields/checked-keys.ts';
import type { TargetBinding, TargetOwner } from '../../surface/patterns/checked-pattern.ts';
import type { Admits } from '../../types/fitting/expected/member-taken.ts';
import type { TypedProducer } from '../../types/fitting/producer.ts';
import type { Passing } from '../../types/type/functions/passing.ts';
import type { FieldMember, FunctionType, Type } from '../../types/type/index.ts';
import type { CheckedModule } from '../context.ts';
import type { Narrowing } from '../narrowing.ts';
import type { FieldPassType } from '../passes/passes.ts';
import type { Enclosing, Functions, Returns } from './function-frames.ts';
import type { Locals } from './locals.ts';
import type { ContextRecorder } from './pass-records.ts';
import type { Scopes } from './scopes.ts';
import type {
  CallRecord,
  CollectionRecord,
  DecisionRecord,
  FieldReadRecord,
  ImplicitRecord,
  IterationRecord,
  LabelRecord,
  PatternRecord,
  ValueCallRecord,
} from './unit-records.ts';

/**
 * Where an expression is written: as a statement of its own, or as an operand of another construct
 * (an initializer, an argument, a returned value, inside parentheses). Only a construct whose rule
 * differs by it reads it, as an `if` without `else` does (§11.1).
 */
export type Standing = 'statement' | 'operand';

export interface BodyContext extends CheckedModule {
  /**
   * What a function's provisional pass records of the contexts it reads as declared (§6.1,
   * contexts/body/context-records.ts); none in a pass reading them solved.
   */
  readonly provisional: ContextRecorder | undefined;
  /**
   * Checks `node`, recording its type; `expected` guides inference but isn't enforced. It is checked
   * in the current constraint scope, or in one of its own, or in none, as its kind stands
   * (wiring/body/scopes/scope-protocol.ts). It stands as an operand unless `standing` says it is a
   * statement's own expression.
   */
  readonly expression: (node: Expression, expected?: Type, standing?: Standing) => Type;
  /**
   * Checks `node` as `expression` does where no scope is current, as a part read at once is (a
   * callee, a condition, a subject): its type, settled. A part whose type a local's uses still
   * decide is read to choose by it now, so its type settles by the uses so far (proposal 21, Rule
   * 2; `Locals.settledNow`), the choice made at `at` where a construct reading it chooses, as an
   * operator chooses by its operands, else at `node`.
   */
  readonly settled: (node: Expression, expected?: Type, at?: NodeOf<string>) => Type;
  /**
   * Checks `node`, a place about to change, as `settled` does, but for what a local's uses still
   * decide of its type, which the value written bounds instead (Rule 3).
   */
  readonly placeType: (node: Expression) => Type;
  /** Checks `node` as `expect` does where no scope is current, as a condition is: its type, settled. */
  readonly expectSettled: (node: Expression, expected: Type) => Type;
  /** The body's constraint scopes, and the one current (scopes.ts). */
  readonly scopes: Scopes;
  /** The body's locals whose uses still decide their types (locals.ts). */
  readonly locals: Locals;
  /**
   * What the tests holding where checking stands prove of the values they test (../narrowing.ts).
   */
  readonly narrowing: Narrowing;
  /**
   * What `node` can be a value of, when a constraint scope checks it only once it knows what is
   * expected of it (constructs/expressions/postponed.ts); undefined for one with a type of its own.
   */
  readonly admitsOf: (node: Expression) => Admits | undefined;
  /**
   * Checks `node`, a lambda, maybe parenthesized, recording its type, where its parameters' types
   * are known and its result is left for its body to decide (§8.1), `guide`, what is known of the
   * result, guiding the body as its expected type, if given.
   */
  readonly inferLambda: (
    node: Expression,
    parameters: Pick<FunctionType, 'parameters' | 'pack'> & Partial<Pick<FunctionType, 'context'>>,
    guide?: Type,
  ) => Type;
  /** The type `node` was checked to have; the error type for a node not checked yet. */
  readonly typeOf: (node: Expression) => Type;
  /** The type `node` was checked to have; undefined for a node not checked yet. */
  readonly checkedTypeOf: (node: Expression) => Type | undefined;
  /** Records that `expected` is what `site` will be expected to be, as a call being written says. */
  readonly expectAt: (site: Expression, expected: Type) => void;
  /**
   * Records `type` as what `node` gives, read as a part of another construct rather than checked on
   * its own: a method call's callee, the value its field holds or its getter gives.
   */
  readonly recordType: (node: Expression, type: Type) => void;
  /**
   * Records the type `access`'s member was looked up on, solved once its scope is: a target joining
   * its scope is read as it stands then, which tools offer members of (`BodyFacts.lookedUpOn`).
   */
  readonly recordLookedUpOn: (access: MemberAccess, type: Type) => void;
  /** Checks `node` and, when a type is expected, reports when its type doesn't fit it. */
  readonly expect: (node: Expression, expected: Type | undefined) => Type;
  /**
   * Reports at `at` (the site's own span when absent) when `found`, the type of what `site` gives,
   * doesn't fit `expected`. When it fits by converting the value, made async or wrapped into `T?`
   * (§4.1, §6.4), records the fit for lowering.
   */
  readonly fit: (found: Type, expected: Type, site: ValueSite, at?: AnchoredSpan) => void;
  /**
   * Reports at `at` when `found`, written to a place of `expected` by an assignment, doesn't fit
   * it; how the value is converted to fit (§4.1, §6.4), which the assignment records on its part.
   */
  readonly fitWritten: (
    producer: TypedProducer,
    expected: Type,
    target: Expression,
    at: AnchoredSpan,
  ) => RecordedFit;
  /** Checks a block in its own scope; its type is that of its last expression (§10.1). */
  readonly block: (node: Block, expected?: Type) => Type;
  /** Checks a block run only for its effects, such as a loop's body, discarding every value. */
  readonly effectBlock: (node: Block) => void;
  /** Checks a statement; its type, which only a block's last statement passes on (§10.1). */
  readonly statement: (node: Statement | Invalid, expected?: Type) => Type;
  /**
   * Checks `node` as a part of a value a joining composite builds, a tuple's element or a
   * `struct{…}`'s field (wiring/body/scopes/constraint-scope/index.ts): a literal stays fresh in
   * the current scope, its literal type where what it goes into holds one once the scope settles,
   * else its base (§4.3).
   */
  readonly part: (node: Expression, expected?: Type, standing?: Standing) => Type;
  /** The type `node` denotes in this body's module, as the pass being checked reads it. */
  readonly resolveType: (node: TypeNode) => Type;
  /**
   * `type` as the pass being checked reads it: each key a loop over a type's keys around it
   * declares bound to the pass's (contexts/passes/passes.ts).
   */
  readonly inPass: (type: Type) => Type;
  /**
   * Records `type` as what `node`, an expression naming a type where no value is read, denotes in
   * the pass being checked (wiring/body/written-types.ts), never as a value's type.
   */
  readonly recordWritten: (node: Expression, type: Type) => void;
  /** What `name` denotes, a query: for a name only asked about, declared, or checked elsewhere. */
  readonly entityOf: (name: Identifier) => Entity | undefined;
  /**
   * What `name`, used where it is written, denotes; a local variable used inside a nested function
   * is captured there (§6.4).
   */
  readonly useEntity: (name: Identifier) => Entity | undefined;
  /** The calls the body makes (resolution/calls/call-records.ts). */
  readonly calls: CallRecord;
  /**
   * Records the field `giver` gives: a name in a struct literal, a pattern or an assignment's
   * target, or a call pattern's argument by position (`FieldGiver`).
   */
  readonly recordField: (
    giver: FieldGiver,
    field: FieldMember,
    storage?: SharedStructDeclaration,
  ) => void;
  /**
   * Records that `value`, when it is a String literal, is a key of the struct `owner` (§5.2 Key
   * types): where checking decides it, so tools read it as a name of that struct's field.
   */
  readonly recordKey: (value: Expression, source: KeySource | undefined) => void;
  /**
   * Records the literal the indented value `value` was checked as
   * (constructs/desugaring/indented-values.ts).
   */
  /**
   * Records what checking chose `name` to denote, where binding left it open: a bare variant
   * (types/written/names/named-types.ts), a block's `it` (constructs/closures/blocks.ts).
   */
  readonly recordChosen: (name: Identifier, entity: Entity) => void;
  /** Records where the call at `site` takes its callee's context from (§6.1). */
  readonly recordProvisions: (site: NodeOf<string>, provisions: ContextProvisions) => void;
  /** What checking chose `name` to denote; undefined for one not checked yet or bound whole. */
  readonly chosenEntityOf: (name: Identifier) => Entity | undefined;
  /**
   * The sugars the body desugars, and the operands they checked (checker/constructs/desugaring/).
   */
  readonly sugars: Sugars;
  /** What the body's checking decided of which of its code runs (rules/flow/flow-decisions.ts). */
  readonly decisions: DecisionRecord;
  /**
   * Runs `check` once per pass of the field loop `header` heads (§11.2), each pass's records of
   * nodes kept apart (../passes/passes.ts), so the body reads as each pass checked it; what is
   * decided of every pass together is then recorded back in each (`CheckedPasses`). Each pass
   * checks the same text again, so what it checks settles before the pass exits: a scope it joined
   * would settle once every pass had left, writing into none of them.
   */
  readonly fieldPasses: (
    header: FieldLoopHeader,
    passes: readonly FieldPassType[],
    check: (pass: FieldPassType) => void,
  ) => CheckedPasses;
  /** Whether the innermost function is async, the only kind that may `await` (§14). */
  readonly inAsync: boolean;
  /** The kind of the innermost function's code (proposal 8, Rule 2). */
  readonly codeMark: Type;
  readonly variables: Variables;
  readonly literals: LiteralSources;
  /** The functions being checked, the body's own and nested ones (§6.4), innermost current. */
  readonly functions: Functions;
  /** The innermost function's result. */
  readonly returns: Returns;
  /** The innermost function's loops. */
  readonly enclosing: Enclosing;
  readonly implicit: ImplicitRecord;
  readonly collections: CollectionRecord;
  readonly valueCalls: ValueCallRecord;
  readonly iterations: IterationRecord;
  readonly patterns: PatternRecord;
  readonly chains: Chains;
  readonly fieldReads: Pick<FieldReadRecord, 'of'>;
  /**
   * Records how `reading` reads a field, written again once its scope solves the type it reads on:
   * a target joining its scope is read as it stands (`Chains.target`).
   */
  readonly recordFieldRead: (reading: FieldReading, read: FieldRead) => void;
  /** The loop each exit names, recorded as it is checked. */
  readonly labels: LabelRecord;
}

/**
 * A field loop's passes once checked (§11.2): `inEach` runs back in each pass, in order, what is
 * decided of all of them together, such as the type their values agree on or the type arguments
 * they infer, recording and reporting it as that pass's.
 */
export interface CheckedPasses {
  readonly inEach: (run: (pass: FieldPassType, index: number) => void) => void;
}

/** A body's variables: types, uses, and what targets take (constructs/statements/variables.ts). */
export interface Variables {
  readonly declare: (name: Identifier, type: Type) => void;
  readonly declareParameter: (
    parameter: Pick<NestedParameter, 'node' | 'type' | 'passing'>,
  ) => void;
  /** Whether `variable` is a parameter taking a reference (§7.3). */
  readonly isReference: (variable: VariableEntity) => boolean;
  readonly passingOf: (variable: VariableEntity) => Passing | undefined;
  /** Whether `variable` may change: a `let`, or a parameter taking a reference. */
  readonly isChangeable: (variable: VariableEntity) => boolean;
  readonly typeOf: (variable: VariableEntity) => Type;
  /** Notes that `variable` was reassigned, or changed in part. */
  readonly noteChanged: (variable: VariableEntity) => void;
  /**
   * Notes that `variable` lives in a cell: passed by `&`, which needs storage a reference can reach,
   * a `let` a closure captures, sharing its storage (§6.4), or a transient, which the calls nested
   * in its function share (§7.1).
   */
  readonly noteInCell: (variable: VariableEntity) => void;
  readonly recordTargets: (owner: TargetOwner, bindings: readonly TargetBinding[]) => void;
  readonly recordAssigned: (assignment: Assignment, parts: readonly AssignedPart[]) => void;
}

/** Where each struct literal's fields get their values. */
export interface LiteralSources {
  readonly record: (literal: FieldsLiteral, sources: readonly FieldSource[]) => void;
  /** Records the fields `literal` builds, typed by the type arguments found for it. */
  readonly recordFields: (literal: FieldsLiteral, fields: readonly FieldMember[]) => void;
}

/** What checking keeps of the sugars a body desugars (checker/constructs/desugaring/index.ts). */
export interface Sugars {
  /** Checks `node` as the core tree it means where it stands, recording it (`coreOf`). */
  readonly check: (context: BodyContext, node: Sugar, expected: Type | undefined) => Type;
  /**
   * Checks `node`, a sugar's written operand, settled, before the core tree holding it, against
   * `expected` if given: checking the core reads this type of it, checking it no more, or the error
   * type when it doesn't fit `expected`, which was reported.
   */
  readonly operand: (context: BodyContext, node: Expression, expected?: Type) => Type;
  /** The core tree recorded for `node`; undefined for a node no desugaring rebuilt. */
  readonly coreOf: (node: Expression) => CoreExpression | undefined;
}

/** The links of optional chains (constructs/expressions/access/optionals.ts). */
export interface Chains {
  /**
   * Checks the target of `link`'s step; the type the step works on: the value a chained target
   * carries, the value inside an optional after `?.`, or the error type after a report.
   */
  readonly target: (context: BodyContext, link: Expression) => Type;
  readonly chainOf: (link: Expression) => ChainLink | undefined;
}
