/**
 * FormBuilder's sample forms (examples/FormBuilder/src/forms/), as the tests that run them find
 * them: one folder per form, named for it, holding `<form>.form.json`, the `<form>.gen.ista`
 * generated beside it, and its demo `<form>-demo.ista` with the host `<form>-demo.host.mjs`. The
 * folders are read, so a new form needs no edit here.
 */

import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** FormBuilder's root, its Node and Istalang package's folder, with a trailing `/`. */
export const formBuilder = fileURLToPath(new URL('../examples/FormBuilder/', import.meta.url));

/** A sample form, its paths relative to `formBuilder`. */
export interface SampleForm {
  readonly name: string;
  readonly json: string;
  readonly generated: string;
  readonly demo: string;
  readonly host: string;
}

/** The sample form `name`'s paths. */
export function sampleForm(name: string): SampleForm {
  const folder = `src/forms/${name}/${name}`;
  return {
    name,
    json: `${folder}.form.json`,
    generated: `${folder}.gen.ista`,
    demo: `${folder}-demo.ista`,
    host: `${folder}-demo.host.mjs`,
  };
}

/** Every sample form, by name. */
export function sampleForms(): readonly SampleForm[] {
  return readdirSync(`${formBuilder}src/forms`, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort()
    .map(sampleForm);
}
