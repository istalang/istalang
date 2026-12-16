/**
 * A Definition never shows the numbers types are keyed by, which depend on what was numbered first
 * in the process: a program compiles alike however its identities were numbered before it
 * compiled, here its twin with them numbered last first (`numberBackwards`), the one compile of a
 * program the sweep makes twice, on purpose.
 */

import { numberBackwards } from '../../../src/compiler/compile.test-kit.ts';
import { type Check, compiledOf } from '../swept.ts';
import { writtenAlikeCheck } from './written-alike.ts';

export const numbering: Check = writtenAlikeCheck(
  (subject) => compiledOf(subject, numberBackwards).definition,
);
