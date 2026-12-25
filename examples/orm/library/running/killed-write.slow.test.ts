/** Writes whose process is killed, on a SQLite file. */

import { databasePath } from '../library.test-kit.ts';
import { testKilledWrites } from './killed-write.test-kit.ts';

testKilledWrites('SQLite', () => `sqlite:${databasePath()}`);
