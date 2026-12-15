/** The conformance tests of 14-persistence, one slice of them (harness/chapter.ts). */

import { registerChapter } from './harness/chapter.ts';

await registerChapter(import.meta.url);
