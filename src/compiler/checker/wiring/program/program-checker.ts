/**
 * The checker of one Program: every program-wide answer, each computed once as an entry of the
 * checker's tables (foundation/structures/memo/entries/), so the checker as a whole is a function
 * of its Program (check.ts keys it on that snapshot), whatever was asked of it first.
 *
 * - Checking is lazy. A function's body is checked the first time anything needs it: its module's
 *   diagnostics, lowering, or another function inferring a result from a call to it. Each entry
 *   keeps what it reported, and a module's diagnostics are read back from what its check read
 *   (constructs/declarations/module-checks.ts), so each is reported once and found by every
 *   module it is in.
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
import type { Declaration } from '../../../syntax/declarations/index.ts';
import type { Annotation } from '../../../syntax/items.ts';
import type { VariableDeclaration } from '../../../syntax/statements/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckedConstant, TraitObjects } from '../../check.ts';
import { Bodies } from '../../constructs/declarations/bodies/index.ts';
import { BodyPasses } from '../../constructs/declarations/body-passes.ts';
import { resolveAnyType } from '../../constructs/declarations/conditions/any-types.ts';
import { Conditions } from '../../constructs/declarations/conditions/index.ts';
import { ConstantChecks } from '../../constructs/declarations/constants/constants.ts';
import { ContextConstantChecks } from '../../constructs/declarations/constants/context-constants.ts';
import { Expansion } from '../../constructs/declarations/expansion/functions.ts';
import { FunctionContexts } from '../../constructs/declarations/functions/contexts/contexts.ts';
import { DeclaredOverloads } from '../../constructs/declarations/functions/declared-overloads.ts';
import { FunctionChecks } from '../../constructs/declarations/functions/functions.ts';
import { Parameters } from '../../constructs/declarations/functions/parameters.ts';
import { Layouts } from '../../constructs/declarations/layout/index.ts';
import { ModuleChecks } from '../../constructs/declarations/module-checks.ts';
import { NotedChecks } from '../../constructs/declarations/noted-checks/index.ts';
import type { ContextRecords } from '../../contexts/body/pass-records.ts';
import type {
  CheckerContext,
  CheckerNote,
  CheckNote,
  NotedCheck,
  ProgramInputs,
} from '../../contexts/context.ts';
import type { CheckerDiagnostic } from '../../contexts/diagnostic-about.ts';
import type { RootGoals } from '../../contexts/goals.ts';
import type { DeclaredOverloadSets } from '../../contexts/overload-sets.ts';
import type { HeldBodies } from '../../contexts/passes/holding-body.ts';
import { withSynthesizedNames } from '../../contexts/synthesized.ts';
import { Lookup } from '../../lookup/lookup.ts';
import { closureTypeOf } from '../../resolution/choosing/function-values.ts';
import { rootSearch } from '../../resolution/conformance/conformance.ts';
import { traitObjectsOf } from '../../resolution/conformance/trait-objects.ts';
import { programRootGoals } from '../../resolution/conformance/witnesses/root-goals.ts';
import { Annotations } from '../../rules/annotations/index.ts';
import { JsonForms } from '../../rules/boundary/json-forms.ts';
import { startInstancesOf } from '../../rules/boundary/start-instances.ts';
import { programDisposals } from '../../rules/disposal/disposal-entries.ts';
import { DurableKeys } from '../../rules/durable-keys/index.ts';
import { programFlows } from '../../rules/flow/function-code.ts';
import { Lifetimes } from '../../rules/lifetimes/lifetimes.ts';
import { externHeldOf, keepsOf } from '../../rules/lifetimes/type-facts/externs.ts';
import { reachedCallsQuery } from '../../rules/reach/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { StartInstance, StartName } from '../../surface/calls/start-names.ts';
import type {
  ConstantEvaluator,
  ConstantEvaluatorOf,
} from '../../surface/declared/constants/constant-evaluator.ts';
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
import { BodyChecks } from './body-checks.ts';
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
  /** How the app computes constants' calls (constant-evaluator.ts); none reports each as needing it. */
  readonly evaluatorOf?: ConstantEvaluatorOf | undefined;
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
  readonly expandingRunBy: CheckerContext['expandingRunBy'];
  readonly disposalOf: CheckerContext['disposalOf'];
  readonly disposeKindsOf: CheckerContext['disposeKindsOf'];
  readonly externHeldOf: CheckerContext['externHeldOf'] = (type) => externHeldOf(this, type);
  readonly keepsOf: CheckerContext['keepsOf'] = (declaration) => keepsOf(this, declaration);
  readonly bodyFlowOf: CheckerContext['bodyFlowOf'];
  readonly defaultFlowsOf: CheckerContext['defaultFlowsOf'];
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
  readonly #bodyChecks = new BodyChecks(this);
  readonly #constants: ConstantChecks;
  readonly contextConstants: ContextConstantChecks;
  readonly #layouts: Layouts;
  readonly #parameters: Parameters;
  /** Each function's context, declared and solved. */
  readonly #contexts: FunctionContexts;
  readonly aliasedType: CheckerContext['aliasedType'] = (alias) => this.#bodies.aliasedType(alias);
  readonly defaultTypeOf: CheckerContext['defaultTypeOf'] = (parameter) =>
    this.#bodies.defaultTypeOf(parameter);
  readonly keys = new DurableKeys(this);
  readonly #bodies: Bodies;
  readonly #overloads: DeclaredOverloads;
  readonly startInstance: (name: StartName) => StartInstance;
  readonly #conditions: Conditions;
  readonly #notedChecks: NotedChecks;
  readonly #moduleChecks: ModuleChecks;
  readonly annotations: Annotations;
  /** Each annotation's value, checked in two passes as any body is. */
  readonly #annotationBodies: BodyPasses<Annotation, ModuleId>;
  readonly functionAliasOf: CheckerContext['functionAliasOf'] = (declaration) =>
    this.#functions.functionAliasOf(declaration);
  readonly json: JsonForms;
  readonly traitObjects: TraitObjects;
  readonly rootGoals: RootGoals;
  readonly lookup: Lookup;
  readonly lifetimes: Lifetimes;
  /** Made with the checker: a constant taken over replays its reads of the evaluator's tables. */
  readonly constantEvaluator: ConstantEvaluator | undefined;

  /** What each body's provisional pass recorded. */
  readonly #contextRecords: HeldBodies<ContextRecords> = {
    functionBody: (declaration) => this.#functions.contextRecordsOf(declaration),
    defaults: (declaration) => this.#parameters.contextRecordsOf(declaration),
    constant: (declaration) => this.#constants.contextRecordsOf(declaration),
    contextConstant: (declaration) => this.contextConstants.contextRecordsOf(declaration),
    annotation: (module, annotation) =>
      this.#annotationBodies.provisional(annotation, module).records,
  };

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
    ({ bodyFlowOf: this.bodyFlowOf, defaultFlowsOf: this.defaultFlowsOf } = programFlows(this));
    this.sendabilityOf = programSendability(this);
    this.#bodies = new Bodies(this);
    this.#layouts = new Layouts(this);
    ({ typeRules: this.typeRules, fitting: this.fitting } = programTypeRules(this, this.#layouts));
    ({
      functions: this.#functions,
      constants: this.#constants,
      contextConstants: this.contextConstants,
      parameters: this.#parameters,
    } = this.#declarationChecks());
    this.#contexts = new FunctionContexts(this, this.#contextRecords);
    this.#overloads = new DeclaredOverloads(this);
    this.#conditions = new Conditions(this, this.bindings.declarationModuleOf);
    this.#notedChecks = new NotedChecks(this);
    this.startInstance = startInstancesOf(this);
    this.lifetimes = new Lifetimes(this);
    const expansion = new Expansion(this);
    this.expandingRunBy = (functions, run) => expansion.expandingRunBy(functions, run);
    this.#moduleChecks = new ModuleChecks(
      this,
      moduleRulesOf(this, { expansion, notedChecks: this.#notedChecks, lifetimes: this.lifetimes }),
    );
    this.#annotationBodies = new BodyPasses(this, this.#bodyChecks.annotationBodies);
    this.annotations = new Annotations({ checker: this, bodies: this.#annotationBodies });
    this.json = new JsonForms({ checker: this, annotations: this.annotations });
    this.traitObjects = traitObjectsOf(this);
    this.rootGoals = programRootGoals(this, rootSearch);
    this.lookup = new Lookup(this);
    this.reachedCalls = reachedCallsQuery(this);
    this.constantEvaluator = options.evaluatorOf?.(this, this.entries);
  }

  /** The declaration checkers, each checking its bodies through `#bodyChecks`. */
  #declarationChecks() {
    return {
      functions: new FunctionChecks({
        checker: this,
        checkBody: (...read) => this.#bodyChecks.checkFunction(...read),
      }),
      constants: new ConstantChecks({
        checker: this,
        moduleOfItem: (node) => this.bindings.itemModuleOf(node),
        checkConstant: (...read) => this.#bodyChecks.checkConstant(...read),
        checkValue: (module, value) => this.#bodyChecks.checkValue(module, value),
      }),
      contextConstants: new ContextConstantChecks(this, (...read) =>
        this.#bodyChecks.checkInitializer(...read),
      ),
      parameters: new Parameters({
        checker: this,
        withDefaults: (...read) => this.#bodyChecks.withDefaults(...read),
      }),
    };
  }

  readonly reachesDisposable = (type: Type): boolean => this.lifetimes.reachesDisposable(type);
  readonly diagnosticsOf = (module: ModuleId) => this.#moduleChecks.diagnosticsOf(module);
  readonly diagnosticsReachedIn = (module: ModuleId, from: readonly ModuleId[]) =>
    this.#moduleChecks.diagnosticsReachedIn(module, from);
  readonly usedCode = () => this.#moduleChecks.usedCode();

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
    this.#contexts.declaredContextOf(declaration);
  readonly contextParameterOf: CheckerContext['contextParameterOf'] = (declaration) =>
    this.#contexts.contextParameterOf(declaration);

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

  checkNoted(module: ModuleId): void {
    this.#notedChecks.checkNoted(module);
  }

  runNotedCheck(note: CheckNote): void {
    this.#notedChecks.runNoted(note);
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

  constantTypeNamed(module: ModuleId, name: Identifier): Type | undefined {
    return this.#constants.constantTypeNamed(module, name);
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
