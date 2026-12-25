/**
 * The types recursive aliases close to (§4.6), and recursive defaults (§8.1), a default being a
 * body too: each owner's group (body-recursion.ts) closes together, so mutually recursive owners
 * are one graph (types/algebra/recursion/closing.ts).
 *
 * - A body is resolved for closing apart from the checker's own resolution of its nodes, each use
 *   of a group owner standing as a placeholder, a type parameter keyed by what only that owner
 *   holds (`placeholderFor`, body-owners.ts; `resolveClosing` in types/written/resolve-type.ts).
 *   Resolving it as written would need the owner closed first. Its nodes resolve again as
 *   written, with each use the closed type, which is what everything else reads; that resolution
 *   reports, and notes its checks.
 * - Regularity (5128, a default's 5142) makes every use inside the group pass its referring
 *   owner's own parameters, in order (a default's are the ones before it), so each body is written
 *   in the closing owner's parameters by renaming them, and a placeholder needs no arguments.
 * - Each alias of a group closes the group on its own, its own body first, so what it closes to
 *   depends on its group alone, whichever alias was asked first.
 * - A group closing to the error type none of its bodies holds is a cycle no guard breaks once its
 *   aliases and type `match`es are expanded: reported as one (5106), so no error type is left
 *   unexplained (body-recursion.ts decides guards from what aliases do with their arguments, so
 *   this is what it can't see).
 */

import type { EntryTable } from '../../../../../foundation/structures/memo/entries/index.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { recursiveOf } from '../../../types/algebra/recursion/index.ts';
import { sameNormalFormSpelled } from '../../../types/parts/spellings.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import type { ParameterKey, Type } from '../../../types/type/index.ts';
import { parameterType } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { resolveClosing } from '../../../types/written/resolve-type.ts';
import {
  type BodyOwner,
  bodyNodeOf,
  moduleOfBody,
  ownParametersOf,
  placeholderFor,
  placeholderKeyOf,
  reportCycle,
} from './body-owners.ts';
import type { BodyRecursions } from './body-recursion.ts';

export class RecursiveBodies {
  readonly #checker: CheckerContext;
  readonly #recursions: BodyRecursions;
  /** Each owner's body resolved for closing, its group's uses placeholders. */
  readonly #bodies: EntryTable<CheckerNote, BodyOwner, Type>;

  constructor(checker: CheckerContext, recursions: BodyRecursions) {
    this.#checker = checker;
    this.#recursions = recursions;
    this.#bodies = checker.entries.table({
      name: 'recursive bodies',
      compute: (owner) => this.#bodyOf(owner),
      equal: sameNormalFormSpelled,
      cyclic: {
        standIn: () => errorType,
        reportMember: (member) => reportCycle(checker, member),
      },
    });
  }

  /** The type the recursive `owner` closes to, its own parameters open (the banner). */
  closed(owner: BodyOwner): Type {
    const group = this.#recursions.groupOf(owner);
    const parameters = ownParametersOf(this.#checker, owner).map(parameterType);
    const rules = this.#checker.typeRules;
    const bodies = group.map((member) =>
      member === owner
        ? this.#bodies.get(member)
        : substitute(
            this.#bodies.get(member),
            substitutionFor(ownParametersOf(this.#checker, member), parameters),
            rules,
          ),
    );
    const indexes = new Map<ParameterKey, number>(
      group.map((member, index) => [placeholderKeyOf(member), index]),
    );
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
      reportCycle(this.#checker, owner);
      return errorType;
    }
    return closed;
  }

  #bodyOf(owner: BodyOwner): Type {
    const body = bodyNodeOf(owner);
    if (body === undefined) {
      return errorType;
    }
    const module = moduleOfBody(this.#checker, owner);
    const group = new Set(this.#recursions.groupOf(owner));
    return resolveClosing(this.#checker, module, body, {
      owners: group,
      placeholderOf: placeholderFor,
      writesUse: (node) => this.#recursions.writesReference(module, node, group),
    });
  }
}
