/**
 * Loads the docs: the written pages of `src/content/docs/` and the std's generated ones, each as the
 * text its readers get (page-text.ts), rendered once here.
 *
 * Starlight's own loader renders a file as it stands. This one exists so what a page shows, its
 * checked examples' reports and quoted programs included, is Markdown before it is HTML: `body` holds
 * it, and the Markdown twins and `llms-full.txt` serve it.
 *
 * Pages are plain Markdown, not MDX: a component would show in the page and not in its twin.
 */

import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Loader, LoaderContext } from 'astro/loaders';
import { parseFrontmatter } from 'astro/markdown';
import { setupPathOf } from 'ista/documentation';
import { withDiagramsDrawn } from './diagrams.ts';
import { nextPages, nextSection, type PageHead } from './next-pages.ts';
import { sections } from './page-list.ts';
import { quotesProgram, readerText } from './page-text.ts';
import { slugsOf } from './sections.ts';
import { type GeneratedPage, stdPages } from './std/std-pages.ts';

/** The site's folders a page is read from. */
interface Folders {
  readonly pages: string;
  readonly programs: string;
}

/** The folders, and the std's generated pages, which a written page may lead to. */
interface Sources extends Folders {
  readonly generated: readonly GeneratedPage[];
}

export function pagesLoader(): Loader {
  return {
    name: 'istalang-docs',
    load: async (context) => {
      const website = fileURLToPath(context.config.root);
      const folders: Sources = {
        pages: join(website, 'src/content/docs'),
        programs: join(website, 'programs'),
        generated: stdPages(),
      };
      const slugs = writtenSlugs(folders);
      context.store.clear();
      await Promise.all([
        ...slugs.map((slug) => loadWritten(slug, folders, context)),
        ...folders.generated.map((page) => loadGenerated(page, folders, context)),
      ]);
      const writtenText = (slug: string) => readFileSync(join(folders.pages, `${slug}.md`), 'utf8');
      context.watcher?.add(folders.programs);
      context.watcher?.on('change', async (path) => {
        const isProgram = path.startsWith(folders.programs);
        const changed = slugs.filter((slug) =>
          isProgram
            ? quotesProgram(writtenText(slug))
            : path.startsWith(join(folders.pages, `${slug}.`)),
        );
        await Promise.all(changed.map((slug) => loadWritten(slug, folders, context)));
      });
    },
  };
}

/** The slugs of the written pages. They and the generated ones must be those the page list holds. */
function writtenSlugs({ pages, generated }: Sources): readonly string[] {
  const listed = sections.flatMap(slugsOf);
  const written = [
    ...globSync('**/*.{md,mdx}', { cwd: pages }),
    ...generated.map(({ slug }) => `${slug}.md`),
  ];
  const problems = [
    ...written
      .filter((file) => !listed.some((slug) => file === `${slug}.md`))
      .map((file) => `${file} is not in the page list (src/docs/page-list.ts).`),
    ...listed
      .filter((slug) => !written.includes(`${slug}.md`))
      .map((slug) => `The page list names ${slug}, and there is no ${slug}.md.`),
  ];
  if (problems.length > 0) {
    throw new Error(problems.join('\n'));
  }
  return listed.filter((slug) => !generated.some((page) => page.slug === slug));
}

async function loadWritten(slug: string, folders: Sources, context: LoaderContext): Promise<void> {
  const path = join(folders.pages, `${slug}.md`);
  const { frontmatter, content } = parseFrontmatter(readFileSync(path, 'utf8'), {
    // Its lines are left blank, so an example's line in an error is its line in the file.
    frontmatter: 'empty-with-lines',
  });
  const setupPath = setupPathOf(path);
  const body = readerText(content, {
    page: `${slug}.md`,
    setup: existsSync(setupPath) ? readFileSync(setupPath, 'utf8') : '',
    readProgram: (file) => readFileSync(join(folders.programs, file), 'utf8'),
  });
  const next = nextSection(nextPages(slug, namedNext(frontmatter)), (each) =>
    headOf(each, folders),
  );
  await store({ slug, data: frontmatter, body: `${body.trim()}${next}` }, path, context);
}

/** The slugs a page's front matter names; its shape is the collection's schema's to refuse. */
function namedNext({ next }: Record<string, unknown>): readonly string[] {
  return Array.isArray(next) ? next.map(String) : [];
}

/** The title and description of the page at `slug`, written or generated. */
function headOf(slug: string, { pages, generated }: Sources): PageHead {
  const path = join(pages, `${slug}.md`);
  const head = existsSync(path)
    ? parseFrontmatter(readFileSync(path, 'utf8')).frontmatter
    : generated.find((page) => page.slug === slug);
  if (head === undefined) {
    throw new Error(`No page is at '${slug}', which a page's 'next' names.`);
  }
  return { title: String(head.title), description: String(head.description) };
}

async function loadGenerated(
  { slug, title, description, body }: GeneratedPage,
  folders: Folders,
  context: LoaderContext,
): Promise<void> {
  const data = { title, description, editUrl: false };
  await store({ slug, data, body }, join(folders.pages, `${slug}.md`), context);
}

interface LoadedPage {
  readonly slug: string;
  readonly data: Record<string, unknown>;
  readonly body: string;
}

/** Renders a page as the file at `path`, which places it in the docs for Starlight's own plugins. */
async function store({ slug, data, body }: LoadedPage, path: string, context: LoaderContext) {
  const rendered = await context.renderMarkdown(withDiagramsDrawn(body), {
    // biome-ignore lint/style/useNamingConvention: Astro's own option.
    fileURL: pathToFileURL(path),
  });
  context.store.set({
    id: slug,
    data: await context.parseData({ id: slug, data }),
    body,
    filePath: `src/content/docs/${slug}.md`,
    digest: context.generateDigest({ data, body }),
    rendered,
  });
}
