/** A register as compiled code names it: a local, `r<n>`, of the entry's function (entry.ts). */

import type { Register } from '../definition/operands.ts';

export const register = (index: Register): string => `r${index}`;
