/**
 * The checker's diagnostics of parameter words, codes 5180–5199 (§6.1, §6.4; proposal 25B, rule 4):
 * `mut`, `esc` and `confined` checked against what a function's body does, and against the types
 * that take them, a part of the checker's one catalog (index.ts). A diagnostic about a parameter
 * spans the whole parameter, its words included, so a fix reads them off the tree; one a `clone`
 * fixes carries the sites to wrap, and one reading the parameter's fields first would end a field
 * to show (rules/words/field-reads.ts).
 */

import type { WordsWritten } from '../../syntax/tokens/words/parameter-words.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';

export const wordTemplates = {
  keptPlainParameter: {
    code: 5180,
    message: (name: string, _keptAt: readonly AnchoredSpan[], fieldRead: string | undefined) =>
      `'${name}' is kept after the call, which its parameter doesn't say: write 'esc ${name}', ${
        fieldRead === undefined
          ? `or keep a clone(${name})`
          : `keep a clone(${name}), or read the fields first: 'const ${fieldRead} = ${name}.${fieldRead}'`
      } (§6.1).`,
  },
  lambdaKeepsParameter: {
    code: 5181,
    message: (name: string, _keptAt: readonly AnchoredSpan[]) =>
      `This lambda keeps '${name}', which its function type says it doesn't keep: keep a clone(${name}) instead (§6.4).`,
  },
  restParameterKept: {
    code: 5189,
    message: (name: string, _keptAt: readonly AnchoredSpan[]) =>
      `'${name}' is kept after the call, which a rest parameter can't say, its items' words being its pack's: keep a clone(${name}) instead (§6.1, §6.4).`,
  },
  functionParameterEscapes: {
    code: 5182,
    message: (name: string) =>
      `'${name}' may be called after the call, kept or returned, which its parameter doesn't say: write 'esc ${name}' (§6.1).`,
  },
  escNeverKept: {
    code: 5183,
    severity: 'warning',
    message: (name: string) => `'${name}' is never kept after the call; drop 'esc' (§6.1).`,
  },
  mutNeverChanged: {
    code: 5184,
    severity: 'warning',
    message: (name: string) => `'${name}' is never changed; drop 'mut' (§6.1).`,
  },
  wordOnType: {
    code: 5185,
    message: (word: keyof WordsWritten, type: string, takesEsc: boolean) =>
      takesEsc
        ? `'${word}' doesn't apply to ${type}: a function value takes 'esc' alone (§6.1).`
        : `'${word}' doesn't apply to ${type}: keeping or sharing it never copies, so it takes no word (§6.1).`,
  },
  mockDoesMore: {
    code: 5187,
    message: (target: string, what: string) =>
      `A replacement for '${target}' may do no more to the call's arguments than '${target}' does, but it ${what} (§18).`,
  },
  confinedWrites: {
    code: 5186,
    message: (name: string, written: string) =>
      `'${name}' is confined, so it may write only its parameters and their parts, but it writes ${written} (§6.1).`,
  },
  unconfinedWitness: {
    code: 5188,
    message: (type: string, trait: string, name: string) =>
      `${type} doesn't satisfy ${trait}: its '${name}' isn't declared confined, as ${trait} declares it: write 'confined' on it (§6.1).`,
  },
} as const;
