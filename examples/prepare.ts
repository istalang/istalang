/**
 * Builds what each example's page imports, before `npm run dev` and `npm run build`: every
 * `<folder>:prepare` script of the package's manifest (examples.ts).
 */

import { runPreparations } from './examples.ts';

runPreparations(import.meta.dirname);
