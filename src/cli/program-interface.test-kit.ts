/** Builds a project's program with its interface, as a host's build runs `ista build --interface`. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { interfaceFormat, type ProgramInterface } from '../definition/formats/interface.ts';
import { tempProject as project } from '../project/project.test-kit.ts';
import { ista } from './cli.test-kit.ts';

/** The interface `ista build` writes for `files`' `main.ista` with `args`, or its run. */
export async function built(
  files: Readonly<Record<string, string>>,
  ...args: string[]
): Promise<ProgramInterface | { readonly code: number | null; readonly err: string }> {
  const root = project(files);
  const run = await ista(
    root,
    'build',
    'main.ista',
    '--out',
    join(root, 'out.mjs'),
    '--interface',
    join(root, 'interface.json'),
    ...args,
  );
  return run.code === 0
    ? interfaceFormat.read(readFileSync(join(root, 'interface.json'), 'utf8'))
    : { code: run.code, err: run.err };
}
