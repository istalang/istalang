/**
 * The value consumers that read a value's fields, items and keys through types/traits/fields/
 * (docs/work/done/type-consumers/plan.md, B): none reads a meet's or a difference's kind, nor takes a
 * type apart around the folder, since a kind check a consumer forgets compiles to a silent no.
 * Opt-in: a consumer is guarded once listed here; raw kinds stay legitimate where the folder and
 * the engine read them (architecture.md, Decisions).
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');

/** The guarded consumers: files, or folders whose every production module is guarded. */
const consumers = [
  'src/compiler/checker/lookup',
  'src/compiler/checker/constructs/patterns/walk/taking/covers.ts',
  'src/compiler/checker/constructs/patterns/walk/selecting/members.ts',
  'src/compiler/checker/constructs/patterns/walk/selecting/named-members.ts',
  'src/editor/language-service/completion/places/member.ts',
  'src/compiler/checker/rules/flow/build',
  'src/compiler/checker/constructs/expressions/literals/tuples.ts',
  'src/compiler/checker/rules/computation/forms.ts',
];

/** What a guarded consumer never reads: a meet's or a difference's kind, or a raw layout helper. */
const raw = [
  /'meet'/u,
  /'difference'/u,
  /\bmeet:/u,
  /\bdifference:/u,
  /\btupleElements\(/u,
  /\bguaranteedTypesOf\(/u,
  /\bouterLayoutOf\(/u,
];

/** A test, a test kit or a sweep, which the guard leaves out. */
const testModule = /\.(?:test|test-kit|sweep)\.ts$/u;

/** The production modules under `path`. */
function modulesUnder(path: string): readonly string[] {
  const full = join(root, path);
  if (!statSync(full).isDirectory()) {
    return [path];
  }
  return readdirSync(full, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts') && !testModule.test(name))
    .map((name) => relative(root, join(full, name)));
}

describe('the value consumers read through types/traits/fields/', () => {
  it.each(consumers.flatMap(modulesUnder))('%s reads no meet or difference apart', (module) => {
    const text = readFileSync(join(root, module), 'utf8');
    expect(raw.filter((pattern) => pattern.test(text)).map(String)).toEqual([]);
  });
});
