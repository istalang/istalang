/**
 * The docs as Markdown, for agents and anyone reading text: one page as its own file, every page in
 * one, and the list of them (llmstxt.org). All of it is the text the pages were rendered from
 * (page-text.ts).
 */

import { site } from '../site.ts';
import type { Section } from './page-list.ts';
import { slugsOf } from './sections.ts';

/** What an entry of the docs' collection holds that these need. */
export interface Page {
  readonly id: string;
  readonly body?: string | undefined;
  readonly data: {
    readonly title: string;
    readonly description: string;
    readonly stub: boolean;
  };
}

/** Where the page at `slug` is as Markdown. */
export const markdownPath = (slug: string) => `/${slug}.md`;

export const markdownHeaders = { 'Content-Type': 'text/markdown; charset=utf-8' };

export function pageMarkdown({ data, body }: Page): string {
  const stub = data.stub ? "\n\nThis page isn't written yet." : '';
  return `# ${data.title}\n\n> ${data.description}${stub}\n\n${body ?? ''}`.trimEnd().concat('\n');
}

/** `/llms.txt`: what the site is, then each written page with what it answers. */
export function pageIndex(sections: readonly Section[], pages: readonly Page[]): string {
  const listed = sections.map(
    (section) =>
      `## ${section.label}\n\n${pagesOf(section, pages)
        .filter(({ data }) => !data.stub)
        .map(
          ({ id, data }) =>
            `- [${data.title}](${site.url}${markdownPath(id)}): ${data.description}`,
        )
        .join('\n')}`,
  );
  return `${introduction}\n\n${listed.filter((text) => text.includes('\n- ')).join('\n\n')}\n`;
}

/** `/llms-full.txt`: every written page, in the sidebar's order. */
export function everyPage(sections: readonly Section[], pages: readonly Page[]): string {
  return [
    introduction,
    ...sections
      .flatMap((section) => pagesOf(section, pages))
      .filter(({ data }) => !data.stub)
      .map(pageMarkdown),
  ].join('\n\n---\n\n');
}

const introduction = `# ${site.name}

> A strongly typed language for durable workflows: programs that wait for days, survive restarts, and clean up after themselves, in plain control flow.

- [The skill for coding agents](${site.url}/skill.md): what an agent needs to write ${site.name}, in one file.
- [Every page in one file](${site.url}/llms-full.txt)`;

function pagesOf(section: Section, pages: readonly Page[]): readonly Page[] {
  return slugsOf(section).flatMap((slug) => pages.filter(({ id }) => id === slug));
}
