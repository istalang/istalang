/**
 * The `math` module's natives (math.ista): rounding down and up to a whole float, and the square
 * root, JavaScript's `Math` on IEEE 754 doubles, so a zero keeps its sign and the square root of a
 * negative number is NaN. Every other rounding is the module's code over the two.
 */

import type { NativeKeys } from '../../definition/keys/native-keys.ts';
import { fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { float } from '../values/arguments.ts';

import { textFormNatives } from './text-forms.ts';

export const mathNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  ...textFormNatives(keys),
  [keys.of('floor', 'Float')]: fixed(([x]) => Math.floor(float(x))),
  [keys.of('ceil', 'Float')]: fixed(([x]) => Math.ceil(float(x))),
  [keys.of('sqrt', 'Float')]: fixed(([x]) => Math.sqrt(float(x))),
});
