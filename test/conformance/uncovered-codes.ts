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

export const uncoveredCodes: readonly (readonly [code: number, reason: string])[] = [
  // 02-lexical-structure
  // 03-literals-and-values
  [5311, 'not covered yet (p3a)'],
  [5312, 'not covered yet (p3a)'],
  [5313, 'not covered yet (p3a)'],
  [5315, 'not covered yet (p3a)'],
  [5316, 'not covered yet (p3a)'],
  // 04-types
  [5024, 'not covered yet (p3a)'],
  // 05-declarations
  // 06-functions
  [5126, 'not covered yet (p3b)'],
  [5136, 'not covered yet (p3b)'],
  [5137, 'not covered yet (p3b)'],
  [5141, 'not covered yet (p3b)'],
  [5142, 'not covered yet (p3b)'],
  [5381, 'not covered yet (p3b)'],
  // 07-variables-and-references
  [5226, 'not covered yet (p3c)'],
  [5231, 'not covered yet (p3c)'],
  [5232, 'not covered yet (p3c)'],
  [5233, 'not covered yet (p3c)'],
  // 08-generics-and-traits
  [5145, 'not covered yet (p3d)'],
  [5148, 'added on main during P1, not covered yet (p3d)'],
  [5156, 'added on main during P1, not covered yet (p3d)'],
  [5815, 'not covered yet (p3d)'],
  [5831, 'not covered yet (p3d)'],
  [5832, 'not covered yet (p3d)'],
  [5833, 'not covered yet (p3d)'],
  [5834, 'not covered yet (p3d)'],
  [5835, 'not covered yet (p3d)'],
  [5836, 'not covered yet (p3d)'],
  [5839, 'not covered yet (p3d)'],
  [5840, 'not covered yet (p3d)'],
  [5841, 'not covered yet (p3d)'],
  [5842, 'not covered yet (p3d)'],
  [5870, 'not covered yet (p3d)'],
  [5880, 'not covered yet (p3d)'],
  [5890, 'not covered yet (p3d)'],
  // 09-marks
  [5810, 'a §8.2 rule: covered by p3d moving field-getters.test.ts'],
  // 11-control-flow-and-patterns
  [4026, 'not covered yet (p3f)'],
  [5401, 'not covered yet (p3f)'],
  [5402, 'not covered yet (p3f)'],
  [5435, 'not covered yet (p3f)'],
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
  // 15-concurrency
  // 16-lifetimes-and-disposal
  [5711, 'not covered yet (p3c)'],
  [5722, 'not covered yet (p3c)'],
  [5723, 'not covered yet (p3c)'],
  [5724, 'not covered yet (p3c)'],
  [5725, 'not covered yet (p3c)'],
  [5752, 'not covered yet (p3c)'],
  [5753, 'not covered yet (p3c)'],
  // 17-programs-and-the-host
];
