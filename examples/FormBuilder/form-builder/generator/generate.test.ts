/**
 * The generator as its users meet it: a form its schema refuses is refused at its place in the
 * JSON, never as an error in the generated module; `required` decides presence alike on every
 * field type, and the module it gives checks; the library is imported by module path.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import type { ValidatedForm } from './document.ts';
import { libraryFor } from './generate.ts';
import { generate } from './module.ts';
import { schemaErrors } from './validate.ts';

/** FormBuilder's package folder, where a generated module imports the library as `/pkg/…`. */
const formBuilder = fileURLToPath(new URL('../..', import.meta.url));
const ista = fileURLToPath(new URL('../../../../dist/cli/main.js', import.meta.url));

/** Each field type with a widget that edits it. */
const editedBy = {
  text: 'input',
  number: 'input',
  integer: 'input',
  boolean: 'checkbox',
  date: 'datepicker',
  datetime: 'datepicker',
  file: 'upload',
} as const;
type FieldType = keyof typeof editedBy;
const fieldTypes = Object.keys(editedBy) as FieldType[];

/** The ways a field may say `required`, by name, and whether each leaves the field optional. */
const requirements = [
  { name: 'Absent', required: undefined, optional: false },
  { name: 'True', required: true, optional: false },
  { name: 'False', required: false, optional: true },
  { name: 'Expr', required: { expr: 'ctx.user.role == "buyer"' }, optional: true },
] as const;

/** A form of one field per type and way of saying `required`, at `data.<type><way>`. */
function formRequiring(required: readonly { name: string; required: unknown }[]): ValidatedForm {
  return {
    id: 'probe',
    version: '1.0.0',
    root: {
      node: 'layout',
      widget: 'section',
      ui: { title: 'Probe' },
      children: required.flatMap((way) =>
        fieldTypes.map((type) => ({
          node: 'field',
          path: `data.${type}${way.name}`,
          type,
          widget: editedBy[type],
          label: `${type} ${way.name}`,
          ...(way.required === undefined ? {} : { constraints: { required: way.required } }),
        })),
      ),
    },
  };
}

/** The model field generated at `path`, as its struct line spells it. */
const modelLine = (module: string, path: string) =>
  module
    .split('\n')
    .find((line) => line.trim().startsWith(`${path}: Field<`))
    ?.trim();

/** A package that mounts FormBuilder's as `/lib/forms`, as bpms-app's `leave` does. */
const mounting = fileURLToPath(new URL('../../../bpms-app/leave', import.meta.url));

/** How `ista check` ends on `module`, written under `package`'s folder `under`, FormBuilder's by default. */
function checked(module: string, { package: root = formBuilder, under = 'src' } = {}) {
  const dir = mkdtempSync(join(root, under, 'generated-'));
  try {
    const file = join(dir, 'probe.gen.ista');
    writeFileSync(file, module);
    const run = spawnSync(process.execPath, [ista, 'check', file], {
      cwd: root,
      encoding: 'utf8',
    });
    return { code: run.status, out: run.stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('the generator', () => {
  it('refuses a form its schema refuses, at its place in the JSON', () => {
    const json = JSON.stringify(formRequiring([{ name: 'Bad', required: 'yes' }]), null, 2);
    const errors = schemaErrors(json, 'probe.form.json');
    expect(errors.length).toBeGreaterThan(0);
    const line = json.split('\n').findIndex((each) => each.includes('"required"')) + 1;
    expect(errors[0]).toMatch(new RegExp(`^probe\\.form\\.json:${line}:\\d+: `, 'u'));
  });

  it('refuses a text that is not JSON before the schema check, which would take an expression', () => {
    expect(
      schemaErrors("{ id: 'probe' } // a TypeScript object, no JSON", 'probe.form.json'),
    ).toEqual([expect.stringMatching(/^probe\.form\.json: isn't JSON: /u)]);
  });

  it('makes a field of any type optional only when no writer requires it, in a module that checks', {
    timeout: slowTestTimeout,
  }, () => {
    const doc = formRequiring(requirements);
    expect(schemaErrors(JSON.stringify(doc), 'probe.form.json')).toEqual([]);
    const module = generate(doc, 'probe.form.json', '/pkg/form-builder');
    for (const way of requirements) {
      for (const type of fieldTypes) {
        const line = modelLine(module, `${type}${way.name}`) ?? '';
        expect({ line, optional: line.endsWith('?>') }).toEqual({ line, optional: way.optional });
      }
    }
    expect(module.match(/checks\.required\(/gu)?.length).toBe(fieldTypes.length);
    expect(checked(module)).toEqual({ code: 0, out: '' });
  });

  it('imports the library by module path, under /pkg in its package, else at the mount given', () => {
    expect(libraryFor(join(formBuilder, 'src', 'forms', 'order'), undefined)).toBe(
      '/pkg/form-builder',
    );
    expect(() => libraryFor(tmpdir(), undefined)).toThrow(/--library/u);
    expect(libraryFor(tmpdir(), '/lib/forms')).toBe('/lib/forms');
  });

  it('writes a module that checks in a package mounting the library', {
    timeout: slowTestTimeout,
  }, () => {
    const doc = formRequiring(requirements);
    const module = generate(doc, 'probe.form.json', '/lib/forms/form-builder');
    expect(module).not.toContain('/pkg/');
    expect(checked(module, { package: mounting, under: '.' })).toEqual({ code: 0, out: '' });
  });
});
