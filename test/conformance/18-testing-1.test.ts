/** The conformance tests of 18-testing, one slice of them (harness/chapter.ts). */

import { registerChapter } from './harness/chapter.ts';

await registerChapter(import.meta.url);
