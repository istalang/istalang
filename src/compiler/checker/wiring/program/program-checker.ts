/**
 * The checker of one Program: every program-wide answer, each computed once as an entry of the
 * checker's tables (foundation/structures/memo/entries/), so the checker as a whole is a function
 * of its Program (check.ts keys it on that snapshot), whatever was asked of it first.
 *
 * - Checking is lazy. A function's body is checked the first time anything needs it: its module's
 *   diagnostics, lowering, or another function inferring a result from a call to it. Each entry
 *   keeps what it reported, and a module's diagnostics are read back from what its check read
 *   (constructs/declarations/module-checks.ts), so each is reported once and found by every module
 *   it is in.
 * - A top-level constant is checked the same lazy way, and one reached while it is being checked
 *   is defined through itself (§5.1).
 * - What one kind of declaration needs lives in a unit beside its rules, which this class composes
 *   (constructs/declarations/: functions, constants, layouts, parameters, aliases, static
 *   functions, type parameters; program-type-rules.ts: the type rules and fitting; rules/:
 *   expansion), as BodyChecker composes a body's units.
 * - Items checked by their module are its top-level items and a trait's members; type parameters
 *   resolve their constraints in the module declaring them (program-inputs.ts).
 * - Entries survive an edit when all their recorded inputs agree. Read Program and Bindings
 *   through program-inputs.ts so each entry records what its answer depends on.
 */

import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { isPrivate } from '../../../../foundation/language/names/naming.ts';
import { Entries } from '../../../../foundation/structures/memo/entries/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { bindProgram } from '../../../binder/bind.ts';
import type { Bindings } from '../../../binder/bindings.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Program } from '../../../program/program.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type {
  ContextConstantDeclaration,
  Declaration,
} from '../../../syntax/declarations/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import { awaits } from '../../../syntax/tokens/words/qualifiers.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckedConstant, TraitObjects } from '../../check.ts';
import { Bodies } from '../../constructs/declarations/bodies/index.ts';
import { resolveAnyType } from '../../constructs/declarations/conditions/any-types.ts';
import { Conditions } from '../../constructs/declarations/conditions/index.ts';
import { ConstantChecks } from '../../constructs/declarations/constants/constants.ts';
import { ContextConstantChecks } from '../../constructs/declarations/constants/context-constants.ts';
import { DeclaredOverloads } from '../../constructs/declarations/functions/declared-overloads.ts';
import { FunctionChecks } from '../../constructs/declarations/functions/functions.ts';
import {
  type DefaultsBody,
  Parameters,
} from '../../constructs/declarations/functions/parameters.ts';
import { Layouts } from '../../constructs/declarations/layout/index.ts';
import { ModuleChecks } from '../../constructs/declarations/module-checks.ts';
import { NotedChecks } from '../../constructs/declarations/noted-checks/index.ts';
import { settledChecks } from '../../constructs/narrowing/loop-turns.ts';
import type {
  CheckerContext,
  CheckerNote,
  NotedCheck,
  ProgramInputs,
} from '../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';
import type { RootGoals } from '../../contexts/goals.ts';
import type { DeclaredOverloadSets } from '../../contexts/overload-sets.ts';
import { withSynthesizedNames } from '../../contexts/synthesized.ts';
import { Lookup } from '../../lookup/lookup.ts';
import { closureTypeOf } from '../../resolution/choosing/function-values.ts';
import { rootSearch } from '../../resolution/conformance/conformance.ts';
import { traitObjectsOf } from '../../resolution/conformance/trait-objects.ts';
import { programRootGoals } from '../../resolution/conformance/witnesses/root-goals.ts';
import { Annotations } from '../../rules/annotations/index.ts';
import { JsonForms } from '../../rules/boundary/json-forms.ts';
import { startInstancesOf } from '../../rules/boundary/start-instances.ts';
import { CallerKeys } from '../../rules/callers/caller-keys.ts';
import { programDisposals } from '../../rules/disposal/disposal-entries.ts';
import { Lifetimes } from '../../rules/lifetimes/lifetimes.ts';
import { externHeldOf, keepsOf } from '../../rules/lifetimes/type-facts/externs.ts';
import { reachedCallsQuery } from '../../rules/reach/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { StartInstance, StartName } from '../../surface/calls/start-names.ts';
import { type Fit, type Fitting, fitOf, matchConversion } from '../../types/fitting/fit/index.ts';
import type { TypedProducer } from '../../types/fitting/producer.ts';
import { typeKeys } from '../../types/identity/type-keys/index.ts';
import { programKinds } from '../../types/properties/kind-entries.ts';
import { boundKindsOf } from '../../types/traits/derived/data-kind.ts';
import { programSendability } from '../../types/traits/derived/sendability-entries.ts';
import { traitRecordsOf } from '../../types/traits/trait-record.ts';
import type { NominalType, Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { cellTypeOf } from '../../types/type/well-known.ts';
import { literalKey } from '../../types/written/keys/literal-key.ts';
import type { TypeMatchQueries } from '../../types/written/matches/type-match.ts';
import { type ResolvedTypes, resolvedTypesOf } from '../../types/written/resolved-type-entries.ts';
import { BodyChecker } from '../body/body-checker/index.ts';
import type { BodyRoots } from '../body/body-checker/roots.ts';
import type { BodyKind } from '../body/body-kinds.ts';
import { moduleRulesOf } from './module-rules.ts';
import { isStdInput, programInputs, recordedBindings } from './program-inputs.ts';
import { programTypeRules } from './program-type-rules.ts';
import { standardNames } from './standard-names.ts';
import { valueProducers } from './value-producers.ts';

/** What a checker is made with, beside its program. */
export interface CheckerOptions {
  /**
   * The checker of an earlier snapshot, whose entries this one takes over where what they read
   * answers alike; making this one lets go of that checker's own previous, so at most two
   * revisions' tables are held.
   */
  readonly previous?: ProgramChecker | undefined;
  /**
   * Whether no later snapshot is made from this one, as for an edit tried out and dropped: it
   * takes over from `previous` keeping that checker's own previous, which later checkers still take
   * over from.
   */
  readonly tentative?: boolean | undefined;
  /** Called each time an entry is computed rather than taken over: a seam for tests to count. */
  readonly observe?: ((table: string, key: unknown) => void) | undefined;
}

export class ProgramChecker implements CheckerContext {
  readonly program: Program;
  readonly typeKeys = typeKeys;
  readonly entries: Entries<CheckerNote>;
  readonly typeRules: TypeRules;
  readonly fitting: Fitting;
  readonly bindings: Bindings;
  readonly wellKnownEntity: CheckerContext['wellKnownEntity'];
  readonly wellKnownType: CheckerContext['wellKnownType'];
  readonly languageFunctions: CheckerContext['languageFunctions'];
  readonly producerOf: CheckerContext['producerOf'];
  readonly inputs: ProgramInputs;
  readonly moduleOf = (declaration: Declaration | VariableDeclaration | TypeBinder): ModuleId =>
    this.bindings.declarationModuleOf(declaration) ??
    unreachable(`No module holds the ${declaration.kind} at ${declaration.span.from}.`);
  readonly literalKey: CheckerContext['literalKey'] = (module, source, name) =>
    literalKey(this, module, source, name);
  readonly canNameField: CheckerContext['canNameField'] = (module, owner, name) =>
    !isPrivate(name) || owner === undefined || this.inputs.mayNamePrivate(module, owner);
  readonly isStd: (module: ModuleId | undefined) => boolean;
  readonly blockOf: CheckerContext['blockOf'] = (m, d) => this.inputs.bodyOf(m, d);
  readonly #resolvedTypes: ResolvedTypes;
  readonly traitRecordOf: CheckerContext['traitRecordOf'];
  readonly reachedCalls: CheckerContext['reachedCalls'];
  readonly disposalOf: CheckerContext['disposalOf'];
  readonly disposeKindsOf: CheckerContext['disposeKindsOf'];
  readonly externHeldOf: CheckerContext['externHeldOf'] = (type) => externHeldOf(this, type);
  readonly keepsOf: CheckerContext['keepsOf'] = (declaration) => keepsOf(this, declaration);
  readonly markOf: CheckerContext['markOf'];
  readonly closureTypeOf: CheckerContext['closureTypeOf'] = (c, t) => closureTypeOf(this, c, t);
  readonly valueKindsOf: CheckerContext['valueKindsOf'];
  readonly boundKindsOf: CheckerContext['boundKindsOf'] = (type) => boundKindsOf(this, type);
  readonly sendabilityOf: CheckerContext['sendabilityOf'];
  readonly fieldsOf: CheckerContext['fieldsOf'] = (type) => this.#layouts.fieldsOf(type);
  readonly fieldNamed: CheckerContext['fieldNamed'] = (type, name) =>
    this.#layouts.fieldNamed(type, name);
  readonly variantsOf: CheckerContext['variantsOf'] = (type) => this.#layouts.variantsOf(type);
  readonly fieldNamesOf: CheckerContext['fieldNamesOf'] = (t) => this.#layouts.fieldNamesOf(t);

  readonly linkedValueOf: CheckerContext['linkedValueOf'] = (type) =>
    this.#layouts.linkedValueOf(type);

  readonly sharedValueOf: CheckerContext['sharedValueOf'] = (type) =>
    this.#layouts.sharedValueOf(type);
  readonly declaredFieldsOf: CheckerContext['declaredFieldsOf'] = (declaration) =>
    this.#layouts.declaredFieldsOf(declaration);
  readonly openSpreadOf: CheckerContext['openSpreadOf'] = (t) => this.#layouts.openSpreadOf(t);
  readonly declaredVariantsOf: CheckerContext['declaredVariantsOf'] = (declaration) =>
    this.#layouts.declaredVariantsOf(declaration);
  readonly isEndlessField: CheckerContext['isEndlessField'] = (declaration, field) =>
    this.#layouts.isEndlessField(declaration, field);
  readonly #functions: FunctionChecks;
  readonly #constants: ConstantChecks;
  readonly contextConstants: ContextConstantChecks;
  readonly #layouts: Layouts;
  readonly #parameters: Parameters;
  readonly aliasedType: CheckerContext['aliasedType'] = (alias) => this.#bodies.aliasedType(alias);
  readonly defaultTypeOf: CheckerContext['defaultTypeOf'] = (parameter) =>
    this.#bodies.defaultTypeOf(parameter);
  readonly callers = new CallerKeys(this);
  readonly #bodies: Bodies;
  readonly #overloads: DeclaredOverloads;
  readonly startInstance: (name: StartName) => StartInstance;
  readonly #conditions: Conditions;
  readonly #notedChecks: NotedChecks;
  readonly #moduleChecks: ModuleChecks;
  readonly annotations: Annotations;
  readonly functionAliasOf: CheckerContext['functionAliasOf'] = (declaration) =>
    this.#functions.functionAliasOf(declaration);
  readonly json: JsonForms;
  readonly traitObjects: TraitObjects;
  readonly rootGoals: RootGoals;
  readonly lookup: Lookup;
  readonly lifetimes: Lifetimes;

  constructor(program: Program, options: CheckerOptions = {}) {
    this.program = program;
    this.entries = revisionEntries(options);
    const bindings = bindProgram(program);
    this.bindings = withSynthesizedNames(recordedBindings(this.entries, bindings));
    this.inputs = programInputs(this.entries, program, bindings);
    this.producerOf = valueProducers(this.entries, this.bindings);
    ({
      wellKnownEntity: this.wellKnownEntity,
      wellKnownType: this.wellKnownType,
      languageFunctions: this.languageFunctions,
    } = standardNames(this.inputs, this.bindings));
    this.isStd = isStdInput(this.entries, program);
    this.#resolvedTypes = resolvedTypesOf(this);
    this.traitRecordOf = traitRecordsOf(this);
    ({ disposalOf: this.disposalOf, disposeKindsOf: this.disposeKindsOf } = programDisposals(this));
    ({ markOf: this.markOf, valueKindsOf: this.valueKindsOf } = programKinds(this));
    this.sendabilityOf = programSendability(this);
    this.#bodies = new Bodies(this);
    this.#layouts = new Layouts(this);
    ({ typeRules: this.typeRules, fitting: this.fitting } = programTypeRules(this, this.#layouts));
    this.#functions = new FunctionChecks({
      checker: this,
      checkBody: (module, declaration, declared) => this.#checkBody(module, declaration, declared),
    });
    this.#constants = new ConstantChecks({
      checker: this,
      moduleOfItem: (node) => this.bindings.itemModuleOf(node),
      checkConstant: (module, declaration, declared) =>
        this.#valueBody(module, declared, undefined, (roots) => roots.checkConstant(declaration)),
      checkValue: (module, value) => this.#checkValue(module, value),
    });
    this.contextConstants = new ContextConstantChecks(this, (module, declared, within, value) =>
      this.#checkValue(module, value, declared, within),
    );
    this.#parameters = new Parameters({
      checker: this,
      withDefaults: (declaration, check) => this.#withDefaults(declaration, check),
    });
    this.#overloads = new DeclaredOverloads(this);
    this.#conditions = new Conditions(this, this.bindings.declarationModuleOf);
    this.#notedChecks = new NotedChecks(this);
    this.startInstance = startInstancesOf(this, (module) => this.#notedChecks.checkNoted(module));
    this.lifetimes = new Lifetimes(this);
    this.#moduleChecks = new ModuleChecks(
      this,
      moduleRulesOf(this, { notedChecks: this.#notedChecks, lifetimes: this.lifetimes }),
    );
    this.annotations = new Annotations({ checker: this, checkValue: this.#checkValue.bind(this) });
    this.json = new JsonForms({ checker: this, annotations: this.annotations });
    this.traitObjects = traitObjectsOf(this);
    this.rootGoals = programRootGoals(this, rootSearch);
    this.lookup = new Lookup(this);
    this.reachedCalls = reachedCallsQuery(this);
  }

  readonly reachesDisposable = (type: Type): boolean => this.lifetimes.reachesDisposable(type);
  readonly diagnosticsOf = (module: ModuleId) => this.#moduleChecks.diagnosticsOf(module);
  readonly diagnosticsReachedIn = (module: ModuleId, from: readonly ModuleId[]) =>
    this.#moduleChecks.diagnosticsReachedIn(module, from);

  /** Checks a function's body, which must produce `declaredResult` if given. */
  #checkBody(
    module: ModuleId,
    declaration: FunctionDeclaration,
    declaredResult: Type | undefined,
  ): CheckedBody {
    const isAsync = awaits(declaration.qualifiers);
    const body =
      this.inputs.bodyOf(module, declaration) ??
      unreachable('A function with no body had its body checked.');
    const kind: BodyKind = { kind: 'function', declaration, isAsync, declaredResult };
    return this.#checked(module, kind, (roots) => roots.checkFunction(body, declaration));
  }

  /**
   * What `check` gives of a body checking a value of its own: a constant's, an annotation's, or
   * one checked `within` a function, its defaults or a context constant's initializer.
   */
  #valueBody<Result>(
    module: ModuleId,
    declaredResult: Type | undefined,
    within: FunctionDeclaration | ContextConstantDeclaration | undefined,
    check: (roots: BodyRoots) => Result,
  ): Result {
    return this.#checked(module, { kind: 'value', declaredResult, within }, check);
  }

  /** `value`, a value of its own in `module`, checked as `#valueBody` says against `declared`. */
  #checkValue(
    module: ModuleId,
    value: Expression,
    declared?: Type,
    within?: FunctionDeclaration | ContextConstantDeclaration,
  ): CheckedBody {
    return this.#valueBody(module, declared, within, (roots) => roots.checkValue(value));
  }

  /** What `check` gives of the body a function's defaults are checked in, each seeing those before it. */
  #withDefaults<Result>(
    declaration: FunctionDeclaration,
    check: (body: DefaultsBody) => Result,
  ): Result {
    return this.#valueBody(this.moduleOf(declaration), undefined, declaration, (roots) =>
      check(roots.parameterDefaults()),
    );
  }

  /**
   * What `check` gives of a body of `kind` in `module`, checked from its roots by a body checker of
   * its own, again until its loops' turns settle (constructs/narrowing/loop-turns.ts).
   */
  #checked<Result>(module: ModuleId, kind: BodyKind, check: (roots: BodyRoots) => Result): Result {
    return settledChecks(
      this.typeRules,
      (work, keeps) => this.entries.tentatively(work, keeps),
      (turns) => check(new BodyChecker(this, module, kind, turns).roots),
    );
  }

  report(module: ModuleId, diagnostic: CheckerDiagnostic): void {
    this.entries.note({ kind: 'diagnostic', module, diagnostic });
  }

  errorCount(): number {
    return this.entries
      .notesMade()
      .filter((note) => note.kind === 'diagnostic' && isError(note.diagnostic)).length;
  }

  /** Each type node resolves once: in its own module, it always denotes the same type. */
  resolveType(module: ModuleId, node: TypeNode): Type {
    return this.#resolvedTypes.get(node, module);
  }

  resolvedTypeOf(node: TypeNode): Type | undefined {
    return this.#resolvedTypes.computed(node);
  }

  anyTypeOf(
    module: ModuleId,
    operands: readonly TypeNode[],
    argumentType: (argument: TypeNode) => Type,
  ): Type {
    return resolveAnyType(this, module, operands, argumentType);
  }

  readonly parametersOf: CheckerContext['parametersOf'] = (declaration) =>
    this.#parameters.parametersOf(declaration);
  readonly declaredContextOf: CheckerContext['declaredContextOf'] = (declaration) =>
    this.#parameters.contexts.declaredContextOf(declaration);
  readonly contextParameterOf: CheckerContext['contextParameterOf'] = (declaration) =>
    this.#parameters.contexts.contextParameterOf(declaration);

  readonly typingDefaults = (): boolean => this.#parameters.typingDefaults();
  readonly typingDefaultOf: CheckerContext['typingDefaultOf'] = (parameter) =>
    this.#parameters.typingDefaultOf(parameter);
  readonly defaultedTypeOf: CheckerContext['defaultedTypeOf'] = (declaration, parameter) =>
    this.#parameters.defaultedTypeOf(declaration, parameter);

  defaultsOf(declaration: FunctionDeclaration): CheckedBody | undefined {
    return this.#parameters.defaultsOf(declaration);
  }

  readonly cellOf = (type: Type): NominalType => cellTypeOf(this, type);

  /**
   * An arrow, so the relation can be passed around on its own (constructs/agreement/agreement.ts).
   */
  readonly fitOf = (found: Type, expected: Type): Fit | undefined =>
    fitOf(found, expected, this.fitting);
  readonly fitValue = (producer: TypedProducer, expected: Type): Fit | undefined =>
    matchConversion(producer, expected, this.fitting);

  readonly conditionOf: CheckerContext['conditionOf'] = (binder, stage, resolve) =>
    this.#conditions.conditionOf(binder, stage, resolve);
  readonly declaredShapeOf: CheckerContext['declaredShapeOf'] = (declaration) =>
    this.#conditions.declaredShapeOf(declaration);
  readonly extendedTraitsOf: CheckerContext['extendedTraitsOf'] = (declaration) =>
    this.#conditions.extendedTraitsOf(declaration);
  readonly nestedConditionOf: CheckerContext['nestedConditionOf'] = (key, stage) =>
    this.#conditions.nestedConditionOf(key, stage);

  noteCheck(module: ModuleId, check: NotedCheck): void {
    this.#notedChecks.noteCheck(module, check);
  }

  overloadSetsIn(module: ModuleId): DeclaredOverloadSets {
    return this.#overloads.in(module);
  }

  get typeMatches(): TypeMatchQueries {
    return this.#bodies;
  }

  resultOf(declaration: FunctionDeclaration): Type {
    return this.#functions.resultOf(declaration);
  }

  bodyOf(declaration: FunctionDeclaration): CheckedBody | undefined {
    return this.#functions.bodyOf(declaration);
  }

  constantOf(declaration: VariableDeclaration): CheckedConstant | undefined {
    return this.#constants.constantOf(declaration);
  }

  constantBodyOf(declaration: VariableDeclaration): CheckedBody | undefined {
    return this.#constants.bodyOf(declaration);
  }

  constantNamed(module: ModuleId, name: Identifier): CheckedConstant | undefined {
    return this.#constants.constantNamed(module, name);
  }

  namedValueType(module: ModuleId, name: Identifier): Type {
    return this.#constants.namedValueType(module, name);
  }

  topLevelFunctions(module: ModuleId, name: string): readonly FunctionDeclaration[] {
    return this.#overloads.topLevel(module, name);
  }

  overloadsOf(declaration: FunctionDeclaration): readonly FunctionDeclaration[] {
    return this.#overloads.overloadsOf(this.moduleOf(declaration), declaration);
  }

  checkItem(module: ModuleId, item: Declaration): void {
    this.#moduleChecks.checkItem(module, item);
  }
}

/** A tentative edit keeps the previous revision available for the next real edit. */
function revisionEntries({ previous, tentative, observe }: CheckerOptions): Entries<CheckerNote> {
  if (!tentative) {
    previous?.entries.release();
  }
  return new Entries<CheckerNote>({ previous: previous?.entries, observe });
}
