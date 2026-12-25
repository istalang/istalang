/**
 * The apps' composition of loaders on a real project: what an app's roots and imports load from,
 * open documents laid over the disk, and the one rule that spans loaders, that a path naming both
 * a std module and a project file is ambiguous. Finding a project's sources again, after any
 * edit of its tree, finds what walking it afresh finds.
 */

import { globSync, mkdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../compiler/checker/diagnostics/index.ts';
import { compileProgram, diagnose } from '../compiler/compile.ts';
import { programDiagnostics } from '../compiler/program/diagnostics.ts';
import { type ModuleId, projectModuleId, stdModuleId } from '../compiler/program/module-ids.ts';
import type { Program } from '../compiler/program/program.ts';
import { encodeDefinition } from '../definition/definition.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { stdModuleSources } from '../stdlib/std-sources.ts';
import { tempProject } from './project.test-kit.ts';
import { loadProject } from './project.ts';
import { overlaidFiles } from './project-files.ts';
import { findProjectSources } from './sources.ts';
import { toolchainFile } from './toolchain-files.ts';

describe('loadProject', () => {
  it('loads a std path from the std and a project path from the project, though they share a name', () => {
    const root = tempProject({
      'main.ista': "from '/std/time' import * as time\nfrom './time' import * as mine\n",
      'time.ista': '',
    });
    const { program } = loadProject(root, ['main.ista'], {
      sideRunner: testSideRunner,
      std: { time: '' },
    });
    const [main] = program.modules.values();
    expect(main?.diagnostics).toEqual([]);
    expect(program.modules.has(stdModuleId('time'))).toBe(true);
    expect(program.modules.has(projectModuleId('time'))).toBe(true);
  });

  it('loads a std module when no project file claims its name', () => {
    const root = tempProject({ 'main.ista': "from '/std/time' import * as time\n" });
    const { program } = loadProject(root, ['main.ista'], {
      sideRunner: testSideRunner,
      std: { time: 'fn now(): 1' },
    });
    expect([...program.modules.values()].map(({ tree }) => tree.source.path)).toEqual([
      'main.ista',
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
    expect(textOf(program, stdModuleId('time'))).toBe('fn now(): 1');
    expect(textOf(program, stdModuleId('prelude'))).not.toBe('');
  });

  it('serves open documents in place of their files, and before they are saved', () => {
    const root = tempProject({
      'main.ista': "from '/pkg/lib' import * as lib\n",
      'lib.ista': 'fn a(): 1',
    });
    const open = new Map([
      [join(root, 'lib.ista'), 'fn a(): 2'],
      [join(root, 'draft.ista'), 'fn d(): 3'],
    ]);
    const files = overlaidFiles(open);
    const { program, unloadable } = loadProject(root, ['main.ista', 'draft.ista'], {
      sideRunner: testSideRunner,
      files,
    });
    expect(unloadable).toEqual([]);
    expect(textOf(program, projectModuleId('lib'))).toBe('fn a(): 2');
    expect(textOf(program, projectModuleId('draft'))).toBe('fn d(): 3');
    expect(program.modules.has(projectModuleId('lib'))).toBe(true);
  });

  it('loads every language role and its dependencies', () => {
    const root = tempProject({ 'main.ista': '' });
    const { program } = loadProject(root, ['main.ista'], { sideRunner: testSideRunner });
    expect(program.roles).toEqual({
      prelude: '/std/prelude',
      time: '/std/time',
      regex: '/std/regex',
      json: '/std/json',
      lifetimes: '/std/lifetimes',
      testing: '/std/testing',
      math: '/std/math',
      strings: '/std/strings',
      decimal: '/std/decimal',
    });
    const shipped = [...program.modules.values()].map((module) => [module.id, module.isStd]);
    expect(shipped).toEqual([
      ['/pkg/main', false],
      ['/std/prelude', true],
      ['/std/time', true],
      ['/std/regex', true],
      ['/std/json', true],
      ['/std/lifetimes', true],
      ['/std/testing', true],
      ['/std/math', true],
      ['/std/strings', true],
      ['/std/decimal', true],
      ['/std/_endings', true],
      ['/std/_attempts', true],
      ['/std/_contexts', true],
      ['/std/inbox', true],
    ]);
  });

  describe("a named source of the toolchain's std module", () => {
    const time = 'src/stdlib/time/time.ista';

    it('is that std module, no file of the project, and checks clean', () => {
      const { program, named } = loadProject(toolchainFile(''), [time], {
        sideRunner: testSideRunner,
      });
      // Its module, and the file it was read from, which the module's own source doesn't name.
      expect(named).toEqual([{ id: stdModuleId('time'), file: toolchainFile(time) }]);
      expect([...program.modules.keys()].filter((id) => !program.modules.get(id)?.isStd)).toEqual(
        [],
      );
      expect([...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics)).toEqual([]);
    });

    it('is that std module through a link to it, and no std module as an unsaved file', () => {
      const root = tempProject({});
      symlinkSync(toolchainFile(time), join(root, 'time-link.ista'));
      const linked = loadProject(root, ['time-link.ista'], { sideRunner: testSideRunner });
      expect(linked.named).toEqual([
        { id: stdModuleId('time'), file: join(root, 'time-link.ista') },
      ]);
      const draft = join(root, 'time.ista');
      const unsaved = loadProject(root, ['time.ista'], {
        sideRunner: testSideRunner,
        files: overlaidFiles(new Map([[draft, 'fn d(): 3']])),
      });
      expect(unsaved.named).toEqual([{ id: projectModuleId('time'), file: draft }]);
    });

    it('is read from the disk, and checked whole though nothing uses it', () => {
      const file = toolchainFile(time);
      const files = overlaidFiles(
        new Map([[file, `${stdModuleSources.time}\nfn unused() -> Int: nope()\n`]]),
      );
      const { program } = loadProject(toolchainFile(''), [time], {
        sideRunner: testSideRunner,
        files,
      });
      const reported = diagnose(program).get(stdModuleId('time'));
      expect(reported?.diagnostics.map(({ code }) => code)).toEqual([
        checkerDiagnostics.noFunctionNamed.code,
      ]);
    });
  });

  it('lists the given paths that load no module, as given, with why, and loads the rest', () => {
    const root = tempProject({
      'a.ista': '',
      'my notes.ista': '',
      'in/.draft.ista': '',
      '..x.ista': '',
    });
    const outside = tempProject({ 'b.ista': '' });
    const paths = [
      'a.ista',
      'gone.ista',
      '.',
      'my notes.ista',
      'in/.draft.ista',
      '..x.ista',
      join(outside, 'b.ista'),
    ];
    const { program, unloadable } = loadProject(root, paths, { sideRunner: testSideRunner });
    expect(unloadable).toEqual([
      { path: 'gone.ista', reason: 'missing' },
      { path: '.', reason: 'missing' },
      { path: 'my notes.ista', reason: 'unnamed' },
      { path: 'in/.draft.ista', reason: 'unnamed' },
      { path: '..x.ista', reason: 'unnamed' },
      { path: join(outside, 'b.ista'), reason: 'outside' },
    ]);
    expect(program.roots.map((id) => program.modules.get(id)?.tree.source.path)).toEqual([
      'a.ista',
    ]);
  });
});

function textOf(program: Program, module: ModuleId): string | undefined {
  return program.modules.get(module)?.tree.source.text;
}

/** The project's sources as a walk of its tree afresh finds them. */
function walkedSources(root: string): readonly string[] {
  return globSync('**/*.ista', { cwd: root, exclude: ['**/node_modules', 'vendor'] })
    .map((path) => resolve(root, path))
    .sort();
}

/** Every directory under `root`, `root` included, its mtime set an hour back: long settled. */
function settle(root: string): void {
  const past = new Date(Date.now() - 3_600_000);
  for (const directory of [
    root,
    ...globSync('**/', { cwd: root }).map((path) => join(root, path)),
  ]) {
    utimesSync(directory, past, past);
  }
}

/** An edit of a project's tree, by path from its root, made long after or right after the last. */
interface TreeEdit {
  readonly kind: 'write' | 'remove';
  readonly path: string;
  readonly settledBefore: boolean;
}

const segment = fc.constantFrom('a', 'b', 'x.ista', 'node_modules', 'vendor', '.hidden');
const fileName = fc.constantFrom('m.ista', 'n.ista', 'note.txt', 'b');

const treeEdit: fc.Arbitrary<TreeEdit> = fc
  .record({
    kind: fc.constantFrom('write', 'write', 'remove'),
    path: fc
      .tuple(fc.array(segment, { maxLength: 3 }), fileName)
      .map(([directories, file]) => [...directories, file].join('/')),
    settledBefore: fc.boolean(),
  })
  .map((edit) => (edit.kind === 'remove' ? { ...edit, path: dirname(edit.path) } : edit));

function applyEdit(root: string, { kind, path }: TreeEdit): void {
  const target = join(root, path);
  if (kind === 'remove') {
    if (target !== root) {
      rmSync(target, { recursive: true, force: true });
    }
    return;
  }
  try {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, '');
  } catch {
    // A file stands where the edit needs a directory, or a directory where it writes a file.
  }
}

describe('findProjectSources', () => {
  it('finds what a walk afresh finds after every edit of the tree, settled or not', () => {
    fc.assert(
      fc.property(fc.array(treeEdit, { maxLength: 12 }), (edits) => {
        const root = tempProject({ 'main.ista': '' });
        for (const edit of edits) {
          if (edit.settledBefore) {
            settle(root);
          }
          expect(findProjectSources(root)).toEqual(walkedSources(root));
          applyEdit(root, edit);
          expect(findProjectSources(root)).toEqual(walkedSources(root));
        }
      }),
      { numRuns: 40 },
    );
  });

  it('sees a file added in the tick of a change made just before it found the sources', () => {
    const root = tempProject({ 'lib/main.ista': '' });
    const lib = join(root, 'lib');
    const tick = Date.now() / 1000;
    utimesSync(lib, tick, tick);
    expect(findProjectSources(root)).toEqual(walkedSources(root));
    writeFileSync(join(lib, 'added.ista'), '');
    utimesSync(lib, tick, tick);
    expect(findProjectSources(root)).toEqual(walkedSources(root));
  });
});

it('keeps standard module dependencies inside std when a project also defines math', () => {
  const root = tempProject({
    'main.ista': 'fn f(x: Int): x.abs()',
    'math.ista': 'fn projectOnly(): 1',
  });
  const { modules } = loadProject(root, ['main.ista'], { sideRunner: testSideRunner }).program;
  expect([...modules.values()].flatMap((m) => m.diagnostics)).toEqual([]);
  expect([...modules.values()].filter((m) => !m.isStd).map((m) => m.id)).toEqual(['/pkg/main']);
  for (const line of ["from './math' import projectOnly", "from '/pkg/math' import projectOnly"]) {
    const files = overlaidFiles(new Map([[join(root, 'main.ista'), line]]));
    const loaded = loadProject(root, ['main.ista'], { sideRunner: testSideRunner, files }).program;
    expect(
      [...loaded.modules.values()].flatMap((m) => m.diagnostics),
      line,
    ).toEqual([]);
    expect(loaded.modules.has(projectModuleId('math')), line).toBe(true);
  }
});

it('reports a missing standard dependency even when the project can supply that name', () => {
  const root = tempProject({
    'main.ista': "from '/std/time' import x",
    'other.ista': 'const y = 1',
  });
  const std = { prelude: '', time: "from '/pkg/other' export y as x" };
  const { program } = loadProject(root, ['main.ista'], { sideRunner: testSideRunner, std });
  const { time } = program.roles;
  expect(time && program.modules.get(time)?.diagnostics.map((d) => d.code)).toEqual([
    programDiagnostics.unresolvedImport.code,
  ]);
});

it('compiles one project to one program wherever it lies, naming none of its paths', () => {
  const files = {
    'main.ista': "from './lib/double' import double\nlive async fn main() -> Int: double(4)\n",
    'lib/double.ista': 'fn double(n: Int) -> Int: n + n\n',
  };
  const roots = [tempProject(files), tempProject(files)];
  const [first, second] = roots.map((root) => {
    const { program } = loadProject(root, ['main.ista'], { sideRunner: testSideRunner });
    const compiled = compileProgram(program, projectModuleId('main'));
    if (compiled.kind !== 'compiled') {
      throw new Error(`The project doesn't compile: ${compiled.kind}.`);
    }
    return encodeDefinition(compiled.definition).bytes;
  });
  expect(first).toEqual(second);
  const text = new TextDecoder().decode(first);
  for (const root of roots) {
    expect(text).not.toContain(root);
  }
});
