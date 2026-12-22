/**
 * The side programs' runner tests compile and run programs with (side-program.ts): the std's
 * natives, a million fuel units, so a call that never ends fails at once; one for every test, so every program it runs is checked by one
 * evaluator (compiler/compile.ts `checkerOf`).
 */

import { stdNatives } from '../../stdlib/natives.ts';
import { sideProgramRunner } from './side-program.ts';

export const testSideRunner = sideProgramRunner(stdNatives, { fuel: 1_000_000 });
