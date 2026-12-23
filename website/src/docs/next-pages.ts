/**
 * The end of every page: where to go from it, in one form on them all.
 *
 * - A page of a section read in order leads to the page after it, which the page list gives. Its front
 *   matter names the others by their slugs (`next`), and none that comes before it: a reader has
 *   been there.
 * - Titles and descriptions come from the pages themselves, so a list never says something else than
 *   the page it leads to.
 */

import { sections } from './page-list.ts';
import { slugsOf } from './sections.ts';

const inOrder = sections.filter((section) => section.inOrder === true).flatMap(slugsOf);

/** The pages `slug` leads to, `named` being those of its front matter. */
export function nextPages(slug: string, named: readonly string[]): readonly string[] {
  const place = inOrder.indexOf(slug);
  if (place < 0) {
    return named;
  }
  const following = inOrder.slice(place + 1, place + 2);
  const known = [...inOrder.slice(0, place + 1), ...following];
  const needless = named.find((each) => known.includes(each));
  if (needless !== undefined) {
    throw new Error(
      `'${slug}' names '${needless}' in 'next', which comes before it or right after.`,
    );
  }
  return [...following, ...named];
}

/** What a list says of a page. */
export interface PageHead {
  readonly title: string;
  readonly description: string;
}

/** The section listing the pages at `slugs`, told by `headOf`; empty for none. */
export function nextSection(slugs: readonly string[], headOf: (slug: string) => PageHead): string {
  if (slugs.length === 0) {
    return '';
  }
  const items = slugs.map((slug) => {
    const { title, description } = headOf(slug);
    return `- [${title}](/${slug}/): ${description}`;
  });
  return `\n\n## Next\n\n${items.join('\n')}`;
}
