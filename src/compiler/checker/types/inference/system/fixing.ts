/**
 * Choices made now (proposal 21, Rule 2): a system's variables settled before the system is, so a
 * call can be chosen or a postponed argument checked by what it is (design.md §4). Each reads the
 * system as it stands, through its `reading` and settling `view`, and fixes what it settles through
 * `fixAs`, an equality its own call requires, so what is learned later agrees with it or conflicts.
 * The system's own methods are these (index.ts).
 *
 * Postponed placeholders stuck because none of them knows yet what is expected of it (i2-scope.md
 * §3) are fixed as Kotlin fixes a variable a postponed argument is stuck on: by its bounds free of
 * the placeholders (`fixingToward`), so fixing proposes and the system fixes (../infer.ts
 * `fixToward`).
 */

import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { Substitution } from '../../parts/substitution.ts';
import { substitute } from '../../parts/substitution.ts';
import { mentionsAnyOf, mentionsError, openKeysIn } from '../../parts/type-parts.ts';
import { type OpenKey, openKeyType, type Type } from '../../type/index.ts';
import {
  expectedChoiceOf,
  type Settling,
  type SettlingOf,
  type SettlingView,
  settleOne,
  settlesFreely,
} from '../settling/settle.ts';
import { fixedIn, openIn, type SystemReading, settlingViewOf } from '../system-reading.ts';
import { type Bound, hasBounds, mentionedBy, relativesOf } from '../variable-bounds.ts';
import { defaultsIn, fixedSubstitution, settledBefore, tentativeSubstitution } from './reading.ts';

/** Where a choice made now fixes: at `site`, if any. */
export interface FixingAt {
  readonly site?: NodeOf<string> | undefined;
  /** Of a type's variables, those to settle, the rest left as they stand; every one if not given. */
  readonly among?: ((variable: OpenKey) => boolean) | undefined;
}

/**
 * How a system settles each variable it settles itself; undefined for one another system settles (a
 * body's local's, a lender scope's), which it reads as standing for itself and never fixes.
 */
export type Policy = (variable: OpenKey) => Settling | undefined;

/** What fixing reads of a system, and how it fixes a variable. */
export interface Fixing {
  readonly reading: SystemReading;
  readonly view: SettlingView;
  readonly fixAs: (variable: OpenKey, type: Type, site?: NodeOf<string>) => void;
}

/** Rule 2 alone for `variable` (settle.ts): what the expected type chooses for it, if anything. */
export function expectedChoiceIn(
  { reading, view }: Fixing,
  variable: OpenKey,
  settling: Settling,
): Type | undefined {
  const told = tentativeSubstitution(reading, mentionedBy(reading.boundsOf(variable)));
  return expectedChoiceOf(variable, told, view, settling);
}

/**
 * Settles `variable` now and fixes it, after what it waits on, in the order settling all of them
 * would (design.md §4, `settledBefore`); each as `policy` says, one it has none for read as
 * standing for itself, never fixed.
 */
export function fixVariable(
  fixing: Fixing,
  variable: OpenKey,
  policy: Policy,
  { site, fixed = new Set<OpenKey>() }: FixingAt & { fixed?: Set<OpenKey> } = {},
): void {
  const { reading, view, fixAs } = fixing;
  const settling = policy(variable);
  if (settling === undefined) {
    return;
  }
  fixed.add(variable);
  const before = settledBefore(variable, reading);
  for (const other of before) {
    if (!fixed.has(other)) {
      fixVariable(fixing, other, policy, { site, fixed });
    }
  }
  // It reads what is fixed so far, as settling them all reads what it settled before, and one
  // another system settles as standing for itself, as solving reads what it holds open.
  const known = new Map(fixedSubstitution(reading, reading.variables()));
  for (const other of before) {
    if (policy(other) === undefined && !known.has(other)) {
      known.set(other, openKeyType(other));
    }
  }
  const settled = settleOne(variable, known, view, settling)?.type;
  if (settled !== undefined) {
    fixAs(variable, settled, site);
  }
}

/**
 * The variables `type`, open, mentions, those `among` says if given, and what each waits on before
 * it settles (`settledBefore`), none fixed yet: what settling `type` now settles.
 */
function settledWith(
  type: Type,
  reading: SystemReading,
  among: (variable: OpenKey) => boolean = () => true,
): ReadonlySet<OpenKey> {
  const settled = new Set<OpenKey>();
  const add = (variable: OpenKey) => {
    if (!settled.has(variable)) {
      settled.add(variable);
      settledBefore(variable, reading).forEach(add);
    }
  };
  openIn(type, reading).filter(among).forEach(add);
  return settled;
}

/**
 * Fixes each variable `type`, open, mentions, those `among` says if given, and what it waits on
 * (`settledWith`), to what solving
 * every variable together gives it (`solving`), at `site` if given: as settling would, so a default
 * is never committed before what a later relation brings (a lambda's open agreement) reaches the
 * variable. `solving` is given what `type` settles with, to solve holding open what else another
 * system settles; one whose solution mentions a variable or that none was found for stays open.
 */
export function fixJointlyIn(
  { reading, fixAs }: Fixing,
  type: Type,
  solving: (settled: ReadonlySet<OpenKey>) => (type: Type) => Type,
  { site, among }: FixingAt = {},
): void {
  const settled = settledWith(type, reading, among);
  const solved = solving(settled);
  for (const variable of settled) {
    const found = solved(openKeyType(variable));
    if (!(mentionsError(found) || openKeysIn(found).some(reading.isVariable))) {
      fixAs(variable, found, site);
    }
  }
}

/**
 * Fixes what only a default decides of `types` to it (`defaultsIn`): what settling would make of it,
 * nothing else bounding it, each variable `policy` has a settling for; whether it fixed any.
 */
export function fixDefaultsIn(
  { reading, fixAs }: Fixing,
  types: readonly Type[],
  policy: Policy,
): boolean {
  const fixing = types
    .flatMap((type) => [...defaultsIn(type, reading, totalOf(policy))])
    .filter(([variable]) => policy(variable) !== undefined);
  for (const [variable, type] of fixing) {
    fixAs(variable, type);
  }
  return fixing.length > 0;
}

/**
 * Fixes what the placeholders `waiting`, open, wait on, by what bounds it that mentions no variable
 * (system/fixing.ts `fixingToward`), each variable `policy` has a settling for; whether anything
 * was.
 */
export function fixTowardIn(
  { reading, fixAs }: Fixing,
  waiting: readonly Type[],
  policy: Policy,
): boolean {
  const variables = waiting.flatMap((type) => (type.kind === 'variable' ? [type.variable] : []));
  const view = settlingViewOf(reading, new Set());
  const fixing = [...fixingToward(variables, reading, view, totalOf(policy))].filter(
    ([variable]) => policy(variable) !== undefined,
  );
  for (const [variable, type] of fixing) {
    fixAs(variable, type);
  }
  return fixing.length > 0;
}

/** `policy`, each variable it has no settling for settling freely, as settling reads it. */
function totalOf(policy: Policy): SettlingOf {
  return (variable) => policy(variable) ?? settlesFreely;
}

/**
 * `type`, open, with what is fixed in place, and for the rest the expected type's choice where
 * settling's rule 2 would take it (settle.ts), else the variable itself.
 */
export function guidedThrough(fixing: Fixing, type: Type, settlingOf: SettlingOf): Type {
  const { reading } = fixing;
  const fixed = fixedIn(type, reading);
  const guide = new Map<OpenKey, Type>();
  for (const variable of openIn(fixed, reading)) {
    const choice = expectedChoiceIn(fixing, variable, settlingOf(variable));
    if (choice !== undefined) {
      guide.set(variable, choice);
    }
  }
  return guide.size === 0 ? fixed : substitute(fixed, guide, reading.fitting);
}

/**
 * What to fix the variables placeholders `waiting` wait on to, when none of them knows yet what is
 * expected of it (i2-scope.md §3), as Kotlin's inference fixes a variable a postponed argument is
 * stuck on: each one not fixed yet whose bounds mention a variable a placeholder is related to,
 * or that such a variable's bounds mention, settled by its other bounds, what the variables they
 * mention tell so far in their place, so a sibling of a type of its own tells the placeholders
 * theirs: `[Ok(1)]` beside an `Array<Result<Int, String>>` for one `T`, and `[]` beside `[1]` and
 * `[2, 3]` their `Array<Int>`.
 */
function fixingToward(
  waiting: readonly OpenKey[],
  reading: SystemReading,
  view: SettlingView,
  settlingOf: (variable: OpenKey) => Settling,
): ReadonlyMap<OpenKey, Type> {
  const near = new Set(waiting);
  for (const placeholder of waiting) {
    for (const related of relativesOf(reading.relatedOf(placeholder))) {
      near.add(related);
    }
  }
  const mentionedNear = new Set([...near].flatMap((each) => mentionedBy(reading.boundsOf(each))));
  // What every variable tells so far is read only once one turns out stuck, as few do.
  let told: Substitution | undefined;
  const toldSoFar = (): Substitution => {
    told ??= tentativeSubstitution(reading, reading.variables());
    return told;
  };
  const isStuck = (variable: OpenKey) =>
    !near.has(variable) &&
    (mentionedNear.has(variable) ||
      mentionedBy(reading.boundsOf(variable)).some((key) => near.has(key))) &&
    reading.fixedOf(variable) === undefined;
  const fixing = new Map<OpenKey, Type>();
  for (const variable of reading.variables()) {
    const type = isStuck(variable)
      ? settledByFree(variable, settlingOf(variable), { near, view, told: toldSoFar })
      : undefined;
    if (type !== undefined && !openKeysIn(type).some(reading.isVariable)) {
      fixing.set(variable, type);
    }
  }
  return fixing;
}

/**
 * What `variable` settles to by its bounds that mention nothing `near`, what the variables they
 * mention tell so far in their place; undefined where none is free.
 */
function settledByFree(
  variable: OpenKey,
  settling: Settling,
  { near, view, told }: StuckFixing,
): Type | undefined {
  const isFree = ({ type }: Bound) => !mentionsAnyOf(type, near);
  const { equal, lower, upper } = view.boundsOf(variable);
  const free = {
    equal: equal !== undefined && isFree(equal) ? equal : undefined,
    lower: lower.filter(isFree),
    upper: upper.filter(isFree),
  };
  if (!hasBounds(free)) {
    return undefined;
  }
  const freeView = {
    ...view,
    boundsOf: (each: OpenKey) => (each === variable ? free : view.boundsOf(each)),
  };
  return settleOne(variable, told(), freeView, settling)?.type;
}

/** What fixing a stuck variable reads (`fixingToward`). */
interface StuckFixing {
  /** The placeholders waiting, and the variables they are related to. */
  readonly near: ReadonlySet<OpenKey>;
  readonly view: SettlingView;
  /** What every variable tells so far. */
  readonly told: () => Substitution;
}
