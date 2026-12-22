/** The docs' pages and what each answers, for agents. */

import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { pageIndex } from '../docs/markdown-twins.ts';

export const GET: APIRoute = async () => new Response(pageIndex(await getCollection('docs')));
