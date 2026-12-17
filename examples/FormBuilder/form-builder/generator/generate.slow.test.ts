/**
 * The generator as its users meet it: a form its schema refuses is refused at its place in the
 * JSON, never as an error in the generated module; `required` decides presence alike on every
 * field type, and the module it gives checks; the library is imported by module path.
 */

import { spawnSync } from 'node:child_process';
import { realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  lockTextOf,
  manifest,
  pathLockedOf,
} from '../../../../src/project/packages/packages.test-kit.ts';
import { tempProject } from '../../../../src/project/project.test-kit.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import type { ValidatedForm } from './document.ts';
import { libraryFor } from './generate.ts';
import { generate } from './module.ts';
import { schemaErrors } from './validate.ts';

/** FormBuilder's package folder, where a generated module imports the library as `/pkg/…`. */
const formBuilder = fileURLToPath(new URL('../..', import.meta.url));
/** FormBuilder's package name, as its manifest gives it; the loader refuses a lock that disagrees. */
const formBuilderName = 'github.com/istalang/istalang/examples/form-builder';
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

/**
 * How `ista check` ends on `module`, in a throwaway package in the OS tmpdir that mounts FormBuilder's
 * as `/lib/forms`, as bpms-app's `leave` does; nothing is written under `examples/`.
 */
function checkedMounting(module: string) {
  // The loader resolves links from the real path; macOS's tmpdir is a symlink into /private.
  const root = realpathSync(tempProject({ 'probe.gen.ista': module }));
  const library = relative(root, formBuilder).split(sep).join('/');
  writeFileSync(
    join(root, 'package.ista'),
    manifest('example.com/probe/probe', '0.1.0', `"/lib/forms": Source.Path(dir: "${library}")`),
  );
  writeFileSync(
    join(root, 'package-lock.ista'),
    lockTextOf([['/lib/forms', pathLockedOf(formBuilderName, '0.1.0', library)]]),
  );
  const run = spawnSync(process.execPath, [ista, 'check', 'probe.gen.ista'], {
    cwd: root,
    encoding: 'utf8',
  });
  return { code: run.status, out: run.stdout };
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

  it('makes a field of any type optional only when no writer requires it', () => {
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
  });

  it('imports the library by module path, under /pkg in its package, else at the mount given', () => {
    expect(libraryFor(join(formBuilder, 'src', 'forms', 'order'), undefined)).toBe(
      '/pkg/form-builder',
    );
    expect(() => libraryFor(tmpdir(), undefined)).toThrow(/--library/u);
    expect(libraryFor(tmpdir(), '/lib/forms')).toBe('/lib/forms');
  });

  it('writes a module that checks in a package mounting the library', {
    timeout: longTestTimeout,
  }, () => {
    const doc = formRequiring(requirements);
    const module = generate(doc, 'probe.form.json', '/lib/forms/form-builder');
    expect(module).not.toContain('/pkg/');
    expect(checkedMounting(module)).toEqual({ code: 0, out: '' });
  });
});
