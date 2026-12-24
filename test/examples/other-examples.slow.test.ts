/**
 * What holds of every example (examples.test-kit.ts), of each but FormBuilder, which has a file of
 * its own beside its own tests (form-builder.slow.test.ts): an example added is checked here.
 */

import { checksExample, exampleProjects } from './examples.test-kit.ts';

for (const name of exampleProjects) {
  if (name !== 'FormBuilder') {
    checksExample(name);
  }
}
