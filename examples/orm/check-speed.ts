/**
 * How long a program of many tables takes to check: 60 of 15 columns, each with a query, beside a module of
 * one line, each by an `ista check` of its own. In functions the tables are checked alone, which is to take
 * less than five times the one line; in constants, as a program keeps them, each table and query is computed
 * too, by code compiled for it alone (docs/spec §5.1).
 *
 * Run by `npm run orm:check-speed` in examples/, on the toolchain's last build.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import process from 'node:process';

const tables = 60;
/** The types of the fourteen columns beside a key. */
const types = 'Int String Int? Float Time Int String Int? Float Time Int String Int? Float'.split(
  ' ',
);
const columns = types.map((type, at) => `  c${at}: ${type}\n`).join('');

const header = `
from '/std/time' import Time
from '/lib/orm/expressions/expr' import expr
from '/lib/orm/schema/annotations' import PrimaryKey
from '/lib/orm/schema/table' import tableOf, TableOf
from '/lib/orm/statements/query' import Query, query
`;

/** The module whose struct of each name is a table, made and queried as `declared` says. */
const moduleOf = (declared: (name: string) => string): string =>
  header +
  Array.from(
    { length: tables },
    (_, at) => `struct T${at}:\n  @PrimaryKey\n  id: Int\n${columns}${declared(`T${at}`)}`,
  ).join('');

const asked = (table: string) =>
  `query(pick: ["id", "c1"], from: ${table}, where: expr { it.c0 == 3 and it.c2 > 4 })`;

const modules = {
  'one line': 'const one = 1\n',
  'tables and queries in functions': moduleOf(
    (name) => `fn all${name}() -> TableOf<${name}>: tableOf<${name}>()
fn some${name}() -> Query<{ id: Int, c1: String }>: ${asked(`all${name}()`)}
`,
  ),
  'tables and queries in constants': moduleOf(
    (name) => `const all${name} = tableOf<${name}>()
const some${name} = ${asked(`all${name}`)}
`,
  ),
};

const project = realpathSync(mkdtempSync(join(tmpdir(), 'orm-speed-')));
const cli = join(import.meta.dirname, '../../dist/cli/main.js');
const ista = (...given: readonly string[]) =>
  execFileSync(process.execPath, [cli, ...given], {
    cwd: project,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
try {
  writeFileSync(
    join(project, 'package.ista'),
    `from '/std/package' import Package, Source
const package = Package:
  name: "example.com/orm/speed"
  version: "0.1.0"
  ista: "^0.1"
  license: "UNLICENSED"
  links:
    "/lib/orm": Source.Path(dir: "${relative(project, join(import.meta.dirname, 'library'))}")
`,
  );
  ista('vendor');
  for (const [name, text] of Object.entries(modules)) {
    writeFileSync(join(project, 'module.ista'), text);
    ista('check', 'module.ista');
    const started = performance.now();
    ista('check', 'module.ista');
    process.stdout.write(`${name}: ${Math.round(performance.now() - started)} ms\n`);
  }
} finally {
  rmSync(project, { recursive: true });
}
