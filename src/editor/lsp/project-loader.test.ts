/**
 * The program an editor sees, over a project on disk: an unsaved buffer is a module of its own,
 * which no import path names, so completion never offers it as a path, and from which no relative
 * path climbs. A project's file is read again once changed on disk, though its text is kept while
 * its settled file is alike.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { moduleIdIn } from '../../project/file-loader.test-kit.ts';
import { settledFile, tempProject } from '../../project/project.test-kit.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { completionsAt } from '../language-service/completion/index.ts';
import { projectProgramLoader } from './project-loader.ts';

const cursor = '‸';
const buffer = 'untitled:Untitled-1' as ModuleId;

/** The paths offered at the `‸` of `marked`, open as `module` beside the other `open` texts. */
function pathsAt(
  root: string,
  module: ModuleId,
  marked: string,
  open: ReadonlyMap<ModuleId, string>,
): readonly string[] {
  const offset = marked.indexOf(cursor);
  const text = marked.replace(cursor, '');
  const program = projectProgramLoader(root, testSideRunner)(
    new Map(open).set(module, text),
    undefined,
  );
  return completionsAt(program, module, offset).items.map(({ name }) => name);
}

describe('an unsaved buffer', () => {
  it("is no path a project file's import may name", () => {
    const root = tempProject({ 'lib.ista': 'fn one() -> Int: 1\n', 'main.ista': '' });
    const main = moduleIdIn(join(root, 'main.ista'), root);
    const open = new Map([[buffer, 'fn two() -> Int: 2\n']]);
    const offered = pathsAt(root, main, "from '/pkg/‸' import x\n", open);
    expect(offered).toContain('lib');
    expect(offered).not.toContain('Untitled-1');
  });

  it('names the project root, never a relative folder, in its own imports', () => {
    const root = tempProject({ 'lib.ista': 'fn one() -> Int: 1\n' });
    expect(pathsAt(root, buffer, "from '/pkg/‸' import x\n", new Map())).toContain('lib');
    expect(pathsAt(root, buffer, "from './‸' import x\n", new Map())).toEqual([]);
  });
});

describe("a project's files", () => {
  it('are read again once changed on disk, though kept while settled, and a module left alike keeps its tree', () => {
    const root = tempProject({});
    const lib = settledFile(join(root, 'lib.ista'), 'fn one() -> Int: 1\n');
    const main = settledFile(join(root, 'main.ista'), 'fn m(): 1\n');
    const load = projectProgramLoader(root, testSideRunner);
    const before = load(new Map(), undefined);
    // As long as the text before, its mtime set back: only its ctime tells the kept text is stale.
    settledFile(lib, 'fn one() -> Int: 2\n');
    const after = load(new Map(), before);
    expect(after.modules.get(moduleIdIn(lib, root))?.tree.source.text).toBe('fn one() -> Int: 2\n');
    const mainId = moduleIdIn(main, root);
    expect(after.modules.get(mainId)?.tree).toBe(before.modules.get(mainId)?.tree);
  });
});
