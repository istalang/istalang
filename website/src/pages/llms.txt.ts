/** The docs' pages and what each answers, for agents. */

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { pageIndex } from '../docs/markdown-twins.ts';
import { sections } from '../docs/sections.ts';

export const GET: APIRoute = async () =>
  new Response(pageIndex(sections(), await getCollection('docs')));
