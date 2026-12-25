/** The `migrate` command: `generate`, which asks no database, and the rest on a SQLite file. */

import { describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { commanded, testCommand } from './command.test-kit.ts';

testCommand({
  name: 'SQLite',
  made: () => sqliteDriver(databasePath()),
  byHand: [
    'create table people (id integer primary key autoincrement, name text not null, mail text not null, age integer, team_id integer references teams (id)) strict',
    'create table teams (id integer primary key autoincrement, motto text) strict',
    'create unique index people_name_key on people (name)',
  ],
  weaker: {
    change: ['motto text) strict', 'motto text)'],
    warning: "teams isn't `strict`, so a value of any type can be stored in any of its columns",
  },
});

/** A database `generate` never asks. */
const none: Driver = {
  dialect: 'SQLite',
  connect: () => {
    throw new Error('generate asked the database.');
  },
  close: () => Promise.resolve(),
};

const generated = (args: readonly string[], run: Omit<Parameters<typeof commanded>[1], 'driver'>) =>
  commanded(['generate', ...args], { driver: none, ...run });

describe('generate', () => {
  it('writes the first migration from an empty list, and lists it', async () => {
    const { printed, files } = await generated([], { migrations: 'none', names: ['all'] });
    expect(printed).toEqual(['Wrote migrations/m0001_initial.ista: create teams, create people.']);
    expect(files.get('migrations/m0001_initial.ista')).toContain('name: "0001_initial"');
    expect(files.get('migrations/all.ista')).toContain(
      "from './m0001_initial' import migration as m0001_initial",
    );
  });

  it.each([
    [[], 'm0002_add_people_nick'],
    [['--name', 'nick'], 'm0002_nick'],
  ])('writes what the schema has more, after the last: %j', async (args, name) => {
    const { files } = await generated(args, { schema: 'more' });
    const text = files.get(`migrations/${name}.ista`) ?? '';
    expect(text).toContain('after: ["0001_first"]');
    expect(text).toContain('"people"');
    expect(files.get('migrations/all.ista')).toContain(
      `const migrations: Array<Migration> = [m0001_first, ${name}]`,
    );
  });

  it.each([[[]], [['--check']]])('writes nothing where nothing is lacking: %j', async (args) => {
    const { printed, files } = await generated(args, {});
    expect(printed).toEqual([
      "The migrations give the schema's tables: there is nothing to write.",
    ]);
    expect([...files.values()]).toEqual(['', '']);
  });

  it('writes one migration after two branches', async () => {
    const names = ['all', 'm0001_first', 'm0002_a', 'm0002_b'];
    const { files } = await generated(['--merge'], { migrations: 'branches', names });
    expect(
      files.get('migrations/m0003_merge.ista'),
    ).toBe(`from '/lib/orm/migrations/operations' import Migration

const migration = Migration:
  name: "0003_merge"
  after: ["0002_a", "0002_b"]
  ops: []
`);
  });

  it.each([
    [['--check'], { schema: 'more' }, 'would write migrations/m0002_add_people_nick.ista'],
    [[], { schema: 'less' }, 'say --drop people.name'],
    [[], { migrations: 'branches' }, 'generate --merge'],
    [['--merge'], {}, 'There is nothing to merge'],
    [['--merge', '--drop', 'people'], {}, 'takes nothing but `--name`'],
    [['--name', 'No Name'], {}, 'named by small letters'],
    [['--rename', 'people'], {}, '`generate` takes'],
    [['--drop'], {}, '`generate` takes'],
    [[], { names: ['all', 'm0001_first', 'm0002_own'] }, 'm0002_own.ista holds a migration that'],
    [[], { schema: 'more', names: ['all'] }, 'is not in a file migrations/m0001_first.ista'],
  ])('refuses %j of %j', async (args, run, why) => {
    await expect(generated(args, run)).rejects.toThrow(why);
  });
});
