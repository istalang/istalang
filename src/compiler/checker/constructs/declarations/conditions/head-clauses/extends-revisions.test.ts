/**
 * What a trait or a shape extends is read once per declaration and kept across revisions (§8.2,
 * §8.6): after an edit to an extended declaration, to the clause naming it, or to a cycle through
 * both, an editor's incremental check reports what a fresh one does, in every module involved.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../../binder/bind.test-kit.ts';
import { idOf } from '../../../../../program/program.test-kit.ts';
import type { Program } from '../../../../../program/program.ts';
import { checkProgram } from '../../../../wiring/program/program-checking.ts';

const base = [
  'trait Shown { fn shown(self: Self) -> String }',
  'trait Hidden { fn hidden(self: Self) -> String }',
  'shape Priced { price: Float }',
  '',
].join('\n');

const main = [
  "from './base' import Shown, Hidden, Priced",
  'trait Mid extends Shown & Hidden { fn mid(self: Self) -> Int }',
  'shape Costly extends Priced { qty: Int }',
  'struct Thing implements Mid { n: Int, price: Float, qty: Int }',
  'fn shown(self: Thing) -> String: "x"',
  'fn hidden(self: Thing) -> String: "x"',
  'fn mid(self: Thing) -> Int: 1',
  'fn describe<T: Mid>(item: T) -> String: item.shown()',
  'fn priced<T: Costly>(item: T) -> Float: item.price',
  'fn go() -> String: describe(Thing { n: 1, price: 1.0, qty: 1 })',
  'fn goPriced() -> Float: priced(Thing { n: 1, price: 1.0, qty: 1 })',
  '',
].join('\n');

/** Each edit as `[module, text replaced, text replacing it]`, applied in turn. */
const edits = [
  [
    'base',
    'fn shown(self: Self) -> String',
    'fn shown(self: Self) -> String\n  fn more(self: Self) -> Int',
  ],
  ['base', 'shape Priced { price: Float }', 'shape Priced { price: Float, tag: String }'],
  ['main', 'extends Shown & Hidden', 'extends Shown'],
  ['main', 'extends Shown {', 'extends Mid & Shown {'],
  ['main', 'extends Mid & Shown {', 'extends Shown & Hidden {'],
  ['base', 'trait Hidden {', 'trait Hidden extends Shown {'],
  ['base', 'trait Shown {', 'trait Shown extends Hidden {'],
  ['base', 'trait Shown extends Hidden {', 'trait Shown {'],
  ['base', 'trait Hidden extends Shown {', 'trait Hidden {'],
  ['main', 'shape Costly extends Priced', 'shape Costly extends Costly'],
  ['main', 'shape Costly extends Costly', 'shape Costly extends Priced'],
] as const;

type Modules = Record<'base' | 'main', string>;

/** What `modules` report in each module, by code and where. */
function reportedIn(modules: Modules, previous: Program | undefined) {
  const program = stdProgramOf({ 'main.ista': modules.main, 'base.ista': modules.base }, previous);
  const checked = checkProgram(program, { previous });
  const reported = (name: 'main' | 'base') =>
    checked.diagnosticsOf(idOf(`${name}.ista`)).map(({ code, span }) => `${code}@${span.start}`);
  return { program, reports: { base: reported('base'), main: reported('main') } };
}

describe('an edit to what a trait or a shape extends', () => {
  it('reports in every module what a fresh check does', () => {
    let modules: Modules = { base, main };
    let { program } = reportedIn(modules, undefined);
    expect(reportedIn(modules, undefined).reports).toEqual({ base: [], main: [] });
    const seen = new Set<string>();
    for (const [module, replaced, replacing] of edits) {
      expect(modules[module], `${module} has ${replaced}`).toContain(replaced);
      modules = { ...modules, [module]: modules[module].replace(replaced, replacing) };
      const incremental = reportedIn(modules, program);
      expect(incremental.reports, `${module}: ${replacing}`).toEqual(
        reportedIn(modules, undefined).reports,
      );
      ({ program } = incremental);
      for (const reported of Object.values(incremental.reports).flat()) {
        seen.add(reported.split('@')[0] ?? '');
      }
    }
    // The edits do change what is reported: an unmet requirement, a cycle.
    expect([...seen]).toEqual(expect.arrayContaining(['5101', '5959', '5839']));
  });
});
