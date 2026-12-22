/**
 * Checking one function body (§2–§11): the BodyContext every expression and statement handler
 * works through, and the CheckedBody lowering reads afterwards.
 *
 * - Types flow both ways: a handler receives the type its context expects (bidirectional
 *   inference), and reports against it only where the spec says a value must fit (`expect`, or
 *   `fit` for a type already checked). Every type mismatch is reported through `fit`.
 * - What lowering needs is recorded as checking goes: every expression's type, every call's target,
 *   and every value's implicit conversions (§4.1, types/fitting/fit/index.ts), which `fit` finds: on
 *   the node giving the value, or, for a value an assignment writes, on its part
 *   (constructs/statements/assignments.ts). Nothing is recomputed later, so lowering sees what was
 *   checked.
 * - An expression checked in a constraint scope (wiring/body/scopes/constraint-scope/index.ts,
 *   body-scopes.ts) is recorded again once the scope settles, its type solved; one the scope
 *   postpones is its placeholder until then (constructs/expressions/postponed.ts). A value where a
 *   union is expected is checked as the member it is built as when that is decided before it is
 *   checked (§4.2, `memberBuilt`); otherwise it goes in as fitting puts it, converted where its
 *   parts need.
 * - The facts the body's rules gather (variables, the functions it nests, struct literals) are
 *   units of their own, beside those rules; this class only composes them. What they record of a
 *   node is kept per pass of a field loop (passes.ts), so the body reads as each pass checked it. A
 *   lambda or local function is checked in this same body, in a function scope of its own
 *   (constructs/closures/), so its result, loops and asyncness are the innermost scope's, and a
 *   name used in it is captured where it is used (`useEntity`).
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { namesImplicitParameter } from '../../../../binder/entities/implicit-parameters.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { FieldLoopHeader } from '../../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Block, Statement } from '../../../../syntax/statements/index.ts';
import type { Identifier, Invalid, NodeOf } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { freshPartOf } from '../../../constructs/agreement/placeholders.ts';
import { implicitParameterUse } from '../../../constructs/closures/blocks.ts';
import { rootScope } from '../../../constructs/closures/function-scope.ts';
import { FunctionScopes } from '../../../constructs/closures/functions.ts';
import { inferLambda } from '../../../constructs/closures/lambdas.ts';
import { noteCallerRead, ownProvided } from '../../../constructs/closures/provided-contexts.ts';
import { ReturnScope } from '../../../constructs/closures/returns.ts';
import { Desugarings } from '../../../constructs/desugaring/index.ts';
import { FieldReads } from '../../../constructs/expressions/access/member-access.ts';
import { OptionalChains } from '../../../constructs/expressions/access/optionals.ts';
import { ValueCalls } from '../../../constructs/expressions/calls/value-calls.ts';
import { CollectionForms } from '../../../constructs/expressions/collections/collections.ts';
import { expressionHandlers } from '../../../constructs/expressions/expressions.ts';
import {
  memberBuilt,
  postponed,
  postponedAdmits,
} from '../../../constructs/expressions/postponed.ts';
import { StructLiterals } from '../../../constructs/expressions/structs/literal-sources.ts';
import { Iterations } from '../../../constructs/loops/iteration.ts';
import type { BodyNarrowing } from '../../../constructs/narrowing/index.ts';
import type { LoopTurns } from '../../../constructs/narrowing/loop-turns.ts';
import { NarrowedReads } from '../../../constructs/narrowing/narrowed-reads.ts';
import { CheckedPatterns } from '../../../constructs/patterns/matching.ts';
import { LabelTargets } from '../../../constructs/statements/loops.ts';
import { checkBlock, statementHandlers } from '../../../constructs/statements/statements.ts';
import { VariableScope } from '../../../constructs/statements/variables.ts';
import type { BodyContext, CheckedPasses } from '../../../contexts/body/body-context.ts';
import type { Enclosing, Returns } from '../../../contexts/body/function-frames.ts';
import { type ContextRecorder, contextRecorder } from '../../../contexts/body/pass-records.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { FieldPassType, PassTable } from '../../../contexts/passes/passes.ts';
import { keyBinding, Passes } from '../../../contexts/passes/passes.ts';
import { handledBy } from '../../../resolution/applying/call-marks.ts';
import { ImplicitCalls } from '../../../resolution/applying/implicit.ts';
import { CallRecords } from '../../../resolution/calls/call-records.ts';
import type { FlowRoot } from '../../../rules/flow/build/index.ts';
import { FlowDecisions } from '../../../rules/flow/flow-decisions.ts';
import type { CheckedBody, ContextProvisions } from '../../../surface/body/checked-body.ts';
import type { ValueSite } from '../../../surface/body/checked-fit.ts';
import { entityInBody } from '../../../surface/body/chosen-names.ts';
import { type CoreExpression, isSugar } from '../../../surface/body/sugars.ts';
import { statementPlace } from '../../../surface/declared/annotations/checked-annotation.ts';
import type { FieldRead, FieldReading } from '../../../surface/fields/checked-field.ts';
import { collectionTarget } from '../../../types/fitting/expected/index.ts';
import type { Admits } from '../../../types/fitting/expected/member-taken.ts';
import { isExact } from '../../../types/fitting/fit/index.ts';
import type { FunctionType, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';
import { type BodyKind, ownScopeOf } from '../body-kinds.ts';
import { bodyRecords, type Keep } from '../body-records.ts';
import { checkedAt } from '../facts/index.ts';
import { unitsRecorded } from '../facts/recorded-body.ts';
import { settlingBy } from '../facts/settling.ts';
import { reportedFit } from '../reported-fits.ts';
import { BodyLocals } from '../scopes/body-locals.ts';
import { BodyScopes, closed } from '../scopes/body-scopes.ts';
import { hereOf } from '../scopes/here.ts';
import { variableReportingOf } from '../scopes/undecided.ts';
import { writtenFieldNames } from '../written-field-names.ts';
import { WrittenTypes } from '../written-types.ts';
import { diagnoseBody } from './diagnose.ts';
import { bodyNarrowing } from './narrowing.ts';
import { BodyRoots } from './roots.ts';

export class BodyChecker implements BodyContext {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly provisional: ContextRecorder | undefined;
  /** The passes field loops are checked in; every record of a node below is kept per pass. */
  readonly #passes = new Passes();
  /** Writes a record again once what its type holds open has settled (`Scopes.recorded`). */
  readonly #recorded: BodyScopes['recorded'] = (type, write) => this.scopes.recorded(type, write);
  readonly variables = new VariableScope(
    this.#passes,
    (type) => handledBy(this.checker, this.functions.current, type),
    this.#recorded,
  );
  readonly functions: FunctionScopes;
  readonly literals = new StructLiterals(this.#passes);
  readonly implicit = new ImplicitCalls(this.#passes);
  readonly calls = new CallRecords(this.#passes);
  readonly decisions = new FlowDecisions(this.#passes);
  readonly collections = new CollectionForms(this.#passes);
  readonly valueCalls = new ValueCalls(this.#passes);
  readonly iterations = new Iterations(this.#passes, this.#recorded);
  readonly patterns = new CheckedPatterns(this.#passes);
  readonly chains = new OptionalChains(this.#passes);
  readonly fieldReads = new FieldReads(this.#passes);
  readonly labels = new LabelTargets();
  readonly #records = bodyRecords(this.#passes);
  readonly recordField: BodyContext['recordField'];
  readonly recordKey: BodyContext['recordKey'];
  readonly writtenTypes = new WrittenTypes(this.#passes);
  readonly recordWritten = (node: Expression, type: Type) => this.writtenTypes.record(node, type);
  readonly inPass = (type: Type): Type => this.#passes.bound(type, this.checker.typeRules);
  readonly sugars = new Desugarings(this.#passes);
  readonly roots: BodyRoots;
  readonly locals: BodyLocals;
  readonly scopes: BodyScopes;
  readonly narrowedReads = new NarrowedReads(this.#passes);
  readonly narrowing: BodyNarrowing;

  /** A check of a body of `kind` in `module`, its loops' heads holding what `turns` says. */
  constructor(checker: CheckerContext, module: ModuleId, kind: BodyKind, turns: LoopTurns) {
    this.checker = checker;
    this.module = module;
    this.provisional = kind.reading === 'declared' ? contextRecorder() : undefined;
    ({ recordField: this.recordField, recordKey: this.recordKey } = writtenFieldNames(
      this,
      this.#records,
      this.#keep,
    ));
    this.narrowing = bodyNarrowing(checker, module, this, turns);
    const here = () => hereOf(this);
    this.locals = new BodyLocals({
      checker,
      module,
      here,
      live: () => this.scopes.live,
    });
    this.scopes = new BodyScopes({
      locals: this.locals,
      record: (node, type) => this.#record(node, type),
      decidesItems: (expected) => collectionTarget(checker, expected) !== undefined,
      here,
      reporting: variableReportingOf(checker, module),
    });
    const returns = new ReturnScope(
      kind.declaredResult,
      kind.kind === 'function' ? 'function' : 'value',
    );
    const provides =
      kind.kind === 'function'
        ? ownProvided(checker, module, kind.declaration, this.provisional)
        : undefined;
    const root = rootScope({ ...ownScopeOf(this.checker, kind), provides }, returns);
    this.functions = new FunctionScopes(root, this.#passes);
    this.roots = new BodyRoots(this, returns, (roots, type) => this.#finished(roots, type));
  }

  get inAsync(): boolean {
    return this.functions.current.isAsync;
  }

  get codeMark(): Type {
    return this.functions.current.codeMark;
  }

  get returns(): Returns {
    return this.functions.current.returns;
  }

  get enclosing(): Enclosing {
    return this.functions.current.enclosing;
  }

  /**
   * The body checked from `roots`, each taking its parameters, after the rules over a whole body
   * ran on it: those over its calls, then those over its flow (rules/flow/).
   */
  #finished(roots: readonly FlowRoot[], given: Type): CheckedBody {
    const result = this.#passes.settleBody(settlingBy(this.locals.settle(), this.checker), given);
    this.variables.warnUnchanged(this);
    const flows = { module: this.module, concrete: (type: Type) => type, roots };
    const recorded = { records: this.#records, units: unitsRecorded(this), result, flows };
    const body = checkedAt(recorded, this.#passes.root);
    diagnoseBody(this, body, roots);
    return body;
  }

  admitsOf(node: Expression): Admits | undefined {
    return postponedAdmits(this, node);
  }

  expression(node: Expression, given?: Type): Type {
    return this.sugars.checking(node, () => {
      if (isSugar(node)) {
        return this.sugars.check(this, node, given);
      }
      const admits = postponedAdmits(this, node);
      const type = this.scopes.checking(
        node,
        given,
        (expected) => this.#checked(node, expected, admits),
        admits !== undefined,
      );
      return this.#records.types.get(node) ?? type;
    });
  }

  readonly settled = (node: Expression, expected?: Type, at: NodeOf<string> = node): Type =>
    this.scopes.choosing(this.placeType(node, expected), at);

  readonly placeType = (node: Expression, expected?: Type): Type =>
    this.scopes.suspended(() => this.expression(node, expected));

  readonly expectSettled = (node: Expression, expected: Type): Type =>
    this.scopes.suspended(() => this.expect(node, expected));

  /** Checks `node` by its kind's handler, in whatever scope is current. */
  part(node: Expression, given?: Type): Type {
    const type = this.expression(node, given);
    const fresh = freshPartOf(this, node, type, given === undefined ? undefined : unfolded(given));
    return fresh === undefined ? type : this.#record(node, fresh);
  }

  #checked(node: CoreExpression, given: Type | undefined, admits: Admits | undefined): Type {
    const expected = given === undefined ? undefined : unfolded(given);
    const isSettled = expected !== undefined && !this.scopes.holds(expected);
    if (admits !== undefined && this.scopes.isOpen && !isSettled) {
      const check = (known: Type | undefined) => this.#checkedAs(node, known, admits);
      return this.#record(node, postponed(this, node, { admits, expected, check }));
    }
    return this.#checkedAs(node, given, admits);
  }

  /**
   * Checks `node` by its kind's handler where `expected`, of a union the member `admits` takes,
   * recording it.
   */
  #checkedAs(node: CoreExpression, expected: Type | undefined, admits: Admits | undefined): Type {
    if (expected !== undefined) {
      this.expectAt(node, expected);
      if (node.kind === 'StringLiteral') {
        this.recordKey(node, expected);
      }
    }
    const guide = memberBuilt(this, node, expected, admits);
    const handle = () => handlerOf(expressionHandlers, node)(this, node, guide);
    return this.#record(node, this.scopes.handling(node, guide, handle));
  }

  inferLambda(
    node: Expression,
    parameters: Pick<FunctionType, 'parameters' | 'pack'> & Partial<Pick<FunctionType, 'context'>>,
    guide?: Type,
  ): Type {
    if (node.kind === 'Parenthesized') {
      return this.#record(node, this.inferLambda(node.expression, parameters, guide));
    }
    if (node.kind !== 'Lambda') {
      unreachable(`A ${node.kind} has no result to infer.`);
    }
    return this.#record(node, inferLambda(this, node, parameters, guide));
  }

  /**
   * Records `value` as `node`'s type as written, a recursive type never unfolded: the type a call
   * infers from it, and its static functions, are the alias's (§4.6).
   */
  #record(node: Expression, value: Type): Type {
    const type = this.chains.linked(this, node, value);
    this.#keepType(this.#records.types, node, type);
    return type;
  }

  /** Records that `expected` is what `site` is expected to be, solved once its scope is. */
  expectAt(site: ValueSite, expected: Type): void {
    this.#keepType(this.#records.expected, site, expected);
  }

  /**
   * Keeps in `table` what `record` makes of `type` for `key`, made again once its scope solves
   * `type`: the one way a record holding what a scope settles later is written, so no table or unit
   * holds the scope's handler, which reaches the checker a later revision must let go of.
   */
  readonly #keep: Keep = (table, key, type, record) => {
    const kept = (each: Type) => table.set(key, record(each));
    kept(type);
    this.scopes.recorded(type, kept);
  };

  /** Keeps `type` for `key` (`#keep`), as the function checked handles it. */
  #keepType<K>(table: Pick<PassTable<K, Type>, 'set'>, key: K, type: Type): void {
    const frame = this.functions.current;
    this.#keep(table, key, type, (each) => handledBy(this.checker, frame, each));
  }

  recordFieldRead(reading: FieldReading, read: FieldRead): void {
    this.#keep(this.fieldReads, reading, read.on, (on) => ({ ...read, on }));
  }

  typeOf(node: Expression): Type {
    return this.checkedTypeOf(node) ?? errorType;
  }

  checkedTypeOf(node: Expression): Type | undefined {
    const core = isSugar(node) ? this.sugars.coreOf(node) : undefined;
    return this.#records.types.get(core ?? node);
  }

  recordType(node: Expression, type: Type): void {
    this.#keepType(this.#records.types, node, type);
  }

  recordLookedUpOn(access: MemberAccess, type: Type): void {
    this.#keepType(this.#records.lookedUpOn, access, type);
  }

  expect(node: Expression, expected: Type | undefined): Type {
    const type = this.expression(node, expected);
    if (expected !== undefined) {
      this.fit(type, expected, node);
    }
    return type;
  }

  fit(found: Type, expected: Type, site: ValueSite, at = site.span): void {
    const refit = (from: Type, into: Type) => this.fit(from, into, site, at);
    if (this.scopes.fitsLater({ found, expected, site }, refit)) {
      return;
    }
    this.expectAt(site, expected);
    const producer = this.checker.producerOf(this.module, site, found);
    const step = reportedFit(this, producer, expected, { at, site, node: site });
    if (step === 'misfit' || !isExact(step.fit)) {
      this.#records.fits.set(site, step);
    }
  }

  readonly fitWritten: BodyContext['fitWritten'] = (producer, expected, target, at) =>
    reportedFit(this, producer, expected, { at, node: target });

  block(node: Block, expected?: Type): Type {
    return checkBlock(this, node, { kind: 'value', expected });
  }

  effectBlock(node: Block): void {
    this.scopes.suspended(() => checkBlock(this, node, { kind: 'effect' }));
  }

  statement(node: Statement | Invalid, expected?: Type): Type {
    if (node.kind !== 'Invalid') {
      this.checker.annotations.of(this.module, node, statementPlace(node));
    }
    return this.scopes.suspended(() =>
      handlerOf(statementHandlers, node)(this, node, closed(expected)),
    );
  }
  report(diagnostic: Diagnostic<AnchoredSpan>): void {
    const worded = this.sugars.worded(this, diagnostic);
    if (!this.#passes.hold(worded)) {
      this.checker.report(this.module, worded);
    }
  }

  resolveType(node: TypeNode): Type {
    return this.writtenTypes.resolved(this, node);
  }

  entityOf(name: Identifier): Entity | undefined {
    return entityInBody({ checker: this.checker, module: this.module, body: this }, name);
  }

  useEntity(name: Identifier): Entity | undefined {
    // A use of `it` is where checking chooses what it means (§6.5).
    const entity =
      namesImplicitParameter(name) && this.chosenEntityOf(name) === undefined
        ? implicitParameterUse(this, name)
        : this.entityOf(name);
    if (entity?.kind === 'variable') {
      this.functions.noteUse(this, name, entity);
      noteCallerRead(this, name, entity);
    }
    return entity;
  }

  fieldPasses(
    header: FieldLoopHeader,
    passes: readonly FieldPassType[],
    check: (pass: FieldPassType) => void,
  ): CheckedPasses {
    const { checked, inEach } = this.#passes.checkEach(
      passes,
      (pass) => this.scopes.suspended(() => check(pass)),
      (diagnostic) => this.report(diagnostic),
      (pass) => keyBinding(header, pass),
    );
    this.#records.fieldPasses.set(header, checked);
    return {
      inEach: (run) => inEach((pass, index) => this.scopes.suspended(() => run(pass, index))),
    };
  }

  recordChosen(name: Identifier, entity: Entity): void {
    this.#records.chosenEntities.set(name, entity);
  }

  recordProvisions(site: NodeOf<string>, provisions: ContextProvisions): void {
    this.#records.provisions.set(site, provisions);
  }

  chosenEntityOf(name: Identifier): Entity | undefined {
    return this.#records.chosenEntities.get(name);
  }
}
