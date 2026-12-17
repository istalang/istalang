/**
 * What tools ask of a checked program by position: what an identifier denotes, the checked body
 * holding a node, the type a written type denotes, and the members a type has. A model check.ts
 * names; lookup/ answers it.
 *
 * - Every identifier is answered alike, wherever it stands: in a body, a signature, a type, an
 *   import or a declaring name. One query serves going to a definition, finding references,
 *   renaming and hovering, so they never disagree about what a name means.
 * - A query about a module answers as that module checked whole, so an answer never depends on
 *   what was asked before it.
 * - A body is read at a node as one (`JoinedBody`, §11.2): the passes of the field loops around the
 *   node, each fact joined as its entry says (wiring/body/facts/). A call can't join another into
 *   one, as types join into a union, so where passes resolve one text differently, tools read every
 *   pass's call: `show(v)` over a struct's `Int` and `String` fields calls both overloads. Lowering
 *   reads each pass apart (body/checked-body.ts `CheckedBody`), one call per site.
 */

import type { NamedFunction, NameOrigin } from '../../binder/bindings.ts';
import type { Entity } from '../../binder/entities/index.ts';
import type { NamespaceEntity } from '../../binder/entities/namespaces.ts';
import type { VariantEntity } from '../../binder/entities/types.ts';
import type { VariableEntity } from '../../binder/entities/variables.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type {
  AssociatedType,
  AssociatingDeclaration,
  RequiredAssociatedType,
} from '../../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../syntax/expressions/access/index.ts';
import type { Call } from '../../syntax/expressions/calls/index.ts';
import type { Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../syntax/expressions/index.ts';
import type { StringLiteral } from '../../syntax/expressions/literals/literals.ts';
import type { Loop } from '../../syntax/statements/loops.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import type { Variants } from '../contexts/narrowing-facts.ts';
import type { Substitution } from '../types/parts/substitution.ts';
import type { Naming } from '../types/text/naming.ts';
import type { FieldMember, NominalType, Type } from '../types/type/index.ts';
import type { BodyFacts, WrittenType } from './body/checked-body.ts';
import type { CheckedFunction } from './body/checked-function.ts';
import type { FunctionNaming, ResolvedSite } from './calls/call-sites.ts';
import type { ResolvedCall } from './calls/resolved-call.ts';
import type { VariantMember } from './declared/checked-layout.ts';

/** A loop written with a label, which `break` and `continue` may name (§11.1). */
export type LabelledLoop = Loop & { readonly label: Identifier };

/** What names a type: a declared one, a primitive, or `Self` inside a trait. */
type TypeNaming = Extract<Entity, { readonly kind: 'type' | 'primitive' | 'self' }>;

/**
 * A declaration an identifier names: a variable (a parameter, a constant, a binding or a local
 * function among them), a field or a variant; a function, a type or a namespace; or a loop's label,
 * of `module`, which its exits name (§11.1).
 */
type Declared =
  | {
      readonly kind: 'variable';
      readonly entity: VariableEntity;
      readonly exactFraction?: string | undefined;
    }
  | { readonly kind: 'field'; readonly field: FieldMember }
  | { readonly kind: 'variant'; readonly entity: VariantEntity }
  | { readonly kind: 'function'; readonly declaration: FunctionDeclaration }
  | { readonly kind: 'type'; readonly entity: TypeNaming }
  | { readonly kind: 'namespace'; readonly entity: NamespaceEntity }
  | { readonly kind: 'label'; readonly module: ModuleId; readonly loop: LabelledLoop };

/**
 * What an identifier denotes: the declaration it names, and its type there: an expression's as
 * checked, a declared name's, a field's or a type's, a written type's with its type arguments, a
 * variant's enum; undefined where it has none.
 */
export interface Denotation {
  readonly origins: readonly NameOrigin[];
  readonly declared: Declared;
  readonly type: Type | undefined;
}

/**
 * A member a value is read through by calling a function, as a field is read: a getter (§5.2), or a
 * key of a keyed index (§10.2). Its name, the function, and the type it gives read on that value.
 */
export interface ReadMember {
  readonly name: string;
  readonly declaration: FunctionDeclaration;
  readonly type: Type;
}

/** What a value of a type has, by name (§5.2, §6.2, §8.2, §11.3). */
export interface TypeMembers {
  readonly fields: readonly FieldMember[];
  readonly variants: readonly VariantMember[];
  /**
   * Functions taking it as `self`, among those its module sees and those beside the type (§13.1).
   */
  readonly methods: readonly NamedFunction[];
  /** Getters taking it as `self`, read as fields are, found as its methods are (§5.2). */
  readonly getters: readonly ReadMember[];
  /** The keys its keyed indexes take, read as fields are (§10.2). */
  readonly keys: readonly ReadMember[];
  /** Functions declared on the type, `fn Type.name`, that its module sees (§6.2). */
  readonly statics: readonly FunctionDeclaration[];
  /** What declares each associated type it has (§5.2): its own, or its traits' requirements. */
  readonly associatedTypes: readonly (AssociatedType | RequiredAssociatedType)[];
  /**
   * The names a read, or a call, through a value of it finds two meanings of (§5.2), every such
   * use an error: a field beside a getter, any member beside a keyed index's key, a field or a
   * getter beside a method.
   */
  readonly clashing: { readonly reads: ReadonlySet<string>; readonly calls: ReadonlySet<string> };
}

/** What tools ask of a checked program, by module and node. */
/**
 * What an `implements` clause's type lacks (§8.2), as a tool reads it to declare it: the type, at
 * its own type parameters, and each requirement it lacks.
 */
export interface MissingMembers {
  readonly self: NominalType;
  readonly members: readonly MissingMember[];
}

/**
 * A requirement an `implements` clause's type lacks: a function the trait requires, with `Self` and
 * the trait's parameters mapped to the type's; a getter, with the result it must give; or a field
 * a shape names one type for.
 */
type MissingMember =
  | {
      readonly kind: 'function';
      readonly declaration: FunctionDeclaration;
      readonly substitution: Substitution;
    }
  | { readonly kind: 'getter'; readonly name: string; readonly result: Type }
  | { readonly kind: 'field'; readonly name: string; readonly type: Type };

export interface LookupQueries {
  /**
   * What `declaration`'s `implements` clause asks that it lacks, every requirement of it (§8.2);
   * undefined without a clause.
   */
  readonly missingMembersOf: (
    module: ModuleId,
    declaration: AssociatingDeclaration,
  ) => MissingMembers | undefined;
  /** The default positions used by ordinary overload resolution, including those an alias inherits. */
  readonly parameterDefaultsOf: (declaration: FunctionDeclaration) => readonly boolean[];
  /**
   * What `name`, an identifier of `module`, denotes: nothing for a name that denotes nothing, two
   * for a shorthand, `Pair{first}` or `case Pair{first}`, which names a field and a variable.
   */
  readonly denotationsOf: (module: ModuleId, name: Identifier) => readonly Denotation[];
  /**
   * What `literal`, a String literal of `module`, denotes as a key (§5.2 Key types): the field of
   * the struct it is a key of; nothing for a literal that is no key.
   */
  readonly keyDenotationsOf: (module: ModuleId, literal: StringLiteral) => readonly Denotation[];
  /**
   * The checked body holding `node` of `module`: a function's, its parameters' defaults, a
   * struct's or variant's field defaults, a constant's, or an annotation's; undefined outside them.
   */
  readonly bodyHolding: (module: ModuleId, node: SyntaxNode) => JoinedBody | undefined;
  /**
   * The type the written type `node` of `module` denotes; undefined where checking resolved none,
   * such as a pattern's or a struct literal's type, or a constraint's trait.
   */
  readonly typeOfNode: (module: ModuleId, node: TypeNode) => Type | undefined;
  /**
   * What a value of `type` has, as `module` sees it; read through `access`, only the methods a
   * call through it may choose (a method taking `&self` needs a place, §7.3); of an enum's value
   * its tests left `variants` alone, the fields those share (proposal 19, Rule 3).
   */
  readonly accessibleMembersOf: (
    module: ModuleId,
    type: Type,
    access?: MemberAccess,
    variants?: Variants,
  ) => TypeMembers;
  /** The functions visible under a member name at this call, or undefined for an unqualified call. */
  readonly memberCallTargets: (
    module: ModuleId,
    name: string,
    call: Call,
    body: JoinedBody,
  ) => readonly FunctionDeclaration[] | undefined;
  /**
   * `type`, a named open type (a type parameter, an associated type, §8.2), as its binder writes it
   * with the condition it is known by (`boundText`), `substitution` applied to it, `naming` told of
   * the declarations it names: `T: Priced & Labeled`; undefined for any other type, which no
   * source binds, or one known by nothing.
   */
  readonly boundTextOf: (
    type: Type,
    substitution?: Substitution,
    naming?: Naming,
  ) => string | undefined;
  /**
   * The type every value of an open `type` is below, as what it is known by says (`S: S1 | S2` is
   * below `S1 | S2`; types/conditions/reading/open-bounds.ts); undefined for any other type.
   */
  readonly openUpperBoundOf: (type: Type) => Type | undefined;
  /**
   * The names `module` reads by name rather than through a declaration (§8.2, proposal 22 Rule 1):
   * what each trait requires, and every shape's entries, written in braces or converted from a
   * struct type by `extends` or `any`.
   */
  readonly namesReadByName: (module: ModuleId) => ReadonlySet<string>;
  /**
   * Whether a value of `type` holds a shared struct's handle at any depth, on the one walk of what
   * values hold (types/properties/value-walk.ts): a place may start behind it (§7.3).
   */
  readonly holdsShared: (type: Type) => boolean;
  /**
   * Whether `variable` may change, as the body declaring it checked it: a `let`, or a parameter
   * taking a reference by its written `&` or its expected function type's (§7.1, §7.3).
   */
  readonly isChangeable: (variable: VariableEntity) => boolean;
}

/**
 * The facts a body answers that tools also read once per pass, by the name they read every pass's
 * answer under: a function or a call, which passes don't join, and a type, an expression's or a
 * written one, whose passes each take members of their own.
 */
export const listedFacts = {
  typeOf: 'typesOf',
  lookedUpOn: 'lookupTypesOf',
  writtenTypeOf: 'writtenTypesOf',
  resolved: 'callsAt',
  functionValues: 'functionValuesAt',
  functionOf: 'functionsOf',
} as const satisfies Partial<Record<keyof BodyFacts, keyof ListedFacts>>;

/** The facts a body answers that tools read as one across passes, as each pass answers them. */
export const joinedFacts = [
  'typeOf',
  'lookedUpOn',
  'writtenTypeOf',
  'expectedOf',
  'valueCalls',
  'madeCalls',
  'literalFieldsOf',
  'patternOf',
  'matchedTypeOf',
  'patternFieldsOf',
  'chainOf',
  'fieldReadOf',
  'variantsOf',
  'declaredTypeOf',
  'isChangeable',
  'fieldGivenBy',
  'keyFieldsOf',
  'coreOf',
  'chosenEntityOf',
  'candidatesAt',
  'labels',
] as const satisfies readonly (keyof BodyFacts)[];

/**
 * What tools read of a type, a call or a function across passes: each distinct one a pass checked,
 * in pass order.
 */
export interface ListedFacts {
  /** The types `expression` has: each distinct one a pass checked it as. */
  readonly typesOf: (expression: Expression) => readonly Type[];
  /** The types `access`'s member was looked up on: each distinct one a pass read its target as. */
  readonly lookupTypesOf: (access: MemberAccess) => readonly Type[];
  /** The types the written type `node` denotes: each distinct one a pass resolved it to. */
  readonly writtenTypesOf: (node: WrittenType) => readonly Type[];
  /** The functions `site` calls: each one a pass resolved it to. */
  readonly callsAt: (site: ResolvedSite) => readonly ResolvedCall[];
  /** The functions `naming` names as a value: each one a pass resolved it to. */
  readonly functionValuesAt: (naming: FunctionNaming) => readonly ResolvedCall[];
  /** A lambda or local function as each pass checked it: one for each type it was checked as. */
  readonly functionsOf: (node: Lambda | FunctionDeclaration) => readonly CheckedFunction[];
}

/**
 * A body as tools read it at a node: the passes of the field loops around the node read as one
 * (§11.2), each fact joined as its entry says (wiring/body/facts/), calls and functions listed.
 */
export type JoinedBody = Pick<BodyFacts, (typeof joinedFacts)[number]> & ListedFacts;
