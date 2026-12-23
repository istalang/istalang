/**
 * The end of every page: where to go from it, in one form on them all. A page's front matter names the
 * pages by their slugs (`next`), and their titles and descriptions come from the pages themselves, so
 * a list never says something else than the page it leads to.
 */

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
