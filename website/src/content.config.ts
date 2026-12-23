/** The site's one collection, its docs. A page must say what it answers, and may be a stub. */

import { defineCollection } from 'astro:content';
import { existsSync } from 'node:fs';
import { docsSchema } from '@astrojs/starlight/schema';
import { z } from 'astro/zod';
import { pagesLoader } from './docs/pages-loader.ts';

/** A file of the repository, by its path from the root; the site is built in `website/`. */
const repositoryFile = z.string().refine((path) => existsSync(`../${path}`), {
  error: ({ input }) => `No file of the repository is at '${String(input)}'.`,
});

/** More to choose from is no longer a way on. */
const mostNext = 3;

export const collections = {
  docs: defineCollection({
    loader: pagesLoader(),
    schema: docsSchema({
      extend: z.object({
        /** Shown under the title, in search results and in `llms.txt`. */
        description: z.string().min(1),
        /** A page not written yet, which says so; it holds a slug so other pages can link to it. */
        stub: z.boolean().default(false),
        /**
         * What the page is written from, for whoever writes it anew: the spec's sections, std modules, programs
         * and other files that hold every fact it states. Never shown.
         */
        references: z.array(repositoryFile).default([]),
        /** The slugs of other pages to go to than the one after it, all of which it ends with (src/docs/next-pages.ts). */
        next: z.array(z.string()).max(mostNext).default([]),
      }),
    }),
  }),
};
