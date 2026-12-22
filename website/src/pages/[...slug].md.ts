/** Each page of the docs as Markdown, at its own address with `.md`. */

import { getCollection } from 'astro:content';
import type { APIRoute, InferGetStaticPropsType } from 'astro';
import { markdownHeaders, pageMarkdown } from '../docs/markdown-twins.ts';

export async function getStaticPaths() {
  const pages = await getCollection('docs');
  return pages.map((page) => ({ params: { slug: page.id }, props: { page } }));
}

export const GET: APIRoute<InferGetStaticPropsType<typeof getStaticPaths>> = ({ props }) =>
  new Response(pageMarkdown(props.page), { headers: markdownHeaders });
