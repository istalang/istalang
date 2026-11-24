/** The std implementation of the compiler's pure literal operations. Regex.parse and slash
 * literals consult the same cached RE2 compilation, including its error message. */
import { decimalConstant } from './decimal/parts.ts';
import { regexProblem } from './regex/compile.ts';

export const stdLiterals = { checkRegex: regexProblem, decimalConstant };
