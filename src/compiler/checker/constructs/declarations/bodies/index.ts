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
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type {
  AliasBody,
  AliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../../../syntax/declarations/type-parameters.ts';
import {
  type TypeParameters,
  typeParametersOf,
} from '../../../../syntax/declarations/type-parameters.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { TypeCase, TypeMatch } from '../../../../syntax/types/type-matches.ts';
import { inferTypesIn } from '../../../../syntax/types/type-matches.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { resolveConstraintSet } from '../../../types/traits/struct-constraints.ts';
import type { MatchType } from '../../../types/type/computed-types.ts';
import { isNominalEntity, parameterType, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import {
  type CaseForm,
  type CasePatternForm,
  matchUse,
  type TypeMatchForm,
  type TypeMatchQueries,
} from '../../../types/written/matches/type-match.ts';
import { TypeMatchExpansion } from '../expansion/type-matches.ts';
import { type BodyOwner, BodyRecursions } from './body-recursion.ts';
import { RecursiveBodies, reportCycle } from './recursive-bodies.ts';

export class Bodies implements TypeMatchQueries {
  readonly #checker: CheckerContext;
  readonly #moduleOf: (owner: AliasDeclaration | TypeParameter) => ModuleId;
  readonly #types: EntryTable<CheckerNote, AliasDeclaration, Type>;
  readonly #matches: EntryTable<CheckerNote, AliasDeclaration, TypeMatchForm | undefined>;
  readonly #caseTypes: EntryTable<CheckerNote, TypeCase, Type, ModuleId>;
  readonly #defaults: EntryTable<CheckerNote, TypeParameter, Type>;
  readonly #expansion: TypeMatchExpansion;
  readonly #recursions: BodyRecursions;
  readonly #recursiveBodies: RecursiveBodies;

  constructor(checker: CheckerContext) {
    const moduleOf = (owner: AliasDeclaration | TypeParameter) => moduleWriting(checker, owner);
    this.#checker = checker;
    this.#moduleOf = moduleOf;
    this.#types = checker.entries.table({
      name: 'aliased types',
      compute: (alias) => this.#aliasedType(alias),
      equal: sameNormalFormSpelled,
      cyclic: {
        standIn: () => errorType,
        reportMember: (member) => reportCycle(checker, moduleOf(member), member),
      },
    });
    this.#matches = checker.entries.table({
      name: 'type matches',
      compute: (alias) => this.#typeMatch(alias),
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
        reportMember: (member) => reportCycle(checker, moduleOf(member), member),
      },
    });
    this.#expansion = new TypeMatchExpansion(checker, this, moduleOf);
    this.#recursions = new BodyRecursions(checker, moduleOf);
    this.#recursiveBodies = new RecursiveBodies(checker, moduleOf, this.#recursions);
  }

  isEndless(alias: AliasDeclaration): boolean {
    return this.#expansion.isEndless(alias);
  }

  aliasedType(alias: AliasDeclaration): Type {
    return this.#types.get(alias);
  }

  defaultTypeOf(parameter: TypeParameter): Type {
    return this.#defaults.get(parameter);
  }

  #defaultOf(parameter: TypeParameter): Type {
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
    const subjectParameter =
      subject.kind === 'parameter' && subject.declaration.kind === 'TypeParameter'
        ? typeParametersOf(parameters).find((each) => each === subject.declaration)
        : undefined;
    const cases = body.cases.flatMap((node): CaseForm[] => {
      if (node.kind !== 'TypeCase') {
        return [];
      }
      const variables = inferTypesIn(node.pattern).map(({ parameter }) => ({
        parameter,
        constraints: resolveConstraintSet(checker, module, parameter.constraints),
      }));
      return [{ node, pattern: this.#patternOf(module, node), variables }];
    });
    return { parameters, subject, subjectParameter, cases };
  }

  #patternOf(module: ModuleId, { pattern }: TypeCase): CasePatternForm {
    switch (pattern.kind) {
      case 'WildcardPattern':
        return { kind: 'any' };
      case 'StructConstraint': {
        const [constraint] = resolveConstraintSet(this.#checker, module, [pattern]).structs;
        return constraint === undefined
          ? { kind: 'type', type: errorType }
          : { kind: 'struct', constraint };
      }
      default:
        return { kind: 'type', type: this.#checker.resolveType(module, pattern) };
    }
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

/** The module writing `owner`, where its type resolves: an associated type's item's. */
function moduleWriting(checker: CheckerContext, owner: AliasDeclaration | TypeParameter): ModuleId {
  return owner.kind === 'AssociatedType'
    ? (checker.bindings.itemModuleOf(owner) ?? unreachable("An associated type is an item's part."))
    : checker.moduleOf(owner);
}
