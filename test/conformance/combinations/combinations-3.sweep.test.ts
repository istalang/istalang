/** The combination engine at slow's share (runner.ts), a third slice of its generations. */

import { sliceOf } from '../../slices.ts';
import { registerCombinations } from './runner.ts';

await registerCombinations('slow', sliceOf(import.meta.url));
