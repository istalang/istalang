/**
 * The release module of the supplier form stays lean (bundle-shrink plan.md § P7): the bound
 * is the plan's acceptance, with its measured size beside it. A later phase that regrows the
 * emitted code, its dictionaries or its tables past it fails here, naming the size.
 */

import { brotliCompressSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { releaseModule } from '../codegen/build/built-module.ts';
import { supplierDemo } from './bench-programs.test-kit.ts';

/** P7's acceptance: raw and brotli bytes of `supplierForm`'s release module. */
const limits = { raw: 545_000, brotli: 58_000 };

it('the supplier form built for release alone stays within its size budget', {
  timeout: slowTestTimeout,
}, () => {
  const text = releaseModule(supplierDemo(['supplierForm']));
  const size = { raw: Buffer.byteLength(text), brotli: brotliCompressSync(text).byteLength };
  expect(size.raw).toBeLessThanOrEqual(limits.raw);
  expect(size.brotli).toBeLessThanOrEqual(limits.brotli);
});
