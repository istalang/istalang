/**
 * The run's vocabulary of code, spelled once: the modes code runs in, its persistence among them,
 * and a value's sendability.
 */

/**
 * The two kinds of code (proposal 8, Rules 1–2), the members of the prelude's `Persistence`: `live`
 * code waits in memory and never commits, `ista` code commits at every wait.
 */
export const persistences = ['live', 'ista'] as const;

export type Persistence = (typeof persistences)[number];

/**
 * The modes code runs in (docs/arch/definition.md, "Frames"): `simple`, which never waits and code
 * of either kind may call, and the two kinds, `Persistence`'s members.
 */
export const codeModes = ['simple', ...persistences] as const;

export type CodeMode = (typeof codeModes)[number];

/**
 * What a function's values may capture (§6.4), as a head's word names it: only sendable values,
 * only inert ones (reaching no disposable), or any (`plain`, what no word names).
 */
export const sendabilities = ['sendable', 'inert', 'plain'] as const;

export type Sendability = (typeof sendabilities)[number];

/**
 * What confines a function's values (proposal 23, Rule 5), the members of the prelude's `Captures`,
 * as `persistences` are `Persistence`'s: `tethered` never leaves its instance, `disposing` may reach
 * a disposable.
 */
export const captureClasses = ['tethered', 'disposing'] as const;
