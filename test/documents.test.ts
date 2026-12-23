/** Every example of the documents Istalang is learned from does what its fence says. */

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { checkDocument } from '../src/documentation/index.ts';
import { documentsIn } from './documents.ts';
import { longTestTimeout } from './timeouts.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

it.each(documentsIn(root))('the examples of %s check', { timeout: longTestTimeout }, (document) => {
  const refused = checkDocument(join(root, document)).flatMap(({ example, refusal }) =>
    refusal === undefined ? [] : [`${document}:${example.line}: ${refusal}`],
  );
  expect(refused).toEqual([]);
});
