/**
 * The checker's entry: a program's types (§2–§11), as queries memoized on the Program.
 *
 * Checking is lazy (program-checker.ts): the coordinator asks for every module's diagnostics, and
 * lowering asks for the bodies it lowers, so an editor pays only for what it asks, and a checker
 * made after an earlier snapshot's re-checks only what an edit changed. The
 * surface below, with the models in surface/ (a checked body's in checked-body.ts), is what later
 * phases read; the context interfaces in contexts/context.ts are the checker's own wiring.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type {
  LanguageModule,
  WellKnownDeclaration,
} from '../../foundation/language/well-known/index.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Span } from '../../foundation/text/span.ts';
import type { Bindings } from '../binder/bindings.ts';
import type { Entity } from '../binder/entities/index.ts';
import type { ModuleId } from '../program/module-ids.ts';
import type { Program } from '../program/program.ts';
import type { TypeBinder } from '../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../syntax/declarations/functions.ts';
import type { ContextConstantDeclaration, Declaration } from '../syntax/declarations/index.ts';
import type { AliasDeclaration } from '../syntax/declarations/type-declarations.ts';
import type { Parameter } from '../syntax/expressions/closures/parameters.ts';
import type { UnwrittenParameter } from '../syntax/expressions/closures/unwritten-parameters.ts';
import type { Block, VariableDeclaration } from '../syntax/statements/index.ts';
import type { Identifier } from '../syntax/tree/node.ts';
import type { CheckedBody } from './surface/body/checked-body.ts';
import type { Binding } from './surface/calls/call-bindings.ts';
import type { FunctionCall, Witness } from './surface/calls/resolved-call.ts';
import type { StartInstance, StartName } from './surface/calls/start-names.ts';
import type { FunctionInstance } from './surface/calls/witness-closing/index.ts';
import type { AnnotationQueries } from './surface/declared/annotations/checked-annotation.ts';
import type {
  LaidOutField,
  MetField,
  OpenSpread,
  VariantMember,
} from './surface/declared/checked-layout.ts';
import type { ConstantForm } from './surface/declared/constants/constant-form.ts';
import type { JsonFormQueries } from './surface/declared/json-form.ts';
import type { ContextParameter, DeclaredContext } from './surface/declared/parameters.ts';
import type { LookupQueries } from './surface/denotation.ts';
import type { DurableKeyQueries } from './surface/durable-keys.ts';
import type { KeySource, LiteralKey } from './surface/fields/checked-keys.ts';
import type { Fit } from './types/fitting/fit/index.ts';
import type { TypedProducer } from './types/fitting/producer.ts';
import type { TypeKeys } from './types/identity/type-keys/index.ts';
import type { Substitution } from './types/parts/substitution.ts';
import type { RestSlot } from './types/type/functions/function-types.ts';
import type { Passing } from './types/type/functions/passing.ts';
import type {
  AnonymousStructType,
  AnyType,
  FieldMember,
  FunctionType,
  NominalType,
  Type,
} from './types/type/index.ts';
import type { GetterRequirement } from './types/type/traits/trait-record.ts';
import type { TypeRules } from './types/type/type-rules.ts';
import { type CheckerOptions, ProgramChecker } from './wiring/program/program-checker.ts';

/**
 * Who disposes a value of an extern type when its last holder releases it (§16): nobody, the
 * runtime, or the `dispose` declared for it, a call with a handle to the value.
 */
export type Disposal =
  | { readonly kind: 'none' }
  | { readonly kind: 'runtime' | 'function'; readonly call: FunctionCall };

/**
 * What one parameter of an extern function comes to hold (§5.5): the values of the parameters at
 * `kept`, by position, as the parameter at `holder` does.
 */
export interface Kept {
  readonly holder: number;
  readonly kept: readonly number[];
}

/** A top-level constant as checked: its type, and its value, unless a diagnostic said why not. */
export interface CheckedConstant {
  readonly type: Type;
  readonly form: ConstantForm | undefined;
}

/** What checking context constants gives (§7.1). */
export interface ContextConstantQueries {
  /** The type of `declaration`: its written one, or its initializer's. */
  readonly typeOf: (declaration: ContextConstantDeclaration) => Type;
  /** The checking of its initializer, a value within it, which lowers into its own entry. */
  readonly bodyOf: (declaration: ContextConstantDeclaration) => CheckedBody;
}

/** A program's types, as its later phases read them. */
export interface Checker {
  readonly program: Program;
  readonly bindings: Bindings;
  /** Whether the module may spell the literal here, and the fields its expected type names. */
  readonly literalKey: (module: ModuleId, source: KeySource, name: string) => LiteralKey;
  /**
   * May this module spell a field selected from the given nominal owner? Anonymous structs have
   * none.
   */
  readonly canNameField: (module: ModuleId, owner: ModuleId | undefined, name: string) => boolean;
  /** Keys for types, and numbers for the identities they are made of, alike in every checker. */
  readonly typeKeys: TypeKeys;
  /** Every diagnostic of checking `module`, which checks all of its declarations. */
  readonly diagnosticsOf: (module: ModuleId) => readonly Diagnostic<Span, ModuleId>[];
  /**
   * The diagnostics in `module` that checking each module of `from` whole reached: what those
   * modules use of it, checked no further than that use.
   */
  readonly diagnosticsReachedIn: (
    module: ModuleId,
    from: readonly ModuleId[],
  ) => readonly Diagnostic<Span, ModuleId>[];
  /** The module declaring `declaration`: whose item it is, or whose tree holds a local one. */
  readonly moduleOf: (declaration: Declaration | VariableDeclaration | TypeBinder) => ModuleId;
  /** Whether the toolchain ships `module` (§19.2); false for none. */
  readonly isStd: (module: ModuleId | undefined) => boolean;
  /** The sole executable declaration named by a validated @AliasFor header (§5.5). */
  readonly functionAliasOf: (declaration: FunctionDeclaration) => FunctionDeclaration | undefined;
  /** Its written parameters, in order; its context is apart (`contextParameterOf`). */
  readonly parametersOf: (declaration: FunctionDeclaration) => readonly SignatureParameter[];
  /**
   * Its context as its head declares it (§6.1,
   * constructs/declarations/functions/contexts/contexts.ts), safe while any body is checked; none
   * for an extern.
   */
  readonly declaredContextOf: (declaration: FunctionDeclaration) => DeclaredContext | undefined;
  /**
   * Its hidden `__context` (§6.1), its solved context
   * (constructs/declarations/functions/contexts/contexts.ts): never a position, a function value's
   * parameter or an overload's difference, nor shown in a key, a start's signature or the editor;
   * none for a function taking none.
   */
  readonly contextParameterOf: (declaration: FunctionDeclaration) => ContextParameter | undefined;
  /** What calling the function yields: `Future<T>` for an async one. */
  readonly resultOf: (declaration: FunctionDeclaration) => Type;
  /** The checked body of a function with one: its expressions' types and its calls' targets. */
  readonly bodyOf: (declaration: FunctionDeclaration) => CheckedBody | undefined;
  /**
   * The block `declaration`, a function of `module`, has as written, none for one without; read as
   * checking reads it, so a flow built inside a check records it (a checked body's `flowOf`).
   */
  readonly blockOf: (module: ModuleId, declaration: FunctionDeclaration) => Block | undefined;
  /**
   * The checked default values of a function's parameters (§6.1), as one body in which each
   * default sees the parameters before it; undefined for a function with no defaults.
   */
  readonly defaultsOf: (declaration: FunctionDeclaration) => CheckedBody | undefined;
  /**
   * The checked top-level constant `declaration` declares (§5.1); undefined for any other variable.
   */
  readonly constantOf: (declaration: VariableDeclaration) => CheckedConstant | undefined;
  /** The checking of a top-level constant's initializer, which lowers its lambdas (§6.4). */
  readonly constantBodyOf: (declaration: VariableDeclaration) => CheckedBody | undefined;
  /** The context constants' types and initializers, checked (§7.1). */
  readonly contextConstants: ContextConstantQueries;
  /**
   * The checked top-level constant `name` denotes in `module`; undefined when it denotes anything
   * else.
   */
  readonly constantNamed: (module: ModuleId, name: Identifier) => CheckedConstant | undefined;
  /**
   * The fields of a struct type, declared or anonymous, substituted for its type arguments;
   * undefined for another type.
   */
  readonly fieldsOf: (type: Type) => readonly FieldMember[] | undefined;
  /**
   * The field `name` of a struct type, declared or anonymous, as `fieldsOf` gives it, and its
   * position; undefined for another type, or one with no such field.
   */
  readonly fieldNamed: (type: Type, name: string) => LaidOutField | undefined;
  /**
   * The names of a struct type's fields, declared or anonymous, in `fieldsOf`'s order, none typed;
   * undefined for another type.
   */
  readonly fieldNamesOf: (type: Type) => readonly string[] | undefined;
  /**
   * A struct type whose spread isn't known yet (§5.2): its own fields, its spread, and its row, a
   * mapped struct type whose fields are read by name; undefined for another type, whose fields
   * `fieldsOf` lists.
   */
  readonly openSpreadOf: (type: Type) => OpenSpread | undefined;
  /**
   * The variants of an enum type, substituted for its type arguments; undefined for another type.
   */
  readonly variantsOf: (type: NominalType) => readonly VariantMember[] | undefined;
  /**
   * The value behind a shared struct, `*x` (§5.4), substituted for its type arguments; undefined
   * for another type.
   */
  readonly sharedValueOf: (type: Type) => AnonymousStructType | undefined;
  /**
   * The value behind a shared struct as an `x->` link reads it: `sharedValueOf`'s, a field whose
   * type is being computed now standing as the error type (constructs/declarations/layout/).
   */
  readonly linkedValueOf: (type: Type) => AnonymousStructType | undefined;
  /** Who disposes a value of `type` (rules/disposal/disposal.ts). */
  readonly disposalOf: (type: NominalType) => Disposal;
  /** The kinds of the `dispose` functions that may take `type` (rules/disposal/disposal.ts). */
  readonly disposeKindsOf: (type: NominalType) => Type;
  /**
   * What a value of an extern type holds one level down, as its `@Holds` says, else its type
   * arguments (rules/lifetimes/type-facts/externs.ts).
   */
  readonly externHeldOf: (type: NominalType) => readonly Type[];
  /**
   * What the parameters of an extern function come to hold, as its `@Keeps` says, else through `&`
   * (rules/lifetimes/type-facts/externs.ts).
   */
  readonly keepsOf: (declaration: FunctionDeclaration) => readonly Kept[];
  /** How values of `any` types are called, read and taken apart (§8.3). */
  readonly traitObjects: TraitObjects;
  /** `_Cell<T>` for `type`, what a variable passed by `&` or captured lives in (§7.3, §6.4). */
  readonly cellOf: (type: Type) => NominalType;
  /**
   * What a well-known name (foundation/language/well-known/index.ts) denotes; undefined without its
   * module.
   */
  readonly wellKnownEntity: (declaration: WellKnownDeclaration) => Entity | undefined;
  /** The functions of `name` a language module declares, private ones included (§13.1). */
  readonly languageFunctions: (
    module: LanguageModule,
    name: string,
  ) => readonly FunctionDeclaration[];
  /**
   * The functions of `name` `module` itself declares at its top level, private ones included
   * (§13.1), in source order; never the prelude's or an import's.
   */
  readonly topLevelFunctions: (module: ModuleId, name: string) => readonly FunctionDeclaration[];
  /**
   * The overload set `declaration` is among in its own module, in source order: the top-level
   * functions of its name, or a static's statics of its name on its type (§6.2, §6.3).
   */
  readonly overloadsOf: (declaration: FunctionDeclaration) => readonly FunctionDeclaration[];
  /**
   * A well-known type, such as `Future`, with its type arguments; undefined when the program
   * lacks its module.
   */
  readonly wellKnownType: (
    declaration: WellKnownDeclaration,
    typeArguments?: readonly Type[],
  ) => NominalType | undefined;
  /**
   * How types cross as JSON (§17.4; rules/boundary/json-forms.ts): their codecs, and derived
   * codecs' forms.
   */
  readonly json: JsonFormQueries;
  /**
   * Durable keys (rules/durable-keys/): callers', which a callee's `__caller` takes (§6.1), and
   * entries' and types' a Definition is numbered by.
   */
  readonly keys: DurableKeyQueries;
  /** Annotations, each checked once where its item stands (§5.5; rules/annotations/). */
  readonly annotations: AnnotationQueries;
  /**
   * How a value of type `found` fits where `expected` is, by implicit conversions (§4.1); undefined
   * when it can't.
   */
  readonly fitOf: (found: Type, expected: Type) => Fit | undefined;
  readonly fitValue: (producer: TypedProducer, expected: Type) => Fit | undefined;
  /**
   * The program's rules for building types (types/type/type-rules.ts), which every substitution and
   * union built after checking, as lowering's, takes, so its types are the checker's.
   */
  readonly typeRules: TypeRules;
  /** The type an alias stands for, its own type parameters left open (§4.6). */
  readonly aliasedType: (alias: AliasDeclaration) => Type;
  /** A type parameter's default, resolved where it is written, the parameters before it open. */
  readonly defaultTypeOf: (parameter: TypeBinder) => Type;
  /** The mark of a function's code (§9.1; types/marks/function-marks.ts). */
  readonly markOf: (declaration: FunctionDeclaration) => Type;
  /**
   * The type of a function's instance named as a value (§6.4), a requirement's witness's among
   * them, which converts to the requirement's type where the two differ; taking what it `takes`.
   */
  readonly closureTypeOf: (
    closure: { readonly instance: FunctionInstance; readonly binding: Binding },
    takes?: TakenParameters,
  ) => FunctionType;
  /**
   * The instance of a function a host starts by `name` (§17.3), closed as live code's call to it
   * (rules/boundary/start-instances.ts); or why it starts none.
   */
  readonly startInstance: (name: StartName) => StartInstance;
  /**
   * Whether values of `type` may reach a disposable (rules/lifetimes/): what the runtime counts
   * (design.md §9.1).
   */
  readonly reachesDisposable: (type: Type) => boolean;
  /** What tools ask by position: what names denote, the body holding a node (lookup/). */
  readonly lookup: LookupQueries;
}

const checkers = new WeakMap<Program, ProgramChecker>();

/** What the checker of a program is made with, the first time it is asked for. */
interface CheckProgramOptions {
  /**
   * An earlier snapshot, whose checker's entries this one takes over, if that checker was made,
   * wherever what they read answers alike (incremental-checking.md §1).
   */
  readonly previous?: Program | undefined;
  readonly tentative?: CheckerOptions['tentative'];
  readonly observe?: CheckerOptions['observe'];
  /**
   * How the app computes constants' calls (constant-evaluator.ts): what the checker's answers
   * depend on, so asking again with another one is a broken invariant, never a checker answering
   * as the one first made does.
   */
  readonly evaluatorOf?: CheckerOptions['evaluatorOf'];
}

/** The checker of `program`, made once: every checker of one program answers alike. */
export function checkProgram(
  program: Program,
  { previous, tentative, observe, evaluatorOf }: CheckProgramOptions = {},
): Checker {
  const checker = memo(checkers, program, () => {
    if (program.sideRunner !== undefined && evaluatorOf === undefined) {
      unreachable("A program with a side runner is checked through compile.ts's `checkerOf`.");
    }
    const before = previous === undefined ? undefined : checkers.get(previous);
    return new ProgramChecker(program, { previous: before, tentative, observe, evaluatorOf });
  });
  if (evaluatorOf !== undefined && checker.evaluatorOf !== evaluatorOf) {
    unreachable("A program's checker was made with another constant evaluator than this one.");
  }
  return checker;
}

/**
 * How values of `any` types are called, read and taken apart (§8.3): through the functions each
 * value's own type meets a trait with, at the instantiation it meets in the `any` type's
 * constraint's place, which the trait's variance may let differ, what is taken and given then
 * converting between the two (resolution/conformance/met-instantiations/index.ts).
 */
export interface TraitObjects {
  /**
   * The calls a value of `member` is called through `through`, an `any` type of one trait
   * (`traitAsAny`), with: what meets each function its trait requires, in the trait's order, then
   * the getters meeting the fields it stores none of; undefined where `member` doesn't meet it, a
   * mistake checking reports where the value goes in. A disposable host type meets a codec trait
   * where it crosses to its host, the only place an instance closed with one is made.
   */
  readonly memberWitnesses: (through: AnyType, member: Type) => readonly Witness[] | undefined;
  /**
   * Whether a value of `member` called through `through`, an `any` type of one trait, meets
   * another instantiation of the trait in its place, which the trait's variance lets stand for it
   * (resolution/conformance/met-instantiations/index.ts), so what a call takes and gives converts.
   */
  readonly meetsThroughVariance: (through: AnyType, member: Type) => boolean;
  /**
   * How a call of `required`, with its own `typeArguments`, through `through`, an `any` type of one
   * trait, on a value of `on` maps the required function's types: the trait's parameters as
   * `through` gives them, `Self` as `on`, and its own as the call gives them.
   */
  readonly callSubstitution: (
    through: AnyType,
    on: Type,
    call: { readonly required: FunctionDeclaration; readonly typeArguments: readonly Type[] },
  ) => Substitution;
  /**
   * A read of the field `getter` is, which the one trait of `through` requires, on a value of
   * `member`: how `member` meets it, and the types the read converts between, where they differ.
   */
  readonly memberFieldMeeting: (
    through: AnyType,
    member: Type,
    getter: GetterRequirement,
  ) => MetField;
  /**
   * Whether a value of `type` may be inside `target` as one variant, which every type test through
   * an `any` type asks, alone or as a union's member: it converts into it, through variance too, or
   * meets its traits at instantiations none closer, as a value another `any` type took may. An
   * `any` type is never one variant.
   */
  readonly canHold: (type: Type, target: AnyType) => boolean;
  /**
   * Whether `target` holds every value of `type`: a type it may hold (`canHold`), or an `any` type
   * whose values it holds all of, in the variants it may hold (`any(A & B)` in `any(A)`).
   */
  readonly holds: (type: Type, target: AnyType) => boolean;
  /**
   * The `any` members of `members` a value of `type` may be inside, every one that holds it
   * (`holds`), in their order: a value built goes into the first, a test looks in each.
   */
  readonly holdingMembers: (members: readonly Type[], type: Type) => readonly AnyType[];
}

/** A parameter of a declared function, with its resolved type. */
export interface SignatureParameter<Node extends Parameter | UnwrittenParameter = Parameter> {
  /**
   * The parameter written, or for a lambda's, one no text declares: a block's `it` (§6.5), or the
   * `__context` it takes of its expected type (§6.1).
   */
  readonly node: Node;
  readonly type: Type;
  readonly passing: Passing;
  /**
   * For a rest parameter, what it collects into: an array of `item` (§6.1), or a pack's tuple
   * (§8.1).
   */
  readonly rest: RestSlot | undefined;
}

/** A parameter of a function nested in a body, a block's among them (§6.4, §6.5). */
export type NestedParameter = SignatureParameter<Parameter | UnwrittenParameter>;

/**
 * The parameters a function value takes of those its binding binds: `positional`, as a body naming
 * it types it, those an argument fills, a pack last; `filled`, as a call it stands in for passes
 * them, every one the call doesn't leave to its default, an array rest's items as one array.
 */
export type TakenParameters = 'positional' | 'filled';
