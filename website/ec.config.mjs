/**
 * How code blocks are drawn, in the docs and on the landing. Expressive Code reads its options from
 * here, since a plugin can't be passed to its component through Astro's own configuration.
 *
 * `ista` blocks are coloured by the compiler (src/code-blocks/); Shiki, which knows the other
 * languages, takes them as plain text first.
 */

import { defineEcConfig } from '@astrojs/starlight/expressive-code';
import { istalangCodeBlocks } from './src/code-blocks/istalang-plugin.ts';
import { docsTheme } from './src/code-blocks/shiki-theme.ts';

export default defineEcConfig({
  plugins: [istalangCodeBlocks()],
  themes: [docsTheme],
  shiki: { langAlias: { ista: 'txt' } },
  styleOverrides: {
    borderColor: 'var(--line-strong)',
    borderRadius: '0.75rem',
    codeBackground: 'var(--surface)',
    codeFontFamily: 'var(--font-code)',
    codeFontSize: '0.84rem',
    codeLineHeight: '1.75',
    uiFontFamily: 'var(--font-code)',
    uiFontSize: '0.75rem',
    frames: {
      frameBoxShadowCssValue: 'none',
      editorTabBarBackground: 'var(--surface)',
      editorTabBarBorderColor: 'var(--line)',
      editorTabBarBorderBottomColor: 'var(--line)',
      editorActiveTabBackground: 'var(--surface)',
      editorActiveTabForeground: 'var(--quiet)',
      editorActiveTabBorderColor: 'transparent',
      editorActiveTabIndicatorTopColor: 'transparent',
      editorActiveTabIndicatorBottomColor: 'transparent',
      terminalBackground: 'var(--surface)',
      terminalTitlebarBackground: 'var(--surface)',
      terminalTitlebarForeground: 'var(--quiet)',
      terminalTitlebarBorderBottomColor: 'var(--line)',
      terminalTitlebarDotsForeground: 'var(--line-strong)',
    },
  },
});
