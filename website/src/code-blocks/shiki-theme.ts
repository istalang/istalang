/**
 * The colours of the other languages' code blocks: the design's, as `ista` ones have them. Shiki and
 * Expressive Code compute contrasts from a theme, so its colours are hex, each a variable of
 * styles/theme.css.
 */

import type { ExpressiveCodeThemeInput } from 'astro-expressive-code';

const ice = '#60ceef';
const amber = '#ebb16c';
const ink = '#eaeff3';
const text = '#c6cbd1';
const comment = '#86909b';
const punctuation = '#9299a1';
const functionName = '#aedfe1';
const surface = '#0f1419';

export const docsTheme: ExpressiveCodeThemeInput = {
  name: 'istalang-dark',
  type: 'dark',
  colors: { 'editor.background': surface, 'editor.foreground': text },
  settings: [
    { settings: { foreground: text, background: surface } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: comment } },
    { scope: ['string', 'constant.numeric', 'constant.language'], settings: { foreground: amber } },
    { scope: ['keyword', 'storage', 'support.type.property-name'], settings: { foreground: ice } },
    { scope: ['entity.name.function', 'support.function'], settings: { foreground: functionName } },
    { scope: ['entity.name.type', 'support.class'], settings: { foreground: ink } },
    { scope: ['punctuation', 'keyword.operator'], settings: { foreground: punctuation } },
  ],
};
