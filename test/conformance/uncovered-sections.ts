/**
 * The spec's sections no conformance test covers yet (docs/work/language-coverage/design.md §2),
 * each as `<chapter>/<section>` with why; harness/coverage.test.ts fails on a section neither
 * covered nor listed here, and on a listed one a test now covers. One entry per line, grouped under
 * its chapter, so partitions editing their own chapters merge alike
 * (docs/work/language-coverage/contracts.md).
 */

export const uncoveredSections: readonly (readonly [section: string, reason: string])[] = [
  // 01-overview
  ['01-overview/00-overview', 'an overview, stating no rule of its own'],
  // 02-lexical-structure
  // 03-literals-and-values
  // 04-types
  // 07-variables-and-references
  // 08-generics-and-traits
  // 10-expressions-and-operators
  // 13-modules-and-packages
  // 17-programs-and-the-host
];
