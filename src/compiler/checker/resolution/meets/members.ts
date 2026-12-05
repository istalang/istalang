/**
 * Which alternative of a condition each member of a union subject meets (Rule 3, ./index.ts
 * `byMembers`): an assignment, searched in the order the alternatives are written, where an
 * alternative holding a shape is met by one member at most, so narrowing to it leaves a struct type,
 * and one asking of the subject whole (`in U`, `exactly`) by none. A search, not the first
 * alternative each member meets: `{ y: Int } | { x: Int }` takes `Point | Yy` though `Point` meets
 * both, by `Yy` taking `{ y: Int }`.
 *
 * What takes an alternative is the asker's: a member of the union, or a share of one known only
 * per instantiation (./index.ts `sharesOf`).
 */

import { assignedApart } from '../../../../foundation/structures/assignment.ts';
import { asksWhole, takesOneMember } from '../../types/conditions/reading/member-taking.ts';
import type { Answer } from '../../types/type/answers.ts';
import type { ConditionVariable, Conjunction } from '../../types/type/conditions/conditions.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';
import type { Matching } from './matching.ts';

/** Whether `member` meets `alternative`, binding into `matching` (./index.ts `byMembers`). */
export type AlternativeJudge<Member> = (
  matching: Matching,
  alternative: Conjunction,
  member: Member,
) => Answer;

/** What the members bind apart, and the named variables the alternatives they meet find. */
export interface HeldApart {
  readonly bindings: readonly ReadonlyMap<OpenKey, Type>[];
  readonly variables: readonly ConditionVariable[];
}

/** The banner's assignment of `members` to `alternatives`; undefined where none exists. */
export function heldApart<Member>(
  matching: Matching,
  members: readonly Member[],
  alternatives: readonly Conjunction[],
  judge: AlternativeJudge<Member>,
): HeldApart | undefined {
  const found = assignedApart(members, {
    slots: alternatives.filter((each) => !asksWhole(each)),
    // Each member judges into a copy of `matching`, so what it binds is its own.
    gives: (member, alternative) => {
      const apart: Matching = { ...matching, bound: new Map(matching.bound) };
      return judge(apart, alternative, member).kind === 'yes' ? apart.bound : undefined;
    },
    takesOne: takesOneMember,
  });
  return (
    found && {
      bindings: found.map(([, bound]) => new Map([...bound].filter(([key]) => isNamed(key)))),
      variables: [
        ...new Set(
          found.flatMap(([{ variables }]) => variables.filter(({ variable }) => isNamed(variable))),
        ),
      ],
    }
  );
}

/**
 * Whether a case reads what `variable` binds: an anonymous one, a condition at a nested position,
 * binds apart in each member, as nothing reads it.
 */
function isNamed(variable: OpenKey): boolean {
  return variable.kind !== 'NestedCondition';
}
