/** The site's one collection, its docs. A page must say what it answers, and may be a stub. */

import { docsSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { pagesLoader } from './docs/pages-loader.ts';

export const collections = {
  docs: defineCollection({
    loader: pagesLoader(),
    schema: docsSchema({
      extend: z.object({
        /** Shown under the title, in search results and in `llms.txt`. */
        description: z.string().min(1),
        /** A page not written yet, which says so; it holds a slug so other pages can link to it. */
        stub: z.boolean().default(false),
      }),
    }),
  }),
};
