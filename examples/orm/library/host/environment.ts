/**
 * The library's externs for a program `ista run` starts: its manifest lists this file, and the variable `DATABASE_URL`
 * says where its database is, `sqlite:shop.db` or `postgres://…`. It is read when the program first asks for the database,
 * so one that never does (`migrate -- sql`) runs without it. A real app's host gives its own drivers.
 */

import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { type Databases, databaseExterns } from './database.ts';
import type { Driver } from './driver.ts';
import { postgresDriver } from './postgres/driver.ts';
import { sqliteDriver } from './sqlite/driver.ts';

const sqliteScheme = 'sqlite:';
const postgresScheme = /^postgres(?:ql)?:/u;

/** The driver of the database at `address`. */
export function driverAt(address: string | undefined): Driver {
  if (address === undefined || address === '') {
    throw new Error(
      'DATABASE_URL says where the database is, and is not set: sqlite:shop.db, or postgres://user@host/name.',
    );
  }
  if (postgresScheme.test(address)) {
    return postgresDriver(address);
  }
  if (address.startsWith(sqliteScheme)) {
    const path = address.slice(sqliteScheme.length);
    // `sqlite:///data/shop.db` is a URL; `sqlite:shop.db` a path from where the program runs.
    return sqliteDriver(path.startsWith('//') ? fileURLToPath(`file:${path}`) : path);
  }
  throw new Error(
    `DATABASE_URL begins with sqlite: or postgres:, and is ${address.split(':')[0]}:…`,
  );
}

let driver: Driver | undefined;

const databases: Databases = {
  get main() {
    driver ??= driverAt(process.env.DATABASE_URL);
    return driver;
  },
};

export default databaseExterns(databases);
