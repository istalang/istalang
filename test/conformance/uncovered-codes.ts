/**
 * The diagnostic codes no conformance marker names yet (docs/work/language-coverage/design.md §2),
 * each with why; harness/coverage.test.ts fails on a code neither marked nor listed here, and on a
 * listed code a marker now names. One entry per line, grouped under its chapter, the one whose
 * section states its rule, sorted by code, so partitions editing their own chapters merge alike
 * (docs/work/language-coverage/contracts.md).
 */

/** A check of the root manifest, `/pkg/package`, a module no batch can name (manifest-check.test.ts). */
const rootManifest =
  'checks the root manifest, /pkg/package, which a batch cannot name (manifest-check.test.ts)';

/** A check of the lockfile or `vendor/` against the manifests, on disk. */
const lockState =
  'checks the lockfile or vendor/ on disk (schema/codec/lock.test.ts, graph/lock-state.test.ts)';

/** A check of the resolved link graph, over packages on disk. */
const linkGraph =
  'checks the link graph of packages on disk (src/packages/graph/, cli/commands/packages/)';

/** A check of the host modules a program's manifest lists, files on disk. */
const hostModules =
  "checks a program's host modules on disk (cli/commands/run-program-hosts.test.ts)";

export const uncoveredCodes: readonly (readonly [code: number, reason: string])[] = [
  // 02-lexical-structure
  // 03-literals-and-values
  [5024, 'not covered yet (p3a)'],
  // 04-types
  // 05-declarations
  [5752, 'not covered yet (p3b)'],
  [
    5974,
    "a program with no side runner, which no batch is: each runs its constants' calls (constant-calls.test.ts)",
  ],
  [5975, 'a module an app reads as data, which no batch can make (constant-calls.test.ts)'],
  [
    5977,
    "a constant's call left open by its instantiation, which no written constant was found to make",
  ],
  // 06-functions
  // 07-variables-and-references
  // 08-generics-and-traits
  // 09-marks
  // 11-control-flow-and-patterns
  // 13-modules-and-packages
  [3001, 'needs two loaders answering one path with different modules (program.test.ts)'],
  [6000, rootManifest],
  [6001, rootManifest],
  [6002, rootManifest],
  [6003, rootManifest],
  [6004, rootManifest],
  [6005, rootManifest],
  [6006, rootManifest],
  [6007, rootManifest],
  [6008, rootManifest],
  [6009, rootManifest],
  [6010, rootManifest],
  [6011, lockState],
  [6012, lockState],
  [6013, linkGraph],
  [6014, linkGraph],
  [6015, linkGraph],
  [6016, linkGraph],
  [6017, linkGraph],
  [6018, linkGraph],
  [6019, rootManifest],
  [6020, rootManifest],
  [6021, lockState],
  [6022, lockState],
  [6023, lockState],
  [6024, linkGraph],
  [6025, lockState],
  [6026, linkGraph],
  [6027, hostModules],
  [6028, hostModules],
  [6029, hostModules],
  [6030, hostModules],
  [6031, hostModules],
  // 15-concurrency
  // 16-lifetimes-and-disposal
  // 17-programs-and-the-host
];
