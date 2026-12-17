/**
 * A choice made now (proposal 21, Rule 2; §7.1, §8.1): a type read to choose by it before its
 * expression settles (a member of a value of it, the overload an argument of it chooses, a decided
 * comparison) has what it holds settled first, in the system owning it, by each variable's own
 * policy: a local's by its uses so far, a scope's as its call settles it.
 *
 * - It settles as settling the whole system would, restricted to what the type needs: what the
 *   type's variables wait on is settled with them (`settledWith`), and all are fixed to what
 *   solving every variable together gives (`Inference.fixJointly`), so a default is never
 *   committed before a relation settling reads (a lambda's open agreement) reaches the variable.
 *   One variable at a time did that: `try { Ok(parsed("")? + 1) }` fixed `Ok`'s error to `Error`.
 * - What the system owning it doesn't settle, a local's or another scope's held open, stays open,
 *   unless the type needs it.
 * - A member looked up on a receiver reads only its head (§6.2, `headsOnly`): the receiver's own
 *   variables settle with what they wait on held open, so `id(Bag{label: "x"}).put([1])` finds
 *   `put` on a `Bag<T>` whose `T` the call still infers, as `put(id(Bag{label: "x"}), [1])` does.
 * - What is fixed stays fixed, at the choice's node, so a later use disagreeing is reported naming
 *   the choice; one nothing decides yet is reported as undecided (undecided.ts), or for a local as
 *   its uses disagree (open-locals.ts), and read as the error type from then on: only what settling
 *   gives no type at all, one solved to the error type or to a type holding another left unreported.
 */

import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import type { Settling, SettlingOf } from '../../../types/inference/settling/settle.ts';
import { fixedIn } from '../../../types/inference/system-reading.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { type OpenKey, openKeyType, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { reportUndecided, type VariableReporting } from './undecided.ts';

/** What settling now needs of a body's open locals, whose variables it settles by their policy. */
interface LocalsSettledNow {
  /** How a variable a local's uses decide settles; undefined for any other. */
  readonly settlingOf: (variable: OpenKey) => Settling | undefined;
  /** Bounds what a choice reads a variable as before its uses decide it, where told, in `system`. */
  readonly readByChoices: (type: Type, system: Inference, site: NodeOf<string>) => void;
  /** Reports why a local's `variable` couldn't be settled, by its uses in `system`. */
  readonly reportUnsettled: (variable: OpenKey, system: Inference) => void;
}

/** Where a choice made now settles: the system owning what it reads, and how its variables settle. */
/**
 * What a scope borrows from (the banner): the system owning the body's open variables when it
 * opens, the innermost open scope's or the open locals', and how each variable it holds settles.
 */
export interface Lender {
  readonly system: Inference;
  /** How each variable the system holds settles, by its own policy. */
  readonly policy: SettlingOf;
}

/** A choice made now settling in the system that owns the type's variables (`settledNow`). */
export interface SettlingNow extends Lender {
  /**
   * The body's open locals' variables, which stay open unless the type needs them, decided by their
   * uses; any other the system holds, a lender scope's included, is solved with the type.
   */
  readonly standing: ReadonlySet<OpenKey>;
  /** Runs the trial solve settling it, a probe, so a choice its checks ask for commits nothing. */
  readonly probing: (solve: () => void) => void;
  readonly locals: LocalsSettledNow | undefined;
  readonly reporting: VariableReporting;
  /** Of the type's variables, those the choice settles, the rest left open; every one if not given. */
  readonly among?: ((variable: OpenKey) => boolean) | undefined;
  /** Whether the choice reads only the type's head, what its variables wait on left open. */
  readonly headsOnly?: boolean | undefined;
}

/** `type`, read by a choice made now at `site`, with what it holds settled and fixed (the banner). */
export function settledNow(type: Type, site: NodeOf<string>, now: SettlingNow): Type {
  const { system, locals } = now;
  locals?.readByChoices(type, system, site);
  const { among = () => true, headsOnly } = now;
  const { left, undecided, fixed } = system.fixJointly(
    type,
    now.policy,
    { site, among, headsOnly },
    now,
  );
  // Only what solving couldn't settle is reported, as settling the system would: one solved to the
  // error type met a mistake reported where it arose (`id(id(missingFn()))[0]`), and one solved to
  // a type holding another waits on that one (`id(empty())[0]` asks for `empty`'s type alone).
  for (const variable of undecided) {
    if (locals !== undefined && locals.settlingOf(variable) !== undefined) {
      locals.reportUnsettled(variable, system);
    } else {
      reportUndecided(now.reporting, variable);
    }
  }
  for (const variable of left) {
    system.settleAs(openKeyType(variable), system.reading.fallbackOf(variable) ?? errorType);
  }
  // What was fixed is read as fixed even where it holds a variable left open (`headsOnly`), which
  // the system's own reading of what is fixed waits on.
  return fixedIn(substitute(type, fixed, system.reading.fitting), system.reading);
}
