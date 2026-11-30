/**
 * The types recursive aliases close to (§4.6), and recursive defaults (§8.1), a default being a
 * body too: each owner's group (alias-recursion.ts) closes together, so mutually recursive owners
 * are one graph (types/algebra/recursion/closing.ts).
 *
 * - A body is resolved for closing apart from the checker's own resolution of its nodes, each use
 *   of a group owner standing as a placeholder, a type parameter keyed by that owner (`resolveClosing`
 *   in types/written/resolve-type.ts). Resolving it as written would need the owner closed first.
 *   Its nodes resolve again as written, with each use the closed type, which is what everything
 *   else reads; that resolution reports, and notes the constraint checks.
 * - An alias's placeholder is keyed by the alias, which nothing else holds. A default's is keyed by
 *   its own parameter, which a later default of the same declaration may also name as an open
 *   parameter (`P<B = Array<P>, C = Map<B, P>>`); the two never meet only because regularity keeps
 *   two defaults of one declaration out of one group, each passing the other's parameters.
 * - Regularity (5128) makes every use inside the group pass its referring owner's own parameters,
 *   in order (a default's are the ones before it), so each body is written in the closing owner's
 *   parameters by renaming them, and a placeholder needs no arguments.
 * - Each alias of a group closes the group on its own, its own body first, so what it closes to
 *   depends on its group alone, whichever alias was asked first.
 * - A group closing to the error type none of its bodies holds is a cycle no guard breaks once its
 *   aliases and type `match`es are expanded: reported as one (5106), so no error type is left
 *   unexplained (alias-recursion.ts decides guards from what aliases do with their arguments, so
 *   this is what it can't see).
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../../../syntax/declarations/type-parameters.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { recursiveOf } from '../../../types/algebra/recursion/index.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import type { ParameterKey, Type } from '../../../types/type/index.ts';
import { parameterType } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { resolveClosing } from '../../../types/written/resolve-type.ts';
import { type AliasRecursions, type BodyOwner, bodyNodeOf } from './alias-recursion.ts';

export class RecursiveBodies {
  readonly #checker: CheckerContext;
  readonly #moduleOf: (alias: BodyOwner) => ModuleId;
  readonly #recursions: AliasRecursions;
  /** Each alias's body resolved for closing, its group's uses placeholders. */
  readonly #bodies: EntryTable<CheckerNote, BodyOwner, Type>;

  constructor(
    checker: CheckerContext,
    moduleOf: (alias: BodyOwner) => ModuleId,
    recursions: AliasRecursions,
  ) {
    this.#checker = checker;
    this.#moduleOf = moduleOf;
    this.#recursions = recursions;
    this.#bodies = checker.entries.table({
      name: 'recursive alias bodies',
      compute: (alias) => this.#bodyOf(alias),
      equal: sameNormalFormSpelled,
      cyclic: {
        standIn: () => errorType,
        reportMember: (member) => reportCycle(checker, moduleOf(member), member),
      },
    });
  }

  /** The type the recursive `alias` closes to, its own parameters open (the banner). */
  closed(alias: BodyOwner): Type {
    const group = this.#recursions.groupOf(alias);
    const parameters = this.#recursions.ownParametersOf(alias).map(parameterType);
    const rules = this.#checker.typeRules;
    const bodies = group.map((member) =>
      member === alias
        ? this.#bodies.get(member)
        : substitute(
            this.#bodies.get(member),
            new Map(
              this.#recursions
                .ownParametersOf(member)
                .map((each, index) => [each, parameters[index] ?? errorType] as const),
            ),
            rules,
          ),
    );
    const indexes = new Map<ParameterKey, number>(group.map((member, index) => [member, index]));
    const [closed = errorType] = recursiveOf({
      bodies,
      placeholderOf: (type) =>
        type.kind === 'parameter' ? indexes.get(type.declaration) : undefined,
      labels: group.map((member) =>
        member.kind === 'TypeAliasDeclaration'
          ? { kind: 'alias', declaration: member, arguments: parameters }
          : undefined,
      ),
      rules,
    });
    if (mentionsError(closed) && !bodies.some(mentionsError)) {
      // A cycle no guard breaks once its aliases and type `match`es are expanded names no type.
      reportCycle(this.#checker, this.#moduleOf(alias), alias);
      return errorType;
    }
    return closed;
  }

  #bodyOf(alias: BodyOwner): Type {
    const body = bodyNodeOf(alias);
    if (body === undefined) {
      return errorType;
    }
    const module = this.#moduleOf(alias);
    const group = new Set(this.#recursions.groupOf(alias));
    return resolveClosing(this.#checker, module, body, {
      aliases: group,
      writesUse: (node) => this.#recursions.writesReference(module, node, group),
    });
  }
}

/** Reports `owner`, an alias or a default, reached again where it would have to be known first. */
export function reportCycle(
  checker: CheckerContext,
  module: ModuleId,
  owner: AliasDeclaration | TypeParameter,
): void {
  const { span, text } = owner.name;
  checker.report(
    module,
    owner.kind === 'TypeParameter'
      ? checkerDiagnostics.defaultCycle(span, text)
      : checkerDiagnostics.aliasCycle(span, text),
  );
}
