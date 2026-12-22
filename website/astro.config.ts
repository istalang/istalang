/**
 * The site: a landing page (`src/pages/index.astro`) and the docs, by Starlight, built to static
 * files.
 *
 * - Only a dark theme: the design has one, so the choice of theme is taken out
 *   (src/docs/components/).
 * - `ista` code blocks are coloured by the compiler (src/code-blocks/); Shiki, which knows other
 *   languages, is told to take them as plain text first.
 * - `istalang` is the toolchain's build, loaded by Node as a site of its users' would load it, so it
 *   is left out of the bundle.
 */

import preact from '@astrojs/preact';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { istalangCodeBlocks } from './src/code-blocks/istalang-plugin.ts';
import { docsTheme } from './src/code-blocks/shiki-theme.ts';
import { sidebar } from './src/docs/sections.ts';
import { site } from './src/site.ts';

const components = './src/docs/components';

export default defineConfig({
  site: site.url,
  trailingSlash: 'always',
  vite: { ssr: { external: ['istalang'] } },
  integrations: [
    preact(),
    starlight({
      title: site.name,
      logo: { src: './src/assets/mark.svg', alt: '' },
      favicon: '/favicon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: site.repository }],
      sidebar: sidebar(),
      customCss: [
        '@fontsource-variable/geist',
        '@fontsource-variable/geist-mono',
        './src/styles/theme.css',
        './src/styles/docs.css',
      ],
      components: {
        // biome-ignore-start lint/style/useNamingConvention: Starlight names its components.
        Head: `${components}/Head.astro`,
        PageTitle: `${components}/PageTitle.astro`,
        ThemeProvider: `${components}/ThemeProvider.astro`,
        ThemeSelect: `${components}/ThemeSelect.astro`,
        // biome-ignore-end lint/style/useNamingConvention: Starlight names its components.
      },
      expressiveCode: {
        plugins: [istalangCodeBlocks()],
        themes: [docsTheme],
        shiki: { langAlias: { ista: 'txt' } },
        styleOverrides: {
          borderColor: 'var(--line)',
          borderRadius: '0.75rem',
          codeBackground: 'var(--surface)',
          codeFontFamily: 'var(--sl-font-mono)',
          codeFontSize: '0.84rem',
          codeLineHeight: '1.75',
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
      },
    }),
  ],
});
