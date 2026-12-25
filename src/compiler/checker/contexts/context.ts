/**
 * The program-wide context checking runs in, as an interface, so per-construct modules depend on
 * it and never on each other or on the class implementing it (program-checker.ts). This is the
 * same seam the parser's grammar and the binder's local binder use: construct modules recurse
 * through the context, and the wiring lives in one place.
 *
 * - `CheckerContext` answers program-wide questions, each memoized per Program: what later phases
 *   read (../check.ts), plus reporting, type nodes' types, and the prelude's types and functions.
 * - One body is checked in a `BodyContext` (body/body-context.ts), which asks this one.
 *
 * This contract names nothing above the type model, so no folder reaches another through it
 * (.dependency-cruiser.mjs).
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type {
  LanguageModule,
  WellKnownDeclaration,
} from '../../../foundation/language/well-known/index.ts';
import type { Entries } from '../../../foundation/structures/memo/entries/index.ts';
import type { VariantEntity, VariantsEntity } from '../../binder/entities/types.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { PackageIdentity } from '../../program/program.ts';
import type { StdLiterals } from '../../program/std-literals.ts';
import type { NominalDeclaration } from '../../syntax/declarations/associated-types.ts';
import type { GenericDeclaration, TypeBinder } from '../../syntax/declarations/binders.ts';
import type { DeclaringField } from '../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { Declaration } from '../../syntax/declarations/index.ts';
import type { DeclaredStruct } from '../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  ShapeDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
} from '../../syntax/declarations/type-declarations.ts';
import type { Parameter } from '../../syntax/expressions/closures/parameters.ts';
import type { Annotation } from '../../syntax/items.ts';
import type { Block } from '../../syntax/statements/index.ts';
import type { SyntaxNode, SyntaxTree } from '../../syntax/tree/index.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import type { Checker } from '../check.ts';
import type { ValueSite } from '../surface/body/checked-fit.ts';
import type { ReachedCall } from '../surface/calls/call-walks.ts';
import type { ExpansionRun } from '../surface/calls/expansion-run.ts';
import type {
  AnnotationQueries,
  CheckedAnnotation,
  Known,
} from '../surface/declared/annotations/checked-annotation.ts';
import type { VariantMember } from '../surface/declared/checked-layout.ts';
import type { ConstantEvaluator } from '../surface/declared/constants/constant-evaluator.ts';
import type { JsonCodecs } from '../surface/declared/json-form.ts';
import type { FunctionFlows } from '../surface/flow/function-flows.ts';
import type { Fit, Fitting } from '../types/fitting/fit/index.ts';
import type { TypedProducer } from '../types/fitting/producer.ts';
import type { Substitution } from '../types/parts/substitution.ts';
import type { Condition, ConditionStage, Shape } from '../types/type/conditions/conditions.ts';
import type { FieldMember, NestedCondition, TraitBound, Type } from '../types/type/index.ts';
import type { Trait } from '../types/type/traits/trait.ts';
import type { TraitRecord } from '../types/type/traits/trait-record.ts';
import type { TypeMatchQueries } from '../types/written/matches/type-match.ts';
import type { CheckerDiagnostic } from './diagnostic-about.ts';
import type { RootGoals, SoughtWitness } from './goals.ts';
import type { DeclaredOverloadSets } from './overload-sets.ts';

/** A declaration an instantiation gives type arguments: a function, a nominal type or an alias. */
export type Instantiable = FunctionDeclaration | NominalDeclaration | TypeAliasDeclaration;

/**
 * What a use at `at` must pass once its module is checked: an instantiation's `typeArguments`
 * giving `parameter` an argument meeting its bounds (§8.1), or giving `declaration` arguments every
 * type `match` it reaches reduces for (§4.6) and every entry into an `any` type it reaches still
 * fits (§8.3); a trait bound written after `any` being object safe (§8.3); or a witness sought there
 * passing over no function of the module that would meet it (§8.2).
 */
export type NotedCheck =
  | ({ readonly kind: 'witness'; readonly at: AnchoredSpan } & SoughtWitness)
  | {
      readonly kind: 'meets';
      readonly at: AnchoredSpan;
      readonly parameter: TypeBinder;
      readonly typeArguments: Substitution;
    }
  | {
      readonly kind: 'instantiates';
      readonly at: AnchoredSpan;
      readonly declaration: Instantiable;
      readonly typeArguments: Substitution;
    }
  | { readonly kind: 'objectSafe'; readonly at: AnchoredSpan; readonly traitBound: TraitBound }
  | {
      readonly kind: 'inhabited';
      readonly at: AnchoredSpan;
      readonly meet: Type;
      /** The types written as its parts, which the report spells (the meet may be `Never`). */
      readonly parts: readonly Type[];
    };

/**
 * What an entry notes while it computes (foundation/structures/memo/entries/): a diagnostic
 * reported in a module, a check or annotated use to run once that module’s declarations settle, or
 * code a constant's value ran.
 */
export type CheckerNote =
  | {
      readonly kind: 'diagnostic';
      readonly module: ModuleId;
      readonly diagnostic: CheckerDiagnostic;
    }
  | {
      readonly kind: 'annotatedUse';
      readonly module: ModuleId;
      readonly span: AnchoredSpan;
      readonly declaration: FunctionDeclaration;
    }
  | ConstantRunNote
  | CheckNote;

/** Top-level items of one module, in source order: all of them, or those a rule is asked of. */
export type ModuleItems = SyntaxTree['root']['items'];

/** An item whose code computing the constant at `at` of `module` lowered to run (§5.1). */
interface ConstantRunNote {
  readonly kind: 'constantRun';
  readonly module: ModuleId;
  readonly at: AnchoredSpan;
  readonly ran: { readonly module: ModuleId; readonly item: Declaration };
}

/** A noted check to run once `module` is checked. */
export interface CheckNote {
  readonly kind: 'check';
  readonly module: ModuleId;
  readonly check: NotedCheck;
}

/**
 * What checking reads of its Program, each answer recorded in the entry computing now
 * (program-inputs.ts), so an entry depends only on the parts it read. Checking reads a program
 * through these alone, never through `program`.
 */
export interface ProgramInputs {
  readonly mayNamePrivate: (reader: ModuleId, owner: ModuleId) => boolean;
  /** Whether `module` is a test module (§18), as the program loaded it. */
  readonly isTestModule: (module: ModuleId) => boolean;
  /** Whether `reader` may import `imported` (program/import-rules.ts `importRefusal`). */
  readonly mayImport: (reader: ModuleId, imported: ModuleId) => boolean;
  /** The package the copy holding `module` is a copy of, as the program's packages give. */
  readonly packageOf: (module: ModuleId) => PackageIdentity | undefined;
  readonly stdLiterals: () => StdLiterals;
  /** `module`'s top-level items, as its tree holds them. */
  readonly itemsOf: (module: ModuleId) => ModuleItems;
  /** The modules `module`'s imports name. */
  readonly importedBy: (module: ModuleId) => readonly ModuleId[];
  /** Every module of the program, in one order. */
  readonly modules: () => readonly ModuleId[];
  /** The std module the language refers to as `role`; undefined when the program lacks it. */
  readonly role: (role: LanguageModule) => ModuleId | undefined;
  /**
   * Whether an app reads `module` as data, without running code (`Program.dataModules`), so its
   * constants call no function (§13.2).
   */
  readonly isDataModule: (module: ModuleId) => boolean;
  /** `module`'s tree, which tools walk up from a node; checking reads `itemsOf`. */
  readonly treeOf: (module: ModuleId) => SyntaxTree;
  /** Where each path `module` imports by that names no one module starts. */
  readonly unloadedImportsIn: (module: ModuleId) => readonly number[];
  /** The body of `declaration`, a function of `module`, read apart from the rest of its tree. */
  readonly bodyOf: (module: ModuleId, declaration: FunctionDeclaration) => Block | undefined;
  /**
   * Whether the declaration supplies code or an extern, independent of its body contents and
   * metadata.
   */
  readonly hasImplementation: (module: ModuleId, declaration: FunctionDeclaration) => boolean;
  /**
   * The nodes holding `node` of `module`, from `node` out to its top-level item; none outside
   * every item. An edit leaving that item alike keeps each, so they answer alike.
   */
  readonly holdersOf: (module: ModuleId, node: SyntaxNode) => readonly SyntaxNode[];
  /**
   * The first variant `naming` may be (§5.3) declared by one of `enums`, in the order the program
   * lists its variants: what the bare name expecting those enums chooses.
   */
  readonly variantNamed: (
    naming: VariantsEntity,
    enums: readonly EnumDeclaration[],
  ) => VariantEntity | undefined;
  /**
   * The variants `naming` may be whose enum its module's top level names, through which the bare
   * name can be qualified: a module's own answer, whatever enums other modules declare.
   */
  readonly variantsQualifiableIn: (naming: VariantsEntity) => readonly VariantEntity[];
}

/**
 * Where a body is checked, as a rule over types applied there reads it: the program-wide services,
 * the module, and where it reports (body/body-context.ts holds the rest).
 */
export interface CheckedModule {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly report: (diagnostic: Diagnostic<AnchoredSpan>) => void;
}

/**
 * The program-wide services, beyond what later phases read (../check.ts). A checker unit reads its
 * program only through `inputs`, which records each read in the entry making it, so the program
 * itself is no member here.
 */
export interface CheckerContext extends Omit<Checker, 'program'>, FunctionFlows {
  /**
   * The tables every program-wide result is kept in, each entry with what it read and reported,
   * so an answer never depends on what was asked before it.
   */
  readonly entries: Entries<CheckerNote>;
  /** What checking reads of its program; `bindings` records its answers alike. */
  readonly inputs: ProgramInputs;
  readonly producerOf: (module: ModuleId, site: ValueSite | undefined, type: Type) => TypedProducer;
  /**
   * Every call a function's code reaches, as each of its instantiations will
   * (rules/reach/index.ts): what the expansion rule judges it by, and what tells the type
   * parameters it uses opaquely.
   */
  readonly reachedCalls: (declaration: FunctionDeclaration) => readonly ReachedCall[];
  /**
   * A run of functions nothing was added to yet (expansion/functions.ts `Expansion.run`): what
   * whatever instantiates code asks, before it makes an instance, whether instantiating ends (§8.1).
   */
  readonly expansionRun: () => ExpansionRun;
  /**
   * What computes a top-level constant's calls at build time, as the app making the checker gave
   * it (surface/declared/constants/constant-evaluator.ts); none where it gave none.
   */
  readonly constantEvaluator: ConstantEvaluator | undefined;
  /**
   * The type of the top-level constant `name` denotes in `module`, what a body reading it checks
   * against, never its value: so checking a body runs no constant's call; undefined when it denotes
   * anything else.
   */
  readonly constantTypeNamed: (module: ModuleId, name: Identifier) => Type | undefined;
  /**
   * Checks the top-level item `item` of `module` whole, once: what its module's check reads of
   * it, and what a lookup reads before it reads what checking decided inside the item.
   */
  readonly checkItem: (module: ModuleId, item: Declaration) => void;
  /** Reports `diagnostic` in `module`, from the entry computing now. */
  readonly report: (module: ModuleId, diagnostic: CheckerDiagnostic) => void;
  /**
   * How many errors the entry computing now has reported itself, so far, which a check compares
   * before and after a part to tell whether it reported one.
   */
  readonly errorCount: () => number;
  /** The type `node` denotes in `module`. */
  readonly resolveType: (module: ModuleId, node: TypeNode) => Type;
  /**
   * The type `name`, in `module`, checks to as a value of its own, nothing expected of it: what
   * `const copy = name` gives, which `typeof` reads of a function (§5.2, §6.4).
   */
  readonly namedValueType: (module: ModuleId, name: Identifier) => Type;
  /**
   * The type checking resolved `node` to; undefined for one it never resolved, such as a pattern's
   * or a struct literal's type, which name a type rather than denote one. Asking reports nothing.
   */
  readonly resolvedTypeOf: (node: TypeNode) => Type | undefined;
  /** The type `match`es of aliases and associated types, resolved (§4.6). */
  readonly typeMatches: TypeMatchQueries;
  /**
   * The type `any` followed by `operands` denotes in `module` (§8.3), their type arguments
   * resolved by `argumentType`, as the resolution asking resolves type nodes.
   */
  readonly anyTypeOf: (
    module: ModuleId,
    operands: readonly TypeNode[],
    argumentType: (argument: TypeNode) => Type,
  ) => Type;
  /** A struct declaration's fields, types as declared (not substituted). */
  readonly declaredFieldsOf: (declaration: DeclaredStruct) => readonly FieldMember[];
  /**
   * Whether `field` of `declaration` makes its instantiations endless, so the expansion rule cuts
   * it and layouts read it as the error type (constructs/declarations/expansion/types.ts).
   */
  readonly isEndlessField: (
    declaration: DeclaredStruct | EnumDeclaration,
    field: DeclaringField,
  ) => boolean;
  /**
   * Whether a function's defaults are being checked to type its parameters, as a field typed by its
   * default is (constructs/declarations/functions/parameters.ts).
   */
  readonly typingDefaults: () => boolean;
  /** Whether `parameter`'s default is being checked now to type it. */
  readonly typingDefaultOf: (parameter: Parameter) => boolean;
  /**
   * The type `parameter` of `declaration`, writing none, takes from its default, typed alone, so a
   * field reading another of its struct reaches that one only (functions/parameters.ts).
   */
  readonly defaultedTypeOf: (declaration: FunctionDeclaration, parameter: Parameter) => Type;
  /** An enum declaration's variants, types as declared (not substituted). */
  readonly declaredVariantsOf: (declaration: EnumDeclaration) => readonly VariantMember[];
  /** How types cross as JSON, with what meeting `Encodable` and `Decodable` asks (§17.4). */
  readonly json: JsonCodecs;
  /** The trait goals asked at the root of a witness search, each searched once (§8.2). */
  readonly rootGoals: RootGoals;
  /** What fitting a value where a type is expected asks of the program (§4.1). */
  readonly fitting: Fitting;
  /**
   * How `found` fits `expected`, by implicit conversions; undefined when nothing makes it (§4.1,
   * §6.4).
   */
  readonly fitOf: (found: Type, expected: Type) => Fit | undefined;
  readonly fitValue: (producer: TypedProducer, expected: Type) => Fit | undefined;
  /**
   * What `binder` is declared to meet (§8.1, §8.2, §4.6): a type parameter's, an associated type
   * requirement's (each trait's `Self` the associated type of the trait's own `Self`), an `infer`
   * variable's with what it carries from where it stands, resolved where it is declared, its
   * shapes' entries holding the kind they imply (§9.2). To its `'bounds'` stage, less its shapes
   * and the kinds they imply, resolved apart, so a shape reading its own subject's union or traits
   * (`T: { next: T? }`) is no cycle. Resolved as `resolve` says instead, in a pass binding a loop's
   * key, it is resolved there, each time.
   */
  readonly conditionOf: (
    binder: TypeBinder,
    stage?: ConditionStage,
    resolve?: (node: TypeNode) => Type,
  ) => Condition;
  /**
   * What the shape `declaration` asks of a struct's fields, its type parameters standing for
   * themselves; a use substitutes its arguments. One naming itself is reported, standing for none.
   */
  readonly declaredShapeOf: (declaration: ShapeDeclaration) => Shape;
  /**
   * What the trait `declaration` extends (§8.2), transitively, each once, its type parameters and
   * `Self` standing for themselves; a written bound naming it substitutes its arguments and the
   * site's `Self` (`withExtendedTraits`). A member of a cycle is reported, extending none of the
   * others.
   */
  readonly extendedTraitsOf: (declaration: TraitDeclaration) => readonly TraitBound[];
  /**
   * What a condition written at a nested position asks of the type there (proposal 22, Rule 7;
   * types/written/names/nested-conditions.ts), whole or to its bounds' stage, each trait's `Self`
   * that type.
   */
  readonly nestedConditionOf: (key: NestedCondition, stage?: ConditionStage) => Condition;
  /** What `trait` requires, in the one order every rule reads (types/traits/trait-record.ts). */
  readonly traitRecordOf: (trait: Trait) => TraitRecord;
  /**
   * The kinds what a value of `type` holds is of, a type within `Persistence`, `Never` for none
   * (§9.1; types/properties/value-kinds.ts), read once per type however many signatures hold it.
   */
  readonly valueKindsOf: (type: Type) => Type;
  /**
   * The kinds the values of `type`, a type known by its constraints, may hold: those its bounds
   * allow, as `valueKindsOf` gives them (types/traits/derived/data-kind.ts).
   */
  readonly boundKindsOf: (type: Type) => Type;
  /**
   * What values of `type` let a function capturing them be, and whether they may reach a
   * disposable (types/traits/derived/sendability.ts), read once per type however many rules ask.
   */
  readonly sendabilityOf: (type: Type) => ValueSendability;
  /** The overload sets `module` itself declares (§6.2, §6.3). */
  readonly overloadSetsIn: (module: ModuleId) => DeclaredOverloadSets;
  /** Annotations, as later phases read them and as declarations check them (§5.5). */
  readonly annotations: AnnotationChecks;
  /**
   * Notes `check`, a use's in `module`: an instantiation's argument meeting its parameter's
   * constraints, which may name the declaration's other parameters, the type `match`es it reaches
   * reducing (§8.1), or a witness sought passing over none of the module's functions (§8.2). Types
   * resolve while signatures are still being resolved, and every check looks at signatures, so it
   * runs once the module's declarations are checked: it is noted in the entry computing now, which
   * that module's check reads.
   */
  readonly noteCheck: (module: ModuleId, check: NotedCheck) => void;
  /** Runs the checks noted for `module` by the entry computing now and by everything it read. */
  readonly checkNoted: (module: ModuleId) => void;
  /** Runs the check `note` asked for, read by the entry computing now. */
  readonly runNotedCheck: (note: CheckNote) => void;
}

/** Whether values of a type may reach a disposable: never, always, or as instantiation decides. */
export type Relevance = 'no' | 'depends' | 'yes';

/** What values of a type let a function capturing them be, and whether they reach a disposable. */
export interface ValueSendability {
  /** The least `Send` of a function capturing such a value: its parts' own levels joined. */
  readonly level: Type;
  /** Whether such a value may reach a disposable: the most any part it holds says. */
  readonly relevance: Relevance;
}

/** What declarations ask of annotations beyond later phases' queries (rules/annotations/). */
export interface AnnotationChecks extends AnnotationQueries {
  readonly namedOn: (
    declaration: GenericDeclaration,
    known: WellKnownDeclaration,
  ) => CheckedAnnotation | undefined;
  /**
   * Whether `declaration` carries the toolchain's annotation `name` where it means something, read
   * from its struct head alone, never its value.
   */
  readonly carries: (declaration: GenericDeclaration, name: Known) => boolean;
  /** The String fields of `annotation`, by name. */
  readonly textsOf: (annotation: CheckedAnnotation) => ReadonlyMap<string, string>;
  readonly aliasOf: (
    declaration: FunctionDeclaration,
  ) => { readonly name: string; readonly node: Annotation; readonly warned: boolean } | undefined;
  /**
   * Checks the annotations of each of `fields`, declared together, and reports each field whose
   * JSON name an earlier one already has.
   */
  readonly checkFields: (fields: readonly FieldMember[]) => void;
}
