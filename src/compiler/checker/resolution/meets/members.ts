/**
 * Which alternative of a condition each member of a union subject meets (Rule 3, ./index.ts
 * `byMembers`): an assignment, searched in the order the alternatives are written, where an
 * alternative holding a shape is met by one member at most, so narrowing to it leaves a struct type,
 * and one asking of the subject whole (`in U`, `exactly`) by none. A search, not the first
 * alternative each member meets: `{ y: Int } | { x: Int }` takes `Point | Yy` though `Point` meets
 * both, by `Yy` taking `{ y: Int }`.
 */

import type { ConditionVariable, Conjunction } from '../../types/type/conditions/conditions.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';
import type { Judged, Matching } from './matching.ts';

/** Whether `member` meets `alternative`, binding into `matching` (./index.ts `alternativeJudged`). */
export type AlternativeJudge = (
  matching: Matching,
  alternative: Conjunction,
  member: Type,
) => Judged;

/** What the members bind apart, and the named variables the alternatives they meet find. */
export interface HeldApart {
  readonly bindings: readonly ReadonlyMap<OpenKey, Type>[];
  readonly variables: readonly ConditionVariable[];
}

/** The banner's assignment of `members` to `alternatives`; undefined where none exists. */
export function heldApart(
  matching: Matching,
  members: readonly Type[],
  alternatives: readonly Conjunction[],
  judge: AlternativeJudge,
): HeldApart | undefined {
  // What the members from `index` on find depends only on `index` and the shape alternatives
  // `taken`, since each member judges into a copy of `matching`: one search per pair, or the
  // backtracking is exponential in the members where a late one meets nothing.
  const searched = new Map<string, HeldApart | undefined>();
  const assigned = (index: number, taken: ReadonlySet<Conjunction>): HeldApart | undefined => {
    const key = `${index}:${alternatives.map((each) => (taken.has(each) ? 1 : 0)).join('')}`;
    if (!searched.has(key)) {
      searched.set(key, searchedFrom(index, taken));
    }
    return searched.get(key);
  };
  // The members from `index` on, each meeting an alternative `taken` leaves.
  const searchedFrom = (index: number, taken: ReadonlySet<Conjunction>): HeldApart | undefined => {
    const member = members[index];
    if (member === undefined) {
      return { bindings: [], variables: [] };
    }
    const open = alternatives.filter((each) => !(taken.has(each) || asksWhole(each)));
    for (const alternative of open) {
      const found = meeting(index, member, { alternative, taken });
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  // `member` meeting `alternative`, and the members after it assigned around it.
  const meeting = (
    index: number,
    member: Type,
    { alternative, taken }: { alternative: Conjunction; taken: ReadonlySet<Conjunction> },
  ): HeldApart | undefined => {
    const apart: Matching = { ...matching, bound: new Map(matching.bound) };
    if (judge(apart, alternative, member).kind !== 'yes') {
      return undefined;
    }
    const rest = assigned(
      index + 1,
      alternative.shape === undefined ? taken : new Set([...taken, alternative]),
    );
    if (rest === undefined) {
      return undefined;
    }
    const named = alternative.variables.filter(({ variable }) => isNamed(variable));
    return {
      bindings: [new Map([...apart.bound].filter(([key]) => isNamed(key))), ...rest.bindings],
      variables: [...new Set([...named, ...rest.variables])],
    };
  };
  return assigned(0, new Set());
}

/**
 * Whether a case reads what `variable` binds: an anonymous one, a condition at a nested position,
 * binds apart in each member, as nothing reads it.
 */
function isNamed(variable: OpenKey): boolean {
  return variable.kind !== 'NestedCondition';
}

/** Whether `alternative` asks of its subject whole, `in U` or `exactly`, which no member answers. */
function asksWhole({ memberOf, exactly }: Conjunction): boolean {
  return memberOf !== undefined || exactly !== undefined;
}
