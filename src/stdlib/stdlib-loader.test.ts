/**
 * The std loader answers exactly the names in its table, with the same module every time; whether
 * a project file claims the same name is the loading core's rule, tested there.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { moduleIdOf, stdModuleIdOf } from '../compiler/program/module-ids.ts';
import { stdModuleSources } from './std-sources.ts';
import { stdEnvironment, stdlibLoader, stdRoles } from './stdlib-loader.ts';

const importer = moduleIdOf(new URL('file:///app/main.ista'));
const load = stdlibLoader({ time: 'fn now(): 1\n', inbox: '' });

it('limits shipped imports to the configured standard library', () => {
  const local = {
    id: moduleIdOf(new URL('./json.ista', importer)),
    name: 'json',
    label: 'json.ista',
    read: () => '',
  };
  const { loaders } = stdEnvironment([() => local], { json: '' });
  const regex = stdModuleIdOf('regex');
  const targets = (path: string, origin: typeof importer) =>
    loaders.flatMap((resolve) => resolve(path, origin)?.id ?? []);
  expect(targets('json', regex)).toEqual([stdModuleIdOf('json')]);
  expect(targets('projectOnly', regex)).toEqual([]);
  expect(targets('json', importer)).toEqual([local.id, stdModuleIdOf('json')]);
});

describe('stdlibLoader', () => {
  it('loads a std module by name, under the std scheme, marked as shipped', () => {
    const time = load('time', importer);
    expect(time?.id).toBe('std:time');
    expect(time?.label).toBe('std:time');
    expect(time?.read()).toBe('fn now(): 1\n');
    expect(time?.isStd).toBe(true);
  });

  it('names the same module from any importer', () => {
    const elsewhere = moduleIdOf(new URL('file:///app/deep/other.ista'));
    expect(load('time', elsewhere)?.id).toBe(load('time', importer)?.id);
  });

  it('answers no name outside its table', () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        fc.pre(name !== 'time' && name !== 'inbox');
        expect(load(name, importer)).toBeUndefined();
      }),
    );
  });

  it('never answers the prelude, which no import names (§13.1)', () => {
    expect(stdlibLoader()('prelude', importer)).toBeUndefined();
    expect(stdlibLoader({ prelude: '' })('prelude', importer)).toBeUndefined();
  });
});

describe('stdRoles', () => {
  it('hands each role from the given sources, and the shipped module where they lack one', () => {
    const roles = stdRoles({ time: 'fn now(): 1\n' });
    expect(roles.time.read()).toBe('fn now(): 1\n');
    expect(roles.prelude.read()).toBe(stdModuleSources.prelude);
    expect(Object.values(roles).map(({ id }) => id)).toEqual([
      'std:prelude',
      'std:time',
      'std:regex',
      'std:json',
      'std:lifetimes',
      'std:testing',
      'std:math',
      'std:strings',
      'std:decimal',
    ]);
  });
});
