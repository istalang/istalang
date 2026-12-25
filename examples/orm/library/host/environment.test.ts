/** Which driver `DATABASE_URL` names, and what one that names none says. */

import { expect, it } from 'vitest';
import { databasePath } from '../library.test-kit.ts';
import { driverAt } from './environment.ts';

it.each([
  { scheme: 'sqlite:', address: () => `sqlite:${databasePath()}` },
  { scheme: 'sqlite://', address: () => `sqlite://${databasePath()}` },
])('$scheme is the file of a SQLite database', async ({ address }) => {
  const driver = driverAt(address());
  expect(driver.dialect).toBe('SQLite');
  const connection = await driver.connect();
  expect((await connection.execute('select 1', [])).rows).toEqual([[1n]]);
  await connection.release();
});

it.each(['postgres://ada@localhost/shop', 'postgresql://ada@localhost/shop'])(
  '%s is a Postgres database',
  async (address) => {
    const driver = driverAt(address);
    expect(driver.dialect).toBe('Postgres');
    await driver.close();
  },
);

it.each([undefined, ''])('%o says that it is not set', (address) => {
  expect(() => driverAt(address)).toThrow('is not set');
});

it('of another scheme names it, and no more of an address that may hold a password', () => {
  expect(() => driverAt('mysql://ada:secret@localhost/shop')).toThrow('and is mysql:…');
});
