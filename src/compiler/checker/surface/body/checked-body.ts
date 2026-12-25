/**
 * A body as checked (§2–§11), the model check.ts names (`Checker.bodyOf`, `defaultsOf`,
 * `constantBodyOf`): every fact its check recorded of its nodes (`BodyFacts`), so lowering reads
 * exactly what was checked and never re-derives a type, and the records those facts answer with:
 * where a literal's fields get their values, an optional chain's links, iterations and labels (its
 * nested functions are in checked-function.ts, its conversions in checked-fit.ts). body/ records
 * and answers it, per pass of the field loops it holds (passes.ts).
 */

import type { Entity } from '../../../binder/entities/index.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../syntax/expressions/calls/index.ts';
import type { Lambda } from '../../../syntax/expressions/closures/lambdas.ts';
import type {
  ArrayLiteral,
  FieldLoopHeader,
  MapLiteral,
} from '../../../syntax/expressions/collections.ts';
import type { Propagate } from '../../../syntax/expressions/control/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StringLiteral } from '../../../syntax/expressions/literals/literals.ts';
import type {
  FieldsLiteral,
  StructComprehension,
} from '../../../syntax/expressions/structs/index.ts';
import type { Pattern, PatternPart } from '../../../syntax/patterns/index.ts';
import type { PatternArgument } from '../../../syntax/patterns/structs.ts';
import type { Assignment, Block, Break, Continue } from '../../../syntax/statements/index.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import type { Identifier, NodeOf } from '../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { Checker } from '../../check.ts';
import type { Variants } from '../../contexts/narrowing-facts.ts';
import type { PassRecords } from '../../contexts/passes/passes.ts';
import type { Substitution } from '../../types/parts/substitution.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import type { FunctionNaming, ImplicitRole, ResolvedSite } from '../calls/call-sites.ts';
import type { MadeCall, ValueCallMade } from '../calls/call-walks.ts';
import type { CallCandidate, FunctionCall, ResolvedCall } from '../calls/resolved-call.ts';
import type { JoinedBody } from '../denotation.ts';
import type { FieldRead, FieldReading } from '../fields/checked-field.ts';
import type { FlowFunction } from '../flow/flow-ir.ts';
import type {
  CheckedPattern,
  FieldsPattern,
  TargetBinding,
  TargetOwner,
} from '../patterns/checked-pattern.ts';
import type { AssignedPart, FitStep, SiteFit, ValueSite } from './checked-fit.ts';
import type { CheckedFunction, NestedFunction } from './checked-function.ts';
import type { CollectionForm, FieldPass, Iteration, IterationForm } from './checked-iteration.ts';
import type { DecidedNode, Decision } from './decisions.ts';
import type { Propagation } from './propagation.ts';
import type { CoreExpression } from './sugars.ts';

/**
 * Where a struct literal's field, named `field`, gets its value (§5.2): an expression of the
 * literal, the field of that name in its leading spread's value, or its default, which `call`,
 * of the function the fields read as, computes from the fields before it as it starts
 * (syntax/declarations/field-defaults.ts): the one call building the literal's value, given the
 * fields it gives and leaving the rest to their defaults, the same for each. A literal's sources come in declaration order, the order
 * evaluation follows; its value takes its type's layout by the fields' names (`laidOut`). A struct
 * comprehension (§5.2) is the source of every field it gives, one per field of the struct each
 * instantiation runs it over, so it names none.
 */
export type FieldSource =
  | ({ readonly field: string } & (
      | { readonly kind: 'value'; readonly value: Expression }
      | { readonly kind: 'spread'; readonly from: Expression }
      | { readonly kind: 'default'; readonly call: FunctionCall }
    ))
  | { readonly kind: 'comprehension'; readonly comprehension: StructComprehension }
  /**
   * The leading spread's value, giving every field no other source names: those of a struct whose
   * fields are known only per instantiation, a type parameter's or one spreading one (§5.2, §8.6).
   */
  | { readonly kind: 'rest'; readonly from: Expression };

/**
 * A link of an optional chain (§10.4): the type its own step works on (the value inside, after
 * `?.`), and the value it carries along the chain, which the chain, if it ends at this link,
 * wraps into its `T?` unless it is optional already. An instantiation may make it so (§8.1).
 */
export interface ChainLink {
  readonly base: Type;
  readonly carried: Type;
}

/** What gives a field: its name, or a call pattern's argument by position (§11.3). */
export type FieldGiver = Identifier | PatternArgument;

/** The loops one body's exits name, as lowering and the flow model read it. */
export interface LabelResolution {
  /** The scope `exit` leaves or goes on with; undefined where the checker found none. */
  readonly exitOf: (exit: Break | Continue) => Loop | undefined;
}

/** Each field of a call's context, by name, and the variable holding the context providing it. */
export type ContextProvisions = ReadonlyMap<string, VariableEntity>;

/** A site a body gives a value at, and a conversion fitting it there, as checked. */
interface MadeFit {
  readonly site: ValueSite;
  readonly step: FitStep;
}

/** A node a body types, and the type it has there, as checked. */
interface MadeType {
  readonly site: NodeOf<string>;
  readonly type: Type;
}

/**
 * What checking a function body found of its nodes, for lowering (architecture: phase contracts).
 * Every fact is one entry of the body's facts table (wiring/body/facts/), which says how it is read
 * as a pass checked it, through an instantiation, and across a field loop's passes.
 */
export interface BodyFacts {
  /** The type of an expression of this body; undefined for one never checked. */
  readonly typeOf: (expression: Expression) => Type | undefined;
  /**
   * The type a member access's member was looked up on, as its target was read then; undefined for
   * an access that looked up nothing on a value (a namespace's member, a static, a name cut short).
   */
  readonly lookedUpOn: (access: MemberAccess) => Type | undefined;
  /**
   * The type a type written in this body denotes, as the pass reads it: in a loop over a type's
   * keys, each pass's key bound (§11.2); undefined for one the body never resolved.
   */
  readonly writtenTypeOf: (node: WrittenType) => Type | undefined;
  /**
   * The type expected of the value `site` gives, where its context expects one (§4.2, §11.3): passed
   * down to its check, or fitted to once checked; undefined where nothing is expected.
   */
  readonly expectedOf: (site: ValueSite) => Type | undefined;
  /** The function each call site of this body calls. */
  readonly resolved: PassRecords<ResolvedSite, ResolvedCall>;
  /**
   * The function each naming of one as a value names (§6.4), at the naming itself, `f`, `ns.f`,
   * `T.f` or `f<Int>`: what its closure calls later, nothing where it stands.
   */
  readonly functionValues: PassRecords<FunctionNaming, ResolvedCall>;
  /**
   * The calls of function values, which call whatever their callee gives (§6.4), each with how
   * its arguments fill the value's parameters.
   */
  readonly valueCalls: PassRecords<Call, ValueCallMade>;
  /**
   * Every call the body makes, where it makes it: its call sites', the language's for constructs
   * with no call written (`implicitCallOf`), and the defaults its struct literals leave fields to;
   * and every function it names as a value, which a closure calls later (`functionValues`).
   */
  readonly madeCalls: () => readonly MadeCall[];
  /**
   * Every type the body's values have, nested functions' included, in every pass: each expression's,
   * the type each value is expected to have where it is used, and each name's it declares.
   */
  readonly madeTypes: () => readonly MadeType[];
  /**
   * Every conversion the body records, nested functions' included, in every pass, each in the
   * body's own types, at the site fitted: what an instantiation fits again (`fitsAt`), and a
   * value assigned into its place, at the place written. A part written through a key naming
   * several fields records no types of its own, so none is listed for it.
   */
  readonly madeFits: () => readonly MadeFit[];
  /**
   * A call the language makes for the construct `node`, in `role`, with no call written for it
   * (resolution/applying/implicit.ts); undefined for a role the construct doesn't need.
   */
  readonly implicitCallOf: (node: NodeOf<string>, role: ImplicitRole) => ResolvedCall | undefined;
  /** What a collection literal builds (§3.3). */
  readonly collectionFormOf: (literal: ArrayLiteral | MapLiteral) => CollectionForm;
  /** How an iteration runs: through its cursor, or copied whole (§8.4); undefined if never checked. */
  readonly iterationOf: (iteration: Iteration) => IterationForm | undefined;
  /**
   * How the value `site` gives is converted to fit where it is used (§4.2, §8.2, §6.4), one step
   * per conversion, none where it keeps its layout; or that it doesn't fit, reported there.
   */
  readonly fitsAt: (site: ValueSite) => SiteFit;
  /**
   * What the targets of a declaration, or of a loop for each item, bind: each name's part of the
   * value.
   */
  readonly targetsOf: (owner: TargetOwner) => readonly TargetBinding[];
  /** Where an assignment's value goes: each place written, with its part of the value. */
  readonly assignedOf: (assignment: Assignment) => readonly AssignedPart[];
  /**
   * Whether the variable `name` declares lives in a cell: passed by `&` anywhere in the body
   * (§7.3), or a `let` a closure captures (§6.4).
   */
  readonly inCell: (name: Identifier) => boolean;
  /** Whether `variable`, one this body declares, may change: a `let` or a reference parameter. */
  readonly isChangeable: (variable: VariableEntity) => boolean;
  /** A lambda or local function of this body, as checked. */
  readonly functionOf: (node: Lambda | FunctionDeclaration) => CheckedFunction | undefined;
  /**
   * Where each field of a struct literal gets its value, in declaration order; undefined for a
   * literal the checker found a mistake in.
   */
  readonly sourcesOf: (literal: FieldsLiteral) => readonly FieldSource[] | undefined;
  /**
   * The fields a struct literal builds, typed by the type arguments found for it,
   * whatever its items give: what may be written in it (§5.2); for an assignment's struct target,
   * those of the value it takes apart, which its items may name (§4.5); undefined for a literal
   * never checked against declared fields.
   */
  readonly literalFieldsOf: (literal: FieldsLiteral) => readonly FieldMember[] | undefined;
  /** A `match` case's or `is`'s pattern as checked (§11.3); undefined for one never checked. */
  readonly patternOf: (pattern: Pattern) => CheckedPattern | undefined;
  /**
   * The type of the value a pattern or a part of one is matched against, whole where earlier cases
   * left only some of a union's members (§11.3); undefined for one never walked.
   */
  readonly matchedTypeOf: (node: Pattern | PatternPart) => Type | undefined;
  /**
   * The fields a struct pattern's items or a call pattern's arguments may name: its struct's or its
   * variant's; undefined where the pattern names none (§11.3).
   */
  readonly patternFieldsOf: (pattern: FieldsPattern) => readonly FieldMember[] | undefined;
  /** A link of an optional chain (§10.4), such as `a?.b` or the `.c` of `a?.b.c`; else undefined. */
  readonly chainOf: (link: Expression) => ChainLink | undefined;
  /**
   * How `reading`, `s.name` or `s[k]` by a key, reaches its field; undefined where it reads no
   * field: a name of a namespace or a type, or an element `op_index` gives.
   */
  readonly fieldReadOf: (reading: FieldReading) => FieldRead | undefined;
  /**
   * The type of a name the body declares: a variable's, a parameter's, or what a loop, a pattern
   * or a `select` case binds; undefined for any other name.
   */
  readonly declaredTypeOf: (name: Identifier) => Type | undefined;
  /**
   * The field `giver` gives: a field's name in a struct literal, a pattern or an assignment's
   * target, or a call pattern's argument by position, an item of the rest field among them (§11.3).
   */
  readonly fieldGivenBy: (giver: FieldGiver) => FieldMember | undefined;
  /** The fields a String literal of this body names through its expected key domain (§5.2). */
  readonly keyFieldsOf: (literal: StringLiteral) => readonly FieldMember[];
  /**
   * The core tree a sugar was checked as (checker/constructs/desugaring/); undefined for any other
   * node, and for a sugar refused.
   */
  readonly coreOf: (node: Expression) => CoreExpression | undefined;
  /**
   * What checking chose a name to denote where binding left it open (chosen-names.ts): a bare
   * variant, by the type expected of it (§5.3); a block's `it`, by its arity (§6.5).
   */
  readonly chosenEntityOf: (name: Identifier) => Entity | undefined;
  /**
   * Where the call at `site` takes each field of its callee's context from (§6.1): the variable
   * holding the context of the nearest function around it providing the field's name; a field
   * absent from it is one nothing provides, `none`, or `__caller` (§6.1).
   */
  readonly provisionsAt: (site: NodeOf<string>) => ContextProvisions;
  /** The functions a call site chose among, in the order considered; none where nothing was. */
  readonly candidatesAt: (site: ResolvedSite) => readonly CallCandidate[];
  /** The target of each loop exit (§11.1). */
  readonly labels: LabelResolution;
  /**
   * The passes the field loop `header` heads was checked in (§11.2), in the order checked: one per
   * field of a known struct, or one per field a struct constraint names and one for the others
   * (passes.ts), which an instantiation knowing them reads as one per field. Each pass reads the
   * body as that pass checked it.
   */
  readonly passesOf: (header: FieldLoopHeader) => readonly FieldPass[];
  /**
   * What checking decided of `node`: a test or condition, an optional operand's or an iterating
   * construct's test, or a branch or case body (surface/body/decisions.ts): a body decided false
   * never runs, so nothing of it was checked and nothing is lowered.
   */
  readonly decisionOf: (node: DecidedNode) => Decision | undefined;
  /**
   * The operands an operation on a value of type `Never` runs before it stops (§4.1); else undefined.
   */
  readonly stopsAt: (operation: Expression | Assignment) => readonly Expression[] | undefined;
  /** What checking decided a postfix `?` does (§12): its exit, or giving a value never none. */
  readonly propagationOf: (node: Propagate) => Propagation | undefined;
  /**
   * The type the value `read` reads was declared with, where narrowing narrowed the read (proposal
   * 19, Rule 2): its type is then what the value holds there; undefined for any other read.
   */
  readonly narrowedFrom: (read: Expression) => Type | undefined;
  /**
   * The variants of an enum the value `read` reads may hold, where its tests ruled others out
   * (proposal 19, Rule 3), whose shared fields it has; undefined where it may hold any.
   */
  readonly variantsOf: (read: Expression) => Variants | undefined;
  /** What the body produces: `T` for an async function returning `Future<T>`. */
  readonly result: Type;
}

/**
 * A type a body writes: a type node, or an expression naming a type where no value is read, a
 * loop's key over a type's keys (§11.2) or a type indexed by one before `.` (§5.2).
 */
export type WrittenType = TypeNode | Expression;

/** What building a body's flow reads of the checker asking for it (rules/flow/build/). */
export type FlowChecker = Pick<
  Checker,
  | 'bindings'
  | 'parametersOf'
  | 'resultOf'
  | 'fieldsOf'
  | 'variantsOf'
  | 'fitOf'
  | 'typeRules'
  | 'wellKnownType'
  | 'languageFunctions'
  | 'blockOf'
>;

/** A checked body: its facts, and the views of it every fact is read through alike. */
export interface CheckedBody extends BodyFacts {
  /**
   * What the body is read through (§8.1, §11.2): an instantiation's type arguments, and in a pass over
   * a field it names, the loop's key as that field's; none for the body as checked.
   */
  readonly substitution: Substitution;
  /**
   * The body as one instantiation reads it (§8.1): checked once, generically, it records types of
   * its type parameters, each substituted here (wiring/body/facts/instantiation.ts).
   */
  readonly instantiated: (substitution: Substitution, checker: InstantiationReads) => CheckedBody;
  /**
   * A type its declaration names (a parameter's), as this view makes it concrete: as written in the
   * body as checked; substituted and laid out by an instantiation, as lowering's `concreteIn` does.
   */
  readonly concrete: (type: Type) => Type;
  /**
   * The body read as one with `others`, the other passes of the field loops around a node (§11.2),
   * as tools read the node (contexts/passes/pass-views.ts); with none, the body alone, as tools
   * read it.
   */
  readonly joinedWith: (others: readonly CheckedBody[], rules: TypeRules) => JoinedBody;
  /**
   * The flow of `root` (../flow/flow-ir.ts), one the body was checked from: a function's block, a
   * default's value, a constant's initializer; as this view reads the body, built once per
   * `checker`, the revision asking, against which it is built.
   */
  readonly flowOf: (root: Block | Expression, checker: FlowChecker) => FlowFunction;
  /** The flow of a lambda or local function of the body (§6.4), as this view reads it. */
  readonly nestedFlowOf: (node: NestedFunction, checker: FlowChecker) => FlowFunction;
}

/**
 * What an instantiation of a body reads of the program: a field by name, the rules types are built
 * by, and how a value fits, its fits being fitted again at its own types (`FitStep`).
 */
export type InstantiationReads = Pick<
  Checker,
  'fieldNamed' | 'fitOf' | 'fieldNamesOf' | 'typeRules'
>;
