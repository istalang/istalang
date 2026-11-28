/** Numeric acceptance includes persisted Definition lowering and an actual run of each program. */

import { startToEnd, testRuntime } from '../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../compile.test-kit.ts';

export function outcome(source: string, files: Readonly<Record<string, string>> = {}) {
  return startToEnd(testRuntime(), compiledEncoded(source, files));
}

export const decimal = "import Decimal from '/std/decimal'\n";
