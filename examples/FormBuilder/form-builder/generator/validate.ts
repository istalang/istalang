// Checks a form's JSON against schema/form-spec.ts, the one statement of its rules. The JSON is
// pasted verbatim after `const form = ` into a script the TypeScript compiler checks as
// `satisfies FormDocument`, so every mistake is reported at its line and column in the JSON file.
//
// TypeScript 7 ships no compiler API, so this runs its CLI, as the schema's own type tests do.
// Rejected: a zod schema with form-spec.ts's types inferred from it. The types relate field types,
// widgets, content policies and ui slots at the type level; zod would hold those relations only
// as untyped refinements, a second statement of the rules beside the types editors rely on.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const spec = join(import.meta.dirname, '..', 'schema', 'form-spec.ts');
const tsc = join(
  dirname(createRequire(import.meta.url).resolve('typescript/package.json')),
  'bin',
  'tsc',
);
const prefix = 'const form = ';
/** The script checked, named relative to its folder, where the compiler runs and names it so. */
const checked = 'form.ts';

/** A located compiler message: `file(line,col): error TS1234: text`. */
const located = /^(?<at>.+)\((?<line>\d+),(?<column>\d+)\): error (?<code>TS\d+): (?<text>.*)$/u;

/**
 * The schema errors in `json`, the text of the form file `file`, each as `file:line:col: message`;
 * a text that isn't JSON is refused first, since the compiler would take an expression.
 */
export function schemaErrors(json: string, file: string): string[] {
  try {
    JSON.parse(json);
  } catch (error) {
    return [`${file}: isn't JSON: ${(error as Error).message}`];
  }
  const dir = mkdtempSync(join(tmpdir(), 'form-schema-'));
  try {
    writeFileSync(
      join(dir, checked),
      `${prefix}${json.trimEnd()} as const satisfies FormDocument;\n`,
    );
    const run = spawnSync(
      process.execPath,
      [
        tsc,
        '--ignoreConfig',
        '--strict',
        '--lib',
        'es2024',
        '--types',
        '--noEmit',
        '--pretty',
        'false',
        spec,
        checked,
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    if (run.status === 0) return [];
    return messages(run.stdout, file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The compiler's messages on the script, re-located into `file`; a message continues on indented lines. */
function messages(output: string, file: string): string[] {
  const found: string[] = [];
  for (const line of output.split('\n')) {
    const at = located.exec(line)?.groups;
    if (at !== undefined) {
      if (at.at !== checked) throw new Error(`form-spec.ts doesn't check: ${line}`);
      const row = Number(at.line);
      const column = row === 1 ? Number(at.column) - prefix.length : Number(at.column);
      found.push(`${file}:${row}:${column}: ${at.text}`);
    } else if (line.trim() !== '' && found.length > 0) {
      found[found.length - 1] += `\n${line}`;
    }
  }
  return found;
}
