/** The conformance tests of 02-lexical-structure, one slice of them (harness/chapter.ts). */

import { registerChapter } from './harness/chapter.ts';

await registerChapter(import.meta.url);
