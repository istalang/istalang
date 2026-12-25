/**
 * A host of one's own binding a linked package's externs with that package's own host module, by
 * the interface built beside the program (`istalang/externs`, §17.3): the module's keys are the
 * package's, and no host writes one anew.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileProgram } from '../../compiler/compile.ts';
import { encodeDefinition } from '../../definition/definition.ts';
import { interfaceFormat } from '../../definition/formats/interface.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { loadProject } from '../../project/project.ts';
import { realTime } from '../../runtime/clock.ts';
import { mountedExterns } from '../../runtime/host/boundary/mounted-externs.ts';
import { createRuntime } from '../../runtime/host/index.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { memoryStore } from '../../runtime/store.ts';
import { stdNatives } from '../../stdlib/natives.ts';
import { ista } from '../cli.test-kit.ts';
import { app } from './linked-orm.test-kit.ts';

/** The app linking `orm`, its interface's packages, and what `orm`'s own host module exports. */
async function builtApp() {
  const root = app({ main: { main: '/pkg/main', hosts: [] } });
  const built = await ista(root, 'build', '--out', 'app.mjs', '--interface', 'app.json');
  if (built.code !== 0) {
    throw new Error(built.err);
  }
  const { packages } = interfaceFormat.read(readFileSync(join(root, 'app.json'), 'utf8'));
  const module = await import(pathToFileURL(join(root, 'packages/orm/host/db.mjs')).href);
  return { root, packages, externs: module.default };
}

describe("a linked package's externs", () => {
  it("are implemented by that package's own module under createRuntime", async () => {
    const { root, packages, externs } = await builtApp();
    const { program, named } = loadProject(root, ['main.ista'], { sideRunner: testSideRunner });
    const compiled = compileProgram(program, named[0]?.id ?? unreachable('main.ista loads.'));
    const definition =
      compiled.kind === 'compiled' ? compiled.definition : unreachable('main.ista compiles.');
    const runtime = createRuntime({
      natives: stdNatives,
      store: memoryStore(),
      clock: realTime,
      seed: new Uint8Array(32),
    });
    const { state } = await runtime
      .deploy(encodeDefinition(definition))
      .start('run', { externs: mountedExterns(externs, '/data/orm', packages) });
    expect(state).toMatchObject({ outcome: 'orm open:file pool:3 tt drained:q' });
  });

  it('are refused for a package the program does not hold', async () => {
    const { packages, externs } = await builtApp();
    expect(() => mountedExterns(externs, '/data/other', packages)).toThrow(
      'The program holds no package at /data/other.',
    );
  });
});
