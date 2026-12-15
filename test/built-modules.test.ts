/**
 * The quick project builds nothing (vitest.config.ts), so a quick test asking for the build fails,
 * naming the tier it belongs to, rather than running whatever an earlier build left behind.
 */

import { expect, it } from 'vitest';
import { distRoot } from './built-modules.test-kit.ts';

it('refuses the build to a test of the quick project', () => {
  expect(() => distRoot()).toThrow('name its file *.slow.test.ts');
});
