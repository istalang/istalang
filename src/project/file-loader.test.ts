/**
 * The project's file loader on real files: where each form of path points, that two paths to one file
 * name one module, and that anything outside the path syntax, a path out of the project, or a file
 * that isn't there, names nothing.
 */

import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { type ModuleId, projectModuleId, stdModuleId } from '../compiler/program/module-ids.ts';
import { fileLoader, locateFile } from './file-loader.ts';
import { noPackages } from './packages/package-layout.ts';
import { tempProject } from './project.test-kit.ts';

const files = {
  'a.ista': 'fn a(): 1',
  'a.test.ista': 'fn t(): 1',
  'deep/x.ista': 'fn x(): 2',
  'deep/inner/m.ista': '',
  'deep/inner/sib.ista': '',
};

const permissionDenied = /EACCES/u;
const sourceEnding = /\.ista$/u;

function idOfFile(path: string): ModuleId {
  return projectModuleId(path.replace(sourceEnding, ''));
}

describe('fileLoader', () => {
  it('takes a relative path from the importing file and an absolute one from the project root', () => {
    const root = tempProject(files);
    const load = fileLoader({ root, cwd: root, packages: noPackages });
    const importer = idOfFile('deep/inner/m.ista');
    expect(load('../../a', importer)?.id).toBe(idOfFile('a.ista'));
    expect(load('./sib', importer)?.id).toBe(idOfFile('deep/inner/sib.ista'));
    expect(load('/pkg/deep/x', importer)?.id).toBe(idOfFile('deep/x.ista'));
  });

  it.each([['/pkg/deep/../a'], ['/pkg/./a'], ['/pkg/a/'], ['./../../a'], ['../inner/../../a']])(
    'resolves the `.` and `..` of %j by position',
    (path) => {
      const root = tempProject(files);
      expect(
        fileLoader({ root, cwd: root, packages: noPackages })(path, idOfFile('deep/inner/m.ista'))
          ?.id,
      ).toBe(idOfFile('a.ista'));
    },
  );

  it("returns the file's text, labelled by its path from the project root", () => {
    const root = tempProject(files);
    const load = fileLoader({ root, cwd: root, packages: noPackages });
    const loaded = load('/pkg/a', idOfFile('deep/x.ista'));
    expect(loaded?.read()).toBe('fn a(): 1');
    expect(loaded?.label).toBe('a.ista');
    expect(loaded?.isTest).toBe(false);
    expect(load('/pkg/a.test', idOfFile('deep/x.ista'))?.isTest).toBe(true);
  });

  it('identifies a module by its path from the project root', () => {
    const root = tempProject(files);
    const loaded = fileLoader({ root, cwd: root, packages: noPackages })(
      './inner/m',
      idOfFile('deep/x.ista'),
    );
    expect(loaded?.id).toBe('/pkg/deep/inner/m');
    expect(loaded?.label).toBe(join('deep', 'inner', 'm.ista'));
  });

  it('names one module by every path that reaches its file', () => {
    const root = tempProject(files);
    const load = fileLoader({ root, cwd: root, packages: noPackages });
    const fromX = load('../a', idOfFile('deep/x.ista'));
    const fromRoot = load('/pkg/a', idOfFile('deep/x.ista'));
    expect(fromX?.id).toBe(fromRoot?.id);
  });

  it.each([
    [''],
    ['a'],
    ['deep/x'],
    ['/abs'],
    ['/std/a'],
    ['/ista/a'],
    ['/pkg'],
    ['/pkg/../a'],
    ['../../a'],
    ['/pkg/a:b'],
    ['/pkg/.a'],
    ['a/'],
    ['a//b'],
    ['a/./b'],
    ['deep/../a'],
    ['.'],
    ['..'],
    ['./'],
    ['a.ista'],
    ['https://example.com/a'],
    ['a\\..\\..\\x'],
    ['C:/x'],
  ])('names nothing with %j', (path) => {
    const root = tempProject(files);
    expect(
      fileLoader({ root, cwd: root, packages: noPackages })(path, idOfFile('deep/x.ista')),
    ).toBeUndefined();
  });

  it('locates no module in a file outside the root, or one no path segment can name', () => {
    const root = tempProject({ ...files, 'odd name.ista': '' });
    expect(
      locateFile(join(root, '..', 'elsewhere.ista'), { root, cwd: root, packages: noPackages }),
    ).toBeUndefined();
    expect(
      locateFile(join(root, 'odd name.ista'), { root, cwd: root, packages: noPackages }),
    ).toBeUndefined();
  });

  it('locates a file without reading it, leaving the read to the loading core', ({ skip }) => {
    skip(process.getuid?.() === 0, 'root reads files regardless of their permissions');
    const root = tempProject(files);
    chmodSync(join(root, 'a.ista'), 0o000);
    const located = locateFile(join(root, 'a.ista'), { root, cwd: root, packages: noPackages });
    expect(located?.id).toBe(idOfFile('a.ista'));
    expect(() => located?.read()).toThrow(permissionDenied);
  });

  it('names nothing relative to a module that is not a file', () => {
    const root = tempProject(files);
    expect(
      fileLoader({ root, cwd: root, packages: noPackages })('./a', stdModuleId('time')),
    ).toBeUndefined();
  });

  it('names nothing where the file is missing or is a directory', () => {
    const root = tempProject(files);
    mkdirSync(join(root, 'folder.ista'));
    const load = fileLoader({ root, cwd: root, packages: noPackages });
    expect(load('./missing', idOfFile('a.ista'))).toBeUndefined();
    expect(load('./folder', idOfFile('a.ista'))).toBeUndefined();
    expect(
      locateFile(join(root, 'deep'), { root, cwd: root, packages: noPackages }),
    ).toBeUndefined();
  });
});
