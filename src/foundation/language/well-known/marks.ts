/**
 * The marks a function or a value carries, spelled once: a function's persistence mark and a
 * value's sendability.
 */

/**
 * The two kinds of code (proposal 8, Rules 1–2), the members of the prelude's `Persistence`: `live`
 * code waits in memory and never commits, `ista` code commits at every wait.
 */
export const persistences = ['live', 'ista'] as const;

export type Persistence = (typeof persistences)[number];

/**
 * What data is and what code may handle (proposal 8, Rule 2), the members of the prelude's
 * `Mark`: `simple`, below both kinds, and the two kinds, `Persistence`'s members.
 */
export const marks = ['simple', ...persistences] as const;

export type Mark = (typeof marks)[number];

/**
 * What a function's values may capture (§6.4), the members of the prelude's `Sendability`: only
 * sendable values, only inert ones (reaching no disposable), or any (`plain`).
 */
export const sendabilities = ['sendable', 'inert', 'plain'] as const;

export type Sendability = (typeof sendabilities)[number];
