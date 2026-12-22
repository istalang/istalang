/** Every section of the docs, written and generated, in the sidebar's order. */

import type { StarlightUserConfig } from '@astrojs/starlight/types';
import { type Section, type SectionHead, stdSections, writtenSections } from './page-list.ts';

const tools = 'tools';

/** The sections in order, those of the std holding the pages among `slugs` that are in their folders. */
export function sectionsWith(slugs: readonly string[]): readonly Section[] {
  const std = Object.values(stdSections).map((head) => ({
    ...head,
    pages: slugs
      .filter((slug) => folderOf(slug) === head.folder)
      .map((slug) => slug.slice(head.folder.length + 1)),
  }));
  return writtenSections.flatMap<Section>((section) =>
    section.folder === tools ? [...std, section] : [section],
  );
}

/** The slugs of `section`'s pages, in order. */
export function slugsOf({ folder, pages }: Section): readonly string[] {
  return pages.map((page) => `${folder}/${page}`);
}

/** The section the page at `slug` is in, which its folder names. */
export function sectionOf(slug: string): SectionHead {
  const heads: readonly SectionHead[] = [...writtenSections, ...Object.values(stdSections)];
  const section = heads.find(({ folder }) => folder === folderOf(slug));
  if (section === undefined) {
    throw new Error(`No section of the docs holds the page '${slug}'.`);
  }
  return section;
}

const folderOf = (slug: string) => slug.slice(0, slug.lastIndexOf('/'));

/** Starlight's sidebar, the std's pages being those at `stdSlugs`. */
export function sidebar(stdSlugs: readonly string[]): NonNullable<StarlightUserConfig['sidebar']> {
  return sectionsWith(stdSlugs).map((section) => ({
    label: section.label,
    collapsed: section.collapsed ?? false,
    items: slugsOf(section).map((slug) => ({ slug })),
  }));
}
