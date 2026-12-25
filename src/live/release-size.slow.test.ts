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
 * Entries printed as blocks and loops, not jumping through `pc`, a choice's arms entered once held
 * under its `if`/`else` or `case`s (js-minify P3): 483,791 raw and 54,943 brotli bytes. Code
 * optimized before it is built, let-gos exact, registers merged, dead code and jumps to the next
 * instruction gone (js-minify P2): 477,125 raw and 53,203 brotli bytes. Fuel spent as each entry
 * starts and at each instruction jumped back to (hosted-apps P6, §14 *Budgets*): 495,478 raw and
 * 53,573 brotli bytes. FormBuilder's presence, drafts and optional fields (hosted-apps P5): 505,343
 * raw and 54,420 brotli bytes, from 495,744 and 53,833 before it: 1,181 raw and 140 brotli for its
 * own code (each `show` encoding the value, presence read by every view), the rest for the
 * supplier's `notes`, an optional `Field<String?>` since its `required` is conditional, whose view,
 * read and value instances fold with no `String` one's. A view's props taking a constant or a
 * closure (`Expr`, hosted-apps P10), each read testing which: 511,969 raw and 54,834 brotli bytes.
 * A form's view declared as nodes, built eagerly in one large entry (hosted-apps P11b), with its
 * registers sharing names where they never hold values at once (codegen/registers/names.ts):
 * 505,177 raw and 52,441 brotli bytes, where without the sharing the one entry's hundreds of
 * two-letter names took it to 56,835 brotli bytes. Each wait telling the run it came to wait, with
 * how to ask whether it still takes what its future gives (kit-checker-gaps p2g, crash-mode re-runs:
 * a holder hears its cross-instance followers change), instantiated per future type: 507,207 raw and
 * 52,977 brotli bytes, from 505,682 and 52,791. A defaulted `mut` or `esc` parameter owning what
 * its call hands over, its prologue moving that in where it copied (kit-checker-gaps p2f), with the
 * task's other phases: 506,497 raw and 53,061 brotli bytes, from 506,534 and 52,854.
 * Every function, type and dictionary numbered by its durable key (stable-persistence P1): 577,103
 * raw and 86,957 brotli bytes, from 514,337 and 53,695. The 3,127 keys the tables embed, for a later
 * program to read a snapshot by, are 25,016 bytes of digests, which barely compress: 24,197 of the
 * brotli bytes. The other 9,065 came with types and dictionaries in the order of their digests, which
 * parts alike entries.
 * The keys left to programs making instances, which this isn't, every table in the order of its keys'
 * spellings, which stands alike entries together, and a frame's instructions left to the code
 * holding them (stable-persistence P4): 509,432 raw and 51,103 brotli bytes. Each shared struct's
 * cell stating its struct, from which the run works out how it is counted: 509,606 and 51,194.
 * The reactive context passed through every read and closure (inferred-contexts, tracker P77):
 * 541,528 and 53,150. A dictionary for every instance of an entry several share, so each has a key of
 * its own and a saved closure names its instance (todo-backlog P6): 548,843 and 54,129, with 1,867
 * dictionaries for 1,533. The `clone`s the copy rule asks of FormBuilder's forms where a value read
 * out of a reactive handle is held beside unseen code (todo-backlog P11): 549,231 and 54,222. The package
 * named `ista` and std's own `clone`s (todo-backlog P10, P11): 549,223 and 54,403.
 */

import { brotliCompressSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { releaseModule } from '../codegen/build/built-module.ts';
import { supplierDemo } from './bench-programs.test-kit.ts';

/** The last measured size, rounded up: raw and brotli bytes of `supplierForm`'s release module. */
const limits = { raw: 549_300, brotli: 54_500 };

it('the supplier form built for release alone stays within its size budget', {
  timeout: longTestTimeout,
}, () => {
  const text = releaseModule(supplierDemo(['supplierForm']));
  const size = { raw: Buffer.byteLength(text), brotli: brotliCompressSync(text).byteLength };
  expect(size.raw).toBeLessThanOrEqual(limits.raw);
  expect(size.brotli).toBeLessThanOrEqual(limits.brotli);
});
