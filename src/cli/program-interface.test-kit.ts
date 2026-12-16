/** Builds a project's program with its interface, as a host's build runs `ista build --interface`, and holds a value to a schema it gives. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  interfaceFormat,
  type JsonValue,
  type ProgramInterface,
} from '../definition/formats/interface.ts';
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

/** Whether a value meets `schema`, its named types `types`, read by zod's JSON Schema reader. */
export function validator(
  schema: JsonValue,
  types: ProgramInterface['types']['read' | 'write'],
): (value: unknown) => boolean {
  const read = z.fromJSONSchema({ ...asObject(schema), $defs: types } as Parameters<
    typeof z.fromJSONSchema
  >[0]);
  // zod's integer is a safe one, and an integer past a double's range reads as a `BigInt`; the
  // schemas bound no integer's size, so a wider one meets them as the widest safe one does.
  return (value) => read.safeParse(JSON.parse(JSON.stringify(value, safe))).success;
}

function safe(_key: string, value: unknown): unknown {
  if (typeof value !== 'bigint' && !Number.isInteger(value)) {
    return value;
  }
  const number = Number(value);
  return Math.sign(number) * Math.min(Math.abs(number), Number.MAX_SAFE_INTEGER);
}

function asObject(schema: JsonValue): Readonly<Record<string, unknown>> {
  return typeof schema === 'object' && schema !== null && !Array.isArray(schema)
    ? (schema as Readonly<Record<string, unknown>>)
    : {};
}
