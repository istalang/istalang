/** Each page of the docs as Markdown, at its own address with `.md`. */

import { getCollection } from 'astro:content';
import type { APIRoute, GetStaticPaths } from 'astro';
import { markdownHeaders, type Page, pageMarkdown } from '../docs/markdown-twins.ts';

export const getStaticPaths = (async () => {
  const pages: readonly Page[] = await getCollection('docs');
  return pages.map((page) => ({ params: { slug: page.id }, props: { page } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ page: Page }> = ({ props }) =>
  new Response(pageMarkdown(props.page), { headers: markdownHeaders });
