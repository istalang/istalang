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
  ['02-lexical-structure/01-source-text', 'not covered yet (p3a)'],
  ['02-lexical-structure/02-reserved-words-and-modifiers', 'not covered yet (p3a)'],
  // 03-literals-and-values
  ['03-literals-and-values/02-indented-values', 'not covered yet (p3a)'],
  // 04-types
  ['04-types/01-built-in-types-and-conversions', 'not covered yet (p3a)'],
  ['04-types/04-type-annotations', 'not covered yet (p3a)'],
  // 07-variables-and-references
  ['07-variables-and-references/04-sendable-and-inert-types', 'not covered yet (p3c)'],
  // 08-generics-and-traits
  ['08-generics-and-traits/05-type-conditions', 'not covered yet (p3d)'],
  // 09-marks
  ['09-marks/01-marks-and-the-data-rule', 'not covered yet (p3e)'],
  ['09-marks/02-mark-parameters', 'not covered yet (p3e)'],
  ['09-marks/03-requirement-marks', 'not covered yet (p3e)'],
  // 10-expressions-and-operators
  ['10-expressions-and-operators/01-blocks', 'not covered yet (p3f)'],
  ['10-expressions-and-operators/03-precedence', 'not covered yet (p3f)'],
  // 13-modules-and-packages
  ['13-modules-and-packages/02-packages', 'not covered yet (p3g)'],
  // 17-programs-and-the-host
  ['17-programs-and-the-host/03-host-interface', 'not covered yet (p3h)'],
  // 19-standard-library
  ['19-standard-library/02-standard-modules', 'not covered yet (p3i)'],
];
