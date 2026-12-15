/** The conformance tests of 09-marks, one slice of them (harness/chapter.ts). */

import { registerChapter } from './harness/chapter.ts';

await registerChapter(import.meta.url);
