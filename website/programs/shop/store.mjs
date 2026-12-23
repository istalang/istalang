/** A store of instances in SQLite: each a row, and what one activation changed written together. */

import { DatabaseSync } from 'node:sqlite';

// part: store
export function sqliteStore(database) {
  database.exec(`
    create table if not exists instances (name text primary key, saved text not null);
    create table if not exists programs (hash text primary key, bytes blob not null);
    create table if not exists legends (hash text primary key, legend text not null);
  `);
  const one = database.prepare('select saved from instances where name = ?');
  const all = database.prepare('select name from instances');
  const save = database.prepare('insert or replace into instances values (?, ?)');
  const program = database.prepare('select bytes from programs where hash = ?');
  const keep = database.prepare('insert or replace into programs values (?, ?)');
  const legend = database.prepare('select legend from legends where hash = ?');
  const keepLegend = database.prepare('insert or replace into legends values (?, ?)');
  return {
    readSnapshot: (name) => one.get(name)?.saved,
    instances: () => all.all().map(({ name }) => name),
    writeSnapshots: (changed) => {
      database.exec('begin immediate');
      try {
        for (const [name, saved] of changed) {
          save.run(name, saved);
        }
        database.exec('commit');
      } catch (error) {
        database.exec('rollback');
        throw error;
      }
    },
    readDefinition: (hash) => program.get(hash)?.bytes,
    writeDefinition: (hash, bytes) => {
      keep.run(hash, bytes);
    },
    readLegend: (hash) => legend.get(hash)?.legend,
    writeLegend: (hash, text) => {
      keepLegend.run(hash, text);
    },
  };
}
// end

export const openDatabase = (file) => new DatabaseSync(file);
