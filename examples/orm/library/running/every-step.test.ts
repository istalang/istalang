/** Writes from ista code interrupted at every step, on a SQLite file. */

import { newDrivers } from '../host/sqlite/files.test-kit.ts';
import { testEveryStep } from './every-step.test-kit.ts';

testEveryStep({
  name: 'SQLite',
  // A process gives up soon, or it would wait out the first one's step each time.
  drivers: () => Promise.resolve(newDrivers({ timeout: 20 })),
});
