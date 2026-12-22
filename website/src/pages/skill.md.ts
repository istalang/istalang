/** The agent skill's root file, the one the npm package ships, at an address an agent can fetch. */

import type { APIRoute } from 'astro';
import skill from '../../../skills/istalang/SKILL.md?raw';
import { markdownHeaders } from '../docs/markdown-twins.ts';

export const GET: APIRoute = () => new Response(skill, { headers: markdownHeaders });
