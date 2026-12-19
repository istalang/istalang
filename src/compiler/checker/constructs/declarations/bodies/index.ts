/**
 * The types written as bodies: type aliases (§4.6), associated types (§5.2), which are aliases
 * too, and type parameters' defaults (§8.1), each resolved once in its module, its declaration's
 * own parameters (a default's, those before it) left open for each use to substitute. One reaching
 * itself where it would have to be known first, directly or through others, is reported at each
 * member of the cycle, which then stands for the error type.
 *
 * One naming itself only inside types built from others is recursive (body-recursion.ts): it
 * stands for the recursive type its group closes to, its parameters given for themselves
 * (recursive-bodies.ts), which a use substitutes as any alias's.
 *
 * One whose body is a type `match` stands for its own unreduced use, its parameters given for
 * themselves: a use reduces it (types/written/matches/type-match.ts `aliasInstance`), so it may
 * refer to itself. Its subject and patterns resolve together, each case's type apart
 * (types/written/matches/type-match.ts).
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { type TypeParameters, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type {
  AliasBody,
  AliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { TypeCase, TypeMatch } from '../../../../syntax/types/type-matches.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { withKindBounds } from '../../../types/traits/derived/kind-bounds.ts';
import type { MatchType } from '../../../types/type/computed/computed-types.ts';
import type { Condition } from '../../../types/type/conditions/conditions.ts';
import {
  isNominalEntity,
  parameterType,
  type Type,
  typeParameterOf,
} from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import {
  type CaseForm,
  matchUse,
  type TypeMatchForm,
  type TypeMatchQueries,
} from '../../../types/written/matches/type-match.ts';
import { resolveCaseCondition } from '../conditions/resolve.ts';
import { TypeMatchExpansion } from '../expansion/type-matches.ts';
import { type BodyHolder, type BodyOwner, moduleOfBody, reportCycle } from './body-owners.ts';
import { BodyRecursions } from './body-recursion.ts';
import { RecursiveBodies } from './recursive-bodies.ts';

export class Bodies implements TypeMatchQueries {
  readonly #checker: CheckerContext;
  readonly #moduleOf: (holder: BodyHolder) => ModuleId;
  readonly #types: EntryTable<CheckerNote, AliasDeclaration, Type>;
  readonly #matches: EntryTable<CheckerNote, AliasDeclaration, TypeMatchForm | undefined>;
  readonly #caseTypes: EntryTable<CheckerNote, TypeCase, Type, ModuleId>;
  readonly #defaults: EntryTable<CheckerNote, TypeBinder, Type>;
  readonly #expansion: TypeMatchExpansion;
  readonly #recursions: BodyRecursions;
  readonly #recursiveBodies: RecursiveBodies;

  constructor(checker: CheckerContext) {
    const moduleOf = (holder: BodyHolder) => moduleOfBody(checker, holder);
    this.#checker = checker;
    this.#moduleOf = moduleOf;
    this.#types = checker.entries.table({
      name: 'aliased types',
      compute: (alias) => this.#aliasedType(alias),
      equal: sameNormalFormSpelled,
      cyclic: {
        standIn: () => errorType,
        reportMember: (member) => reportCycle(checker, member),
      },
    });
    this.#matches = checker.entries.table({
      name: 'type matches',
      compute: (alias) => this.#typeMatch(alias),
      // A subject reaching its own match through another alias's body must be known first: no case
      // can be chosen, so the match reduces to nothing it states. One naming its alias itself
      // never gets here: reducing that use reaches the use again first, reported where written.
      cyclic: {
        standIn: (alias) => ({
          parameters: this.#parametersOf(alias),
          subject: errorType,
          subjectParameter: undefined,
          cases: [],
        }),
        reportMember: (member) => reportCycle(checker, member),
      },
    });
    this.#caseTypes = checker.entries.table({
      name: 'type match cases',
      compute: (node, module) => checker.resolveType(module, node.type),
      equal: sameNormalFormSpelled,
      cyclic: { standIn: () => errorType },
    });
    this.#defaults = checker.entries.table({
      name: 'type parameter defaults',
      compute: (parameter) => this.#defaultOf(parameter),
      equal: sameNormalFormSpelled,
      cyclic: {
        standIn: () => errorType,
        reportMember: (member) => reportCycle(checker, member),
      },
    });
    this.#expansion = new TypeMatchExpansion(checker, this, moduleOf);
    this.#recursions = new BodyRecursions(checker);
    this.#recursiveBodies = new RecursiveBodies(checker, this.#recursions);
  }

  isEndless(alias: AliasDeclaration): boolean {
    return this.#expansion.isEndless(alias);
  }

  reachedFrom(alias: AliasDeclaration): ReadonlySet<AliasDeclaration> {
    return this.#expansion.reachedFrom(alias);
  }

  resolving(): boolean {
    return this.#matches.anyRunning() || this.#caseTypes.anyRunning();
  }

  aliasedType(alias: AliasDeclaration): Type {
    return this.#types.get(alias);
  }

  defaultTypeOf(parameter: TypeBinder): Type {
    return this.#defaults.get(parameter);
  }

  #defaultOf(parameter: TypeBinder): Type {
    const body = parameter.defaultType;
    return body === undefined ? errorType : this.#bodyType(parameter, body);
  }

  /** The type `owner`'s `body` stands for: closed with its group where it is recursive. */
  #bodyType(owner: BodyOwner, body: TypeNode): Type {
    const recursion = this.#recursions.recursionOf(owner);
    if (recursion.kind === 'recursive') {
      return this.#recursiveBodies.closed(owner);
    }
    return recursion.kind === 'irregular'
      ? errorType
      : this.#checker.resolveType(this.#moduleOf(owner), body);
  }

  /** The subject and cases of `alias`'s type `match` (§4.6); undefined when its body is a type. */
  typeMatchOf(alias: AliasDeclaration): TypeMatchForm | undefined {
    return this.#matches.get(alias);
  }

  /** The type the case `node` of `alias`'s type `match` gives, its variables open. */
  caseTypeOf(alias: AliasDeclaration, node: TypeCase): Type {
    return this.#caseTypes.get(node, this.#moduleOf(alias));
  }

  #aliasedType(alias: AliasDeclaration): Type {
    const body: AliasBody = alias.type;
    if (body.kind === 'TypeMatch') {
      return this.useOf(alias, typeParametersOf(this.#parametersOf(alias)).map(parameterType));
    }
    // An associated type takes no part in recursion (body-recursion.ts).
    return alias.kind === 'TypeAliasDeclaration'
      ? this.#bodyType(alias, body)
      : this.#checker.resolveType(this.#moduleOf(alias), body);
  }

  #typeMatch(alias: AliasDeclaration): TypeMatchForm | undefined {
    const body: AliasBody = alias.type;
    return body.kind === 'TypeMatch' ? this.#formOf(alias, body) : undefined;
  }

  #formOf(alias: AliasDeclaration, body: TypeMatch): TypeMatchForm {
    const checker = this.#checker;
    const module = this.#moduleOf(alias);
    const parameters = this.#parametersOf(alias);
    const subject = checker.resolveType(module, body.subject);
    const subjectDeclaration = typeParameterOf(subject);
    const subjectParameter =
      subjectDeclaration === undefined
        ? undefined
        : typeParametersOf(parameters).find((each) => each === subjectDeclaration);
    const cases = body.cases.flatMap((node): CaseForm[] =>
      node.kind === 'TypeCase' ? [{ node, pattern: this.#patternOf(module, node) }] : [],
    );
    return { parameters, subject, subjectParameter, cases };
  }

  /**
   * What the case `node` matches, with the kinds its shape's entries imply, as any shape not a
   * binder's (`withKindBounds`).
   */
  #patternOf(module: ModuleId, node: TypeCase): Condition {
    const checker = this.#checker;
    return withKindBounds(checker, resolveCaseCondition(checker, module, node), {
      subject: 'none',
      kinds: 'implied',
    });
  }

  useOf(alias: AliasDeclaration, typeArguments: readonly Type[]): MatchType {
    if (alias.kind === 'TypeAliasDeclaration') {
      return matchUse(alias, typeArguments);
    }
    const owner = this.#ownerOf(alias);
    const name = owner !== undefined && 'name' in owner ? owner.name?.text : undefined;
    const entity =
      name === undefined
        ? undefined
        : this.#checker.bindings.topLevelNamed(this.#moduleOf(alias), name);
    return matchUse(
      alias,
      typeArguments,
      entity?.kind === 'type' && isNominalEntity(entity) ? entity : undefined,
    );
  }

  /** What a use of `alias` gives arguments for: its own parameters, or its declaration's. */
  #parametersOf(alias: AliasDeclaration): TypeParameters {
    if (alias.kind === 'TypeAliasDeclaration') {
      return alias.typeParameters;
    }
    const owner = this.#ownerOf(alias);
    return owner !== undefined && 'typeParameters' in owner ? owner.typeParameters : [];
  }

  /** The declaration an associated type is a part of. */
  #ownerOf(alias: AssociatedType) {
    return parentOf(this.#checker.inputs.treeOf(this.#moduleOf(alias)), alias);
  }
}
