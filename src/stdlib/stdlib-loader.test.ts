/**
 * The std loader answers exactly the paths of the modules in its table, `/std/<name>` or a path
 * relative to a std module, with the same module every time; a std module's imports never reach a
 * project.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { projectModuleId, stdModuleId } from '../compiler/program/module-ids.ts';
import { stdModuleSources } from './std-sources.ts';
import { stdEnvironment, stdlibLoader, stdRoles } from './stdlib-loader.ts';

const importer = projectModuleId('main');
const load = stdlibLoader({ time: 'fn now(): 1\n', inbox: '' });

it('limits shipped imports to the configured standard library', () => {
  const local = {
    id: projectModuleId('json'),
    label: 'json.ista',
    read: () => '',
  };
  const { loaders } = stdEnvironment([() => local], { json: '' });
  const regex = stdModuleId('regex');
  const targets = (path: string, origin: typeof importer) =>
    loaders.flatMap((resolve) => resolve(path, origin)?.id ?? []);
  expect(targets('/std/json', regex)).toEqual([stdModuleId('json')]);
  expect(targets('./json', regex)).toEqual([stdModuleId('json')]);
  // `/pkg` names the importer's own package, which for a std module is the std.
  expect(targets('/pkg/json', regex)).toEqual([stdModuleId('json')]);
  expect(targets('/pkg/json', importer)).toEqual([local.id]);
});

describe('stdlibLoader', () => {
  it('loads a std module by its path under the std root', () => {
    const time = load('/std/time', importer);
    expect(time?.id).toBe('/std/time');
    expect(time?.label).toBe('std:time');
    expect(time?.read()).toBe('fn now(): 1\n');
  });

  it('names the same module from any importer', () => {
    const elsewhere = projectModuleId('deep/other');
    expect(load('/std/time', elsewhere)?.id).toBe(load('/std/time', importer)?.id);
    expect(load('./time', stdModuleId('inbox'))?.id).toBe(load('/std/time', importer)?.id);
  });

  it('answers no path but those of its table', () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        fc.pre(name !== 'time' && name !== 'inbox');
        expect(load(name, importer)).toBeUndefined();
        expect(load(`/std/${name}`, importer)).toBeUndefined();
      }),
    );
    expect(load('time', importer)).toBeUndefined();
    expect(load('./time', importer)).toBeUndefined();
  });

  it('never answers the prelude, which no import names (§13.1)', () => {
    expect(stdlibLoader()('/std/prelude', importer)).toBeUndefined();
    expect(stdlibLoader({ prelude: '' })('/std/prelude', importer)).toBeUndefined();
  });
});

describe('stdRoles', () => {
  it('hands each role from the given sources, and the shipped module where they lack one', () => {
    const roles = stdRoles({ time: 'fn now(): 1\n' });
    expect(roles.time.read()).toBe('fn now(): 1\n');
    expect(roles.prelude.read()).toBe(stdModuleSources.prelude);
    expect(Object.values(roles).map(({ id }) => id)).toEqual([
      '/std/prelude',
      '/std/time',
      '/std/regex',
      '/std/json',
      '/std/lifetimes',
      '/std/testing',
      '/std/math',
      '/std/strings',
      '/std/decimal',
    ]);
  });
});
