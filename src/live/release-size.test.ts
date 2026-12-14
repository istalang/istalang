/**
 * The release module of the supplier form stays lean (bundle-shrink plan.md § P7): the bound
 * is the plan's acceptance, with its measured size beside it. A later phase that regrows the
 * emitted code, its dictionaries or its tables past it fails here, naming the size.
 *
 * Counting every heap value (proposal 25B, rule 3) holds and lets go of every heap register, not
 * only those reaching a disposable: 595,318 raw and 67,954 brotli bytes when it landed. Owned
 * `mut`/`esc` parameters, last-use moves, element steps and lends add their helpers: 600,953 raw
 * and 67,863 brotli bytes with all of them. The parameter words checked against bodies (rule 4)
 * write `esc` where the form's code keeps what it is given, each an owned parameter: 68,677
 * brotli bytes. Narrowed catches and nodes built held (visible-copies P7a, P7b): 527,221 raw and
 * 59,630 brotli bytes. No let-go naming a plain register (js-minify P1): 526,166 raw and 59,643
 * brotli bytes.
 */

import { brotliCompressSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { releaseModule } from '../codegen/build/built-module.ts';
import { supplierDemo } from './bench-programs.test-kit.ts';

/** The last phase's measure, rounded up: raw and brotli bytes of `supplierForm`'s release module. */
const limits = { raw: 527_000, brotli: 60_000 };

it('the supplier form built for release alone stays within its size budget', {
  timeout: slowTestTimeout,
}, () => {
  const text = releaseModule(supplierDemo(['supplierForm']));
  const size = { raw: Buffer.byteLength(text), brotli: brotliCompressSync(text).byteLength };
  expect(size.raw).toBeLessThanOrEqual(limits.raw);
  expect(size.brotli).toBeLessThanOrEqual(limits.brotli);
});
