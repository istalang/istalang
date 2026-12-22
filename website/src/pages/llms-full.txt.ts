/** Every page of the docs in one file, for agents. */

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { everyPage } from '../docs/markdown-twins.ts';
import { sections } from '../docs/sections.ts';

export const GET: APIRoute = async () =>
  new Response(everyPage(sections(), await getCollection('docs')));
