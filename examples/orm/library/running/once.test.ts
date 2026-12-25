/** Writes from ista code on a SQLite file. */

import { chmodSync, existsSync } from 'node:fs';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testWrites } from './once.test-kit.ts';

const readOnly = 0o444;
const writable = 0o644;

testWrites({
  name: 'SQLite',
  uniqueEmail: 'user.email',
  outage: 'a file gone read-only',
  made: () => {
    const path = databasePath();
    const allow = (mode: number) => {
      for (const file of [path, `${path}-wal`, `${path}-shm`].filter((each) => existsSync(each))) {
        chmodSync(file, mode);
      }
    };
    return {
      driver: sqliteDriver(path),
      breakDown: () => {
        allow(readOnly);
        return () => allow(writable);
      },
    };
  },
});
