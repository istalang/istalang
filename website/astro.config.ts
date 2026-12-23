/**
 * The site: a landing page (`src/pages/index.astro`) and the docs, by Starlight, built to static
 * files.
 *
 * - Only a dark theme: the design has one, so the choice of theme is taken out
 *   (src/docs/components/).
 * - Code blocks are Expressive Code's, configured in ec.config.mjs.
 * - `istalang` is the toolchain's build, loaded by Node as a site of its users' would load it, so it
 *   is left out of the bundle.
 */

import preact from '@astrojs/preact';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { drawnDiagrams } from './src/docs/diagrams.ts';
import { sidebar } from './src/docs/sections.ts';
import { stdPages } from './src/docs/std/std-pages.ts';
import { site } from './src/site.ts';

const components = './src/docs/components';

export default defineConfig({
  site: site.url,
  trailingSlash: 'always',
  markdown: { remarkPlugins: [drawnDiagrams] },
  vite: { ssr: { external: ['istalang'] } },
  integrations: [
    preact(),
    starlight({
      title: site.name,
      logo: { src: './src/assets/mark.svg', alt: '' },
      favicon: '/favicon.svg',
      social: [{ icon: 'github', label: 'GitHub', href: site.repository }],
      sidebar: sidebar(stdPages().map(({ slug }) => slug)),
      customCss: [
        '@fontsource-variable/geist',
        '@fontsource-variable/geist-mono',
        './src/styles/theme.css',
        './src/styles/docs.css',
      ],
      components: {
        // biome-ignore-start lint/style/useNamingConvention: Starlight names its components.
        Head: `${components}/head.astro`,
        PageTitle: `${components}/page-title.astro`,
        ThemeProvider: `${components}/theme-provider.astro`,
        ThemeSelect: `${components}/theme-select.astro`,
        // biome-ignore-end lint/style/useNamingConvention: Starlight names its components.
      },
    }),
  ],
});
