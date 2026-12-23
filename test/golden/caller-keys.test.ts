/**
 * Callers' keys as the checker spells them (§6.1), before lowering digests them, for a program of
 * every kind of caller (`caller-keys/callers.ista`), held in `caller-keys/callers.txt`: a key a
 * program keeps state by changing is a change users see, so it shows as this file's diff. Before
 * 1.0 no kept state has to outlive one, so the test writes the keys as they are spelled now; from
 * 1.0 on it fails on any difference, as `extern-keys.test.ts` does for the std's externs.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { checkProgram } from '../../src/compiler/checker/wiring/program/program-checking.ts';
import { programModule } from '../../src/compiler/program/modules.ts';
import { idOf } from '../../src/compiler/program/program.test-kit.ts';
import { calleeNameOf } from '../../src/compiler/syntax/expressions/calls/readings.ts';
import { nodesUnder } from '../../src/compiler/syntax/tree/traversal.ts';
import { toolchainVersion } from '../../src/project/toolchain-version.ts';

const source = new URL('./caller-keys/callers.ista', import.meta.url);
const file = new URL('./caller-keys/callers.txt', import.meta.url);

/** Whether the keys stored are held: from 1.0 on (the banner). */
const held = Number.parseInt(toolchainVersion(), 10) >= 1;

it('spells every caller of the fixture as kept', () => {
  const program = stdProgramOf({ main: readFileSync(source, 'utf8') });
  const checker = checkProgram(program);
  const module = idOf('main');
  const { tree } = programModule(program, module);
  const keys = nodesUnder(tree, tree.root).flatMap((node) =>
    node.kind === 'Call' && calleeNameOf(node)?.text === 'remember'
      ? [checker.keys.callerAt(module, node) ?? 'none']
      : [],
  );
  const spelled = `${keys.join('\n')}\n`;
  if (!held) {
    writeFileSync(file, spelled);
  }
  expect(readFileSync(file, 'utf8')).toBe(spelled);
  expect(keys).not.toContain('none');
});
