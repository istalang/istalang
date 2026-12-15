/** The combination engine at slow's share (runner.ts), another slice of its generations. */

import { sliceOf } from '../../slices.ts';
import { registerCombinations } from './runner.ts';

await registerCombinations('slow', sliceOf(import.meta.url));
