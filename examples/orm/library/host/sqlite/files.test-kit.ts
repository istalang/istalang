/** Drivers of one new SQLite file for a test, each as another process has its own, closed with the test. */

import { whenTestDone } from '../../../../../test/teardowns.ts';
import { databasePath } from '../../library.test-kit.ts';
import type { Driver } from '../driver.ts';
import { type SqliteOptions, sqliteDriver } from './driver.ts';

export function newDrivers(options?: SqliteOptions): () => Driver {
  const path = databasePath();
  return () => {
    const driver = sqliteDriver(path, options);
    whenTestDone(() => driver.close());
    return driver;
  };
}
