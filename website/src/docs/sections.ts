/** What is read off the page list: the slugs in order, a page's section, and Starlight's sidebar. */

import type { StarlightUserConfig } from '@astrojs/starlight/types';
import { type Section, sections } from './page-list.ts';

/** The slugs of `section`'s pages, in order. */
export function slugsOf({ folder, pages }: Section): readonly string[] {
  return pages
    .flatMap((entry) => (typeof entry === 'string' ? [entry] : entry.pages))
    .map((page) => `${folder}/${page}`);
}

/** The section the page at `slug` is in, which its folder names. */
export function sectionOf(slug: string): Section {
  const section = sections.find(({ folder }) => folder === folderOf(slug));
  if (section === undefined) {
    throw new Error(`No section of the docs holds the page '${slug}'.`);
  }
  return section;
}

const folderOf = (slug: string) => slug.slice(0, slug.lastIndexOf('/'));

export const sidebar: NonNullable<StarlightUserConfig['sidebar']> = sections.map(
  ({ label, folder, pages, collapsed = false }) => {
    const link = (page: string) => ({ slug: `${folder}/${page}` });
    return {
      label,
      collapsed,
      items: pages.map((entry) =>
        typeof entry === 'string'
          ? link(entry)
          : { label: entry.label, items: entry.pages.map(link) },
      ),
    };
  },
);
