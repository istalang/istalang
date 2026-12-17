/**
 * What the toolchain knows by name of jobs (§14), beside the runtime functions lowering knows
 * (`runtimeFunctions`): where code waits on a delegated job's result, which a test's waypoints name.
 */

/** The waypoint where code waits on a job's result (`/std/runtime._decoded`, §18). */
export const jobWaypoint = 'job';

/**
 * The std module of runtimes, contexts and jobs (§14, §17.1), which the toolchain knows by name but
 * a program has only where it imports it, so it plays no role.
 */
export const runtimeModule = 'runtime';

/**
 * The runtime module's functions lowering treats specially, by name: `delegate` (§14), whose use
 * has lowering add the loop serving jobs, `_serve`, which the Definition names as its job server
 * for `Runtime.open` to start, so a program that never delegates lowers no loop; and `keyOf`
 * (§19.2), whose argument, where lowering knows the function, is a start of the build (§17.3).
 */
export const runtimeFunctions = {
  delegate: 'delegate',
  jobServer: '_serve',
  keyOf: 'keyOf',
} as const;
