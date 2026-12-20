/**
 * Reserved and contextual words (§2.2): the lists the token kinds and the scanner's lookup derive
 * from. Why a contextual word is scanned as a name is in ../index.ts.
 */

export const keywords = [
  'fn',
  'async',
  'await',
  'let',
  'const',
  'if',
  'elif',
  'else',
  'for',
  'in',
  'while',
  'match',
  'case',
  'select',
  'return',
  'break',
  'continue',
  'struct',
  'enum',
  'trait',
  'import',
  'extern',
  'drop',
  'is',
  'and',
  'or',
  'not',
  'true',
  'false',
  'none',
  'as',
  'keyof',
] as const;

export type Keyword = (typeof keywords)[number];

const keywordSet: ReadonlySet<string> = new Set(keywords);

/** Whether a word is a reserved keyword. */
export function isKeyword(word: string): word is Keyword {
  return keywordSet.has(word);
}

/** Words that are keywords only where the grammar expects them (§2.2). */
const contextualWords = [
  'export',
  'type',
  'from',
  'sendable',
  'inert',
  'shared',
  'live',
  'ista',
  'gives',
  'takes',
  'new',
  'transient',
  'get',
  'by',
  'any',
  'typeof',
  'infer',
  'extends',
  'within',
  'exactly',
  'shape',
  'implements',
  'mut',
  'esc',
  'confined',
  'using',
] as const;

export type ContextualWord = (typeof contextualWords)[number];

const contextualWordSet: ReadonlySet<string> = new Set(contextualWords);

/** Whether `word` is one of the words a grammar position may give meaning (§2.2). */
export function isContextualWord(word: string): word is ContextualWord {
  return contextualWordSet.has(word);
}
