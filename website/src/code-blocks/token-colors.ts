/**
 * The colour of each kind of token the compiler tells apart, as a CSS variable of the theme
 * (styles/theme.css), for the docs' code blocks and the landing's programs alike.
 */

import type { highlight } from 'istalang/documentation';

type TokenKind = ReturnType<typeof highlight>[number]['type'];

export const tokenColors = {
  keyword: 'var(--code-keyword)',
  type: 'var(--code-type)',
  struct: 'var(--code-type)',
  enum: 'var(--code-type)',
  interface: 'var(--code-type)',
  typeParameter: 'var(--code-type)',
  enumMember: 'var(--code-type)',
  decorator: 'var(--code-type)',
  function: 'var(--code-function)',
  method: 'var(--code-function)',
  parameter: 'var(--code-name)',
  variable: 'var(--code-name)',
  property: 'var(--code-name)',
  namespace: 'var(--code-name)',
  label: 'var(--code-name)',
  string: 'var(--code-literal)',
  number: 'var(--code-literal)',
  regexp: 'var(--code-literal)',
  comment: 'var(--code-comment)',
  operator: 'var(--code-punctuation)',
} as const satisfies Record<TokenKind, string>;
