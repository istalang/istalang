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
 * - What is fixed stays fixed, at the choice's node, so a later use disagreeing is reported naming
 *   the choice; one nothing decides yet is reported as undecided (undecided.ts), or for a local as
 *   its uses disagree (open-locals.ts), and read as the error type from then on; one bounded but
 *   left open by such another is settled with it, unreported, and one that met the error type falls
 *   back to it unreported, the mistake reported where it arose.
 */

import type { NodeOf } from '../../../../syntax/tree/node.ts';
import type { Inference } from '../../../types/inference/infer.ts';
import type { Settling, SettlingOf } from '../../../types/inference/settling/settle.ts';
import { settledWith } from '../../../types/inference/system/fixing.ts';
import { fixedIn, openIn, type SystemReading } from '../../../types/inference/system-reading.ts';
import { hasBounds, relativesOf } from '../../../types/inference/variable-bounds.ts';
import { mentionsError, openKeysIn } from '../../../types/parts/type-parts.ts';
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
export interface SettlingNow {
  readonly system: Inference;
  /** How each variable the system holds settles, by its own policy. */
  readonly settlingOf: SettlingOf;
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
}

/** `type`, read by a choice made now at `site`, with what it holds settled and fixed (the banner). */
export function settledNow(type: Type, site: NodeOf<string>, now: SettlingNow): Type {
  const { system, locals } = now;
  locals?.readByChoices(type, system, site);
  const { among = () => true } = now;
  system.fixJointly(type, now.settlingOf, { site, among }, now);
  const { reading } = system;
  const open = openIn(fixedIn(type, reading), reading).filter(among);
  // One left open only for waiting on another nothing bounds is settled with it, unreported, as
  // settling the system would: `id(empty())[0]` asks for `empty`'s type, never `id`'s as well.
  const unbounded = [...settledWith(type, reading, among)].filter(
    (variable) => !hasBounds(reading.boundsOf(variable)),
  );
  const undecided = new Set([...open, ...unbounded]);
  // One that met the error type, or `Never` alone, falls back to it unreported, as settling's
  // rule 6 does: `id(missingFn())[0]` reports the missing function, never `id`'s type as well.
  const fell = [...undecided].some((variable) => metError(variable, reading));
  const asked = unbounded.filter((variable) => !metError(variable, reading));
  for (const variable of asked.length > 0 || fell ? asked : open) {
    if (locals !== undefined && locals.settlingOf(variable) !== undefined) {
      locals.reportUnsettled(variable, system);
    } else {
      reportUndecided(now.reporting, variable);
    }
  }
  for (const variable of undecided) {
    system.settleAs(openKeyType(variable), reading.fallbackOf(variable) ?? errorType);
  }
  return fixedIn(type, reading);
}

/**
 * Whether `variable` is undecided for a mistake reported already: it met the error type, or
 * `Never` alone (`fallbackOf`), or what bounds it holds the error type or a variable that did, or
 * a variable it is related to did, as `id(id(missingFn()))`'s outer `T`, related only to the inner.
 */
function metError(variable: OpenKey, reading: SystemReading, seen = new Set<OpenKey>()): boolean {
  if (seen.has(variable)) {
    return false;
  }
  seen.add(variable);
  if (reading.fallbackOf(variable) !== undefined) {
    return true;
  }
  const { equal, lower, upper } = reading.boundsOf(variable);
  const bounds = [...(equal === undefined ? [] : [equal]), ...lower, ...upper];
  const reached = (key: OpenKey) => reading.isVariable(key) && metError(key, reading, seen);
  return (
    bounds.some(({ type }) => mentionsError(type) || openKeysIn(type).some(reached)) ||
    relativesOf(reading.relatedOf(variable)).some(reached)
  );
}
