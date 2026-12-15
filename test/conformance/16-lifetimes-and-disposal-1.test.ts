/** The conformance tests of 16-lifetimes-and-disposal, one slice of them (harness/chapter.ts). */

import { registerChapter } from './harness/chapter.ts';

await registerChapter(import.meta.url);
