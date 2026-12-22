/** Every section of the docs, written and generated, in the sidebar's order. */

import type { StarlightUserConfig } from '@astrojs/starlight/types';
import { type Section, writtenSections } from './page-list.ts';
import { stdPages, stdSections } from './std/std-pages.ts';

const tools = 'tools';

/** The std's pages stand after the reference, whose subjects they hold the functions of. */
export function sections(): readonly Section[] {
  const std = stdSections(stdPages());
  return writtenSections.flatMap((section) =>
    section.folder === tools ? [...std, section] : [section],
  );
}

/** The slugs of `section`'s pages, in order. */
export function slugsOf({ folder, pages }: Section): readonly string[] {
  return pages.map((page) => `${folder}/${page}`);
}

/** The section the page at `slug` is in: the one of the deepest folder holding it. */
export function sectionOf(slug: string, all: readonly Section[]): Section {
  const section = all.find((each) => slugsOf(each).includes(slug));
  if (section === undefined) {
    throw new Error(`No section of the docs lists the page '${slug}'.`);
  }
  return section;
}

export function sidebar(): NonNullable<StarlightUserConfig['sidebar']> {
  return sections().map((section) => ({
    label: section.label,
    collapsed: section.collapsed ?? false,
    items: slugsOf(section).map((slug) => ({ slug })),
  }));
}
