/**
 * The type `match`es and associated types an instantiation reaches, every one of which must name a
 * type (§5.2, §8.1, §4.6): a reduction without end, or an associated type expanding itself, is a
 * compile error where the alias is used, and a generic declaration's uses are used where an
 * instantiation gives its parameters their arguments. A use no case matches names `Never`, no
 * error (resolution/type-matches/type-matches.ts).
 *
 * - A declaration's requirements are the types it holds that a type `match` use or an associated
 *   type with arguments not known yet stands in: its fields, variants and associated types, an
 *   alias's body, and a function's written types, signature and body alike, and its result, with
 *   the type arguments its calls give and their callees' requirements, read through those
 *   arguments, and the structs without fields its code names with type arguments, `Tag<D>` (§5.2);
 *   a struct's or variant's field defaults bring what their calls reach and make alike. These
 *   sets are closed over callees (graphs/closed-sets.ts), so a recursive function, or functions
 *   calling each other, keep every use of the cycle. A generic type a declaration names brings
 *   its requirements by an edge too; one a callee's use reduces to is kept as itself, and the check
 *   reads its requirements through its arguments.
 * - An instantiation substitutes them, and any use whose arguments are then all known reduces:
 *   one naming no type (running past its budget, being itself, or recursive with values that
 *   would hold themselves, types/properties/finiteness.ts; an associated type on a cycle of
 *   expansions, types/traits/conditions/known.ts), the error type carrying it, is reported where
 *   the instantiation is written, its arguments written or inferred alike. A nominal type reached on
 *   the way brings its declaration's requirements, through its own arguments, and a recursive type
 *   what it unfolds to, each once.
 * - A std function writes no type `match` use, and what its type arguments bring is the caller's
 *   to check, so its code is never checked for one.
 * - A use naming no type, written as such, is reported where it is written, by its own
 *   instantiation's check, so a declaration's requirements keep only the uses its own parameters
 *   stand in, but for an alias's body and a type's associated types, which each use of the alias
 *   or the type reduces, whatever its arity: `Bad.Data` on a `struct Bad` reduces where it is used.
 * - A struct spreading a type (§5.2) names no type where the spread gives a field the struct declares
 *   itself (5035), so it stands in itself, its own parameters open, and each instance an
 *   instantiation reaches, through a generic function's types as well as written, is checked so.
 */

import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import type { NominalDeclaration } from '../../../../syntax/declarations/associated-types.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import {
  type FieldsFunction,
  fieldsFunctionsOf,
} from '../../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { TypeAliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { SyntaxNode } from '../../../../syntax/tree/index.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import { isWrittenType } from '../../../../syntax/types/readings.ts';
import type { CheckerContext, CheckerNote, Instantiable } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codeBodiesOf } from '../../../rules/flow/function-code.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { functionCallsWithin } from '../../../surface/calls/call-walks.ts';
import type { FunctionCall } from '../../../surface/calls/resolved-call.ts';
import { typeKeys } from '../../../types/identity/type-keys/index.ts';
import { isKnown } from '../../../types/parts/knowing.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { type Substitution, substitute } from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { spellingText, typeText } from '../../../types/text/type-text.ts';
import type { UnreducedUse } from '../../../types/type/error-type.ts';
import {
  type NominalType,
  ownInstanceOf,
  type RecursiveUse,
  type Type,
} from '../../../types/type/index.ts';
import { unfoldRecursive } from '../../../types/type/recursive-types.ts';
import { typeChildren } from '../../../types/type/type-children.ts';
import { declaredMembers } from '../../../types/written/keys/declared-fields.ts';
import { aliasInstance, type TypeMatchQueries } from '../../../types/written/matches/type-match.ts';
import { nominalEntityOf } from '../../../types/written/names/named-types.ts';
import { fieldNamesOfDeclaration } from '../layout/named-fields.ts';
import { spreadOf } from '../layout/spreads.ts';

/**
 * The diagnostic reporting `failure` at `at`, where the instantiation reaching it is written, its
 * use spelled as every type is (`typeText`): `Bad<Int>.Data` for an associated type's.
 */
export function failureDiagnostic(
  queries: TypeMatchQueries,
  at: AnchoredSpan,
  failure: InstantiationFailure,
) {
  const spelled = ({ declaration, arguments: typeArguments }: RecursiveUse) =>
    typeText(queries.useOf(declaration, typeArguments));
  switch (failure.cause) {
    case 'spreadClash':
      return checkerDiagnostics.spreadFieldClash(at, typeText(failure.struct), failure.field);
    case 'budget':
      return checkerDiagnostics.questionTooLarge(
        at,
        `Which case of ${spelled(failure.use)} matches`,
      );
    case 'itself':
      return checkerDiagnostics.aliasCycle(at, spelled(failure.use));
    case 'holdsItself':
      return checkerDiagnostics.recursiveField(at, spelled(failure.use), failure.field);
    case 'expandsItself':
      return checkerDiagnostics.associatedItself(at, spellingText(failure.use));
    default: {
      const unhandled: never = failure;
      return unhandled;
    }
  }
}

/**
 * What an instantiation reaches that names no type: a use left unreduced, or a struct whose spread
 * gives a field it declares itself (§5.2).
 */
export type InstantiationFailure =
  | UnreducedUse
  | { readonly cause: 'spreadClash'; readonly struct: NominalType; readonly field: string };

/** What a declaration holds before it is closed over those it reaches: its types and its calls. */
interface Held {
  readonly types: readonly Type[];
  /** The calls of generic functions its code makes. */
  readonly calls: readonly FunctionCall[];
}

/** A generic declaration a declaration's requirements reach: a callee, or a type it names. */
interface Reaching {
  readonly declaration: Instantiable;
  readonly typeArguments: readonly Type[];
}

export class ReductionRequirements {
  readonly #checker: CheckerContext;
  readonly #requirements: (declaration: Instantiable) => readonly Type[];

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    const held = checker.entries.table({
      name: 'reduction requirements: held',
      compute: (declaration: Instantiable) => this.#held(declaration),
    });
    this.#requirements = closedSets<CheckerNote, Instantiable, Reaching, Type>(checker.entries, {
      name: 'reduction requirements',
      identityOf: checker.typeKeys.identityOf,
      own: (declaration) => this.#own(declaration, held.get(declaration)),
      edgesOf: (declaration) => reachedFrom(held.get(declaration)),
      targetOf: ({ declaration }) => declaration,
      through: (_declaration, { declaration, typeArguments }, required) =>
        this.#instantiated(declaration, typeArguments, required).filter((type) =>
          this.#readThrough(type),
        ),
      keyOf: (type) => typeKeys.typeKey(type),
      equal: sameNormalFormSpelled,
    });
  }

  /**
   * The first use of a type `match` naming no type, or naming a type whose values never end, that
   * `declaration`, instantiated by `typeArguments`, reaches (the banner); undefined for none.
   */
  failure(
    declaration: Instantiable,
    typeArguments: Substitution,
  ): InstantiationFailure | undefined {
    if (declaration.kind === 'FunctionDeclaration' && !hasTypeParameters(declaration)) {
      // Its types are all known where they are written, which reduces them.
      return undefined;
    }
    const rules = this.#checker.typeRules;
    const seen = new Set<string>();
    const pending = this.#requirements(declaration).map((required) =>
      substitute(required, typeArguments, rules),
    );
    for (let type = pending.pop(); type !== undefined; type = pending.pop()) {
      if (type.kind === 'error' && type.unreduced !== undefined) {
        return type.unreduced;
      }
      const clash = type.kind === 'nominal' ? this.#spreadClash(type) : undefined;
      if (clash !== undefined) {
        return clash;
      }
      const key = typeKeys.typeKey(type);
      if (type.kind !== 'error' && !seen.has(key)) {
        seen.add(key);
        pending.push(...this.#reached(type));
      }
    }
    return undefined;
  }

  /** The first field `struct`'s spread gives that it declares itself, if any (5035). */
  #spreadClash(struct: NominalType): InstantiationFailure | undefined {
    const spread = spreadOf(this.#checker, struct);
    const names = spread && this.#checker.fieldNamesOf(spread);
    const { declaration } = struct.entity;
    const own =
      declaration.kind === 'StructDeclaration' ? fieldNamesOfDeclaration(declaration) : [];
    const field = names?.find((name) => own.includes(name));
    return field === undefined ? undefined : { cause: 'spreadClash', struct, field };
  }

  /**
   * What `type` leads on to: its parts, what a recursive type unfolds to, a nominal's requirements.
   */
  #reached(type: Type): readonly Type[] {
    const parts = typeChildren(type);
    if (type.kind === 'recursive') {
      return [unfoldRecursive(type), ...parts];
    }
    return type.kind === 'nominal' && type.arguments.length > 0
      ? [
          ...this.#instantiated(
            type.entity.declaration,
            type.arguments,
            this.#requirements(type.entity.declaration),
          ),
          ...parts,
        ]
      : parts;
  }

  /** `required`, `declaration`'s requirements, read through `typeArguments`, given its parameters. */
  #instantiated(
    declaration: Instantiable,
    typeArguments: readonly Type[],
    required: readonly Type[],
  ): Type[] {
    const substitution = substitutionFor(declaration.typeParameters, typeArguments);
    return required.map((type) => substitute(type, substitution, this.#checker.typeRules));
  }

  /** The requirements `declaration` holds itself (the banner). */
  #own(declaration: Instantiable, held: Held): readonly Type[] {
    if (declaration.kind === 'TypeAliasDeclaration') {
      return [this.#instance(declaration)];
    }
    const standing = held.types.filter(standsIn);
    if (declaration.kind === 'FunctionDeclaration') {
      return standing;
    }
    // A struct spreading a type stands in itself: its spread may give a field it declares (5035).
    const spreading =
      declaration.kind === 'StructDeclaration' && declaration.spread !== undefined
        ? [ownInstanceOf(nominalEntityOf(this.#checker, declaration))]
        : [];
    return [...standing, ...spreading, ...associated(this.#checker, declaration)];
  }

  /**
   * Whether `type`, a callee's or a named type's requirement read through its type arguments, is
   * kept: one a use still stands in, or a generic type the program declares, which reducing such a
   * use may give (`Pick<Wrap<U>>` giving `Holds<U>`) and the check reads through its arguments
   * (`#reached`). A std type writes no type `match` use, so it brings none.
   */
  #readThrough(type: Type): boolean {
    const checker = this.#checker;
    const namesProgramGeneric = (each: Type): boolean =>
      (each.kind === 'nominal' &&
        each.arguments.length > 0 &&
        !checker.isStd(checker.moduleOf(each.entity.declaration))) ||
      typeChildren(each).some(namesProgramGeneric);
    return standsIn(type) || (!isKnown(type) && namesProgramGeneric(type));
  }

  /** The type `alias` stands for, its own parameters open: a type `match` use left unreduced. */
  #instance(alias: TypeAliasDeclaration): Type {
    const checker = this.#checker;
    return aliasInstance(alias, checker.aliasedType(alias), new Map(), checker.typeRules);
  }

  /** The types `declaration` holds and the generic calls its code makes (the banner). */
  #held(declaration: Instantiable): Held {
    const checker = this.#checker;
    if (declaration.kind === 'FunctionDeclaration') {
      return this.#functionHeld(declaration);
    }
    if (
      declaration.kind === 'ExternStructDeclaration' ||
      declaration.kind === 'TypeAliasDeclaration'
    ) {
      return { types: [], calls: [] };
    }
    const defaults = fieldsFunctionsOf(declaration).map((fields) => this.#defaultsHeld(fields));
    return {
      types: [
        ...declaredMembers(checker, declaration).map((field) => field.type),
        ...defaults.flatMap(({ types }) => types),
      ],
      calls: defaults.flatMap(({ calls }) => calls),
    };
  }

  /**
   * What the defaults of a struct's or variant's fields hold: their calls and the structs without
   * fields they make (§5.2).
   */
  #defaultsHeld(fields: FieldsFunction): Held {
    const checker = this.#checker;
    const defaults = checker.defaultsOf(fields);
    const bodies = defaults === undefined ? [] : [defaults];
    const nodes = nodesUnder(checker.inputs.treeOf(checker.moduleOf(fields)), fields);
    const calls = genericCallsOf(bodies);
    return { types: [...argumentsOf(calls), ...madeBare(nodes, bodies)], calls };
  }

  /**
   * A function's: the types written in it, once its signature and code are checked, its result,
   * which a variant's constructor never writes (§5.3), and the type arguments its calls give.
   */
  #functionHeld(declaration: FunctionDeclaration): Held {
    const checker = this.#checker;
    if (checker.isStd(checker.moduleOf(declaration))) {
      return { types: [], calls: [] };
    }
    const bodies = codeBodiesOf(checker, declaration);
    checker.parametersOf(declaration);
    const result = checker.resultOf(declaration);
    const nodes = nodesUnder(checker.inputs.treeOf(checker.moduleOf(declaration)), declaration);
    const written = nodes.flatMap((node) => {
      const type =
        isWrittenType(node) && node.kind !== 'RestType' ? checker.resolvedTypeOf(node) : undefined;
      return type === undefined ? [] : [type];
    });
    const calls = genericCallsOf(bodies);
    return {
      types: [...written, result, ...argumentsOf(calls), ...madeBare(nodes, bodies)],
      calls,
    };
  }
}

/** The calls of generic functions `bodies` make, at any depth of witnesses. */
function genericCallsOf(bodies: readonly CheckedBody[]): readonly FunctionCall[] {
  return bodies
    .flatMap((body) => body.madeCalls())
    .flatMap(({ call }) => functionCallsWithin(call))
    .filter((call) => call.function.typeParameters.length > 0);
}

/** The type arguments `calls` give. */
function argumentsOf(calls: readonly FunctionCall[]): readonly Type[] {
  return calls.flatMap((call) => call.typeArguments);
}

/**
 * What `held` reaches: each generic callee at its call's type arguments, and each generic type its
 * types name with arguments not known yet, whose requirements its own read through them.
 */
function reachedFrom({ types, calls }: Held): readonly Reaching[] {
  const named = (type: Type): readonly Reaching[] => [
    ...(type.kind === 'nominal' && type.arguments.length > 0 && !isKnown(type)
      ? [{ declaration: type.entity.declaration, typeArguments: type.arguments }]
      : []),
    ...typeChildren(type).flatMap(named),
  ];
  return [
    ...calls.map((call) => ({ declaration: call.function, typeArguments: call.typeArguments })),
    ...types.flatMap(named),
  ];
}

/**
 * Whether a use that may name no type once its arguments are known stands in `type`, its own
 * parameters among them: a type `match` use or an associated type read through a type not known
 * yet. A generic type naming some brings them by an edge (`reachedFrom`), not as itself, so a type
 * holding itself at growing arguments makes no item without end.
 */
function standsIn(type: Type): boolean {
  return !isKnown(type) && mentionsReduction(type);
}

function mentionsReduction(type: Type): boolean {
  return (
    type.kind === 'match' ||
    type.kind === 'associated' ||
    typeChildren(type).some(mentionsReduction)
  );
}

/** The types a type's own associated types stand for, its parameters open (§5.2). */
function associated(checker: CheckerContext, declaration: NominalDeclaration): readonly Type[] {
  return declaration.associatedTypes.map((each) =>
    aliasInstance(each, checker.aliasedType(each), new Map(), checker.typeRules),
  );
}

/** Whether `declaration` has type parameters, which an instantiation gives arguments. */
function hasTypeParameters(declaration: Instantiable): boolean {
  return typeParametersOf(declaration.typeParameters).length > 0;
}

/**
 * The structs without fields that code among `nodes`, as `bodies` checked it, makes by naming them
 * with type arguments, `Tag<D>` (§5.2), which no call records.
 */
function madeBare(nodes: readonly SyntaxNode[], bodies: readonly CheckedBody[]): readonly Type[] {
  return nodes.flatMap((node) =>
    node.kind === 'TypeApplication' ? bodies.flatMap((body) => body.typeOf(node) ?? []) : [],
  );
}
