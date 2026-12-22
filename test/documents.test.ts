/** Every example of the documents Istalang is learned from does what its fence says. */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { checkExample, examplesOf, setupPathOf } from '../src/documentation/index.ts';
import { documentsIn } from './documents.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

it.each(documentsIn(root))('the examples of %s check', (document) => {
  const setupPath = join(root, setupPathOf(document));
  const setup = existsSync(setupPath) ? readFileSync(setupPath, 'utf8') : '';
  const refused = examplesOf(readFileSync(join(root, document), 'utf8'), document).flatMap(
    (example) => {
      const { refusal } = checkExample(example, setup);
      return refusal === undefined ? [] : [`${document}:${example.line}: ${refusal}`];
    },
  );
  expect(refused).toEqual([]);
});
