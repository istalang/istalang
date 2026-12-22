/**
 * The standard library's pages, generated from its own sources (`describeStd`): one per type every
 * program holds (type-pages.ts), and one per public module, at the path its import writes
 * (`/std/json`).
 *
 * - Each declaration is shown once: on its type's page if that has one, else on the page of the
 *   module declaring it, or, for one an internal module declares, of the module offering it. A
 *   module's page links to what it adds to types shown elsewhere.
 * - Overloads share a heading. Operators share one, since a reader looks for `+`, not `op_add`.
 * - All text is the source's own docstrings and comments. An example there is checked as a page's is.
 */

import { describeStd } from 'istalang/documentation';
import type { Section } from '../page-list.ts';
import { readerText } from '../page-text.ts';
import { typePages } from './type-pages.ts';

/** A page no file holds, as Markdown. */
export interface GeneratedPage {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly body: string;
}

type DescribedModule = ReturnType<typeof describeStd>[number];
type Declaration = DescribedModule['declarations'][number];

/** A declaration, and the slug of the one page showing it. */
interface Placed extends Declaration {
  readonly page: string;
}

const modulesFolder = 'std';
const typesFolder = 'std/types';
const operatorPrefix = 'op_';

function generatedPages(): readonly GeneratedPage[] {
  const modules = describeStd();
  const placed = placedDeclarations(modules);
  return [
    ...typePages.map(({ slug, title, description, types }) => ({
      slug: `${typesFolder}/${slug}`,
      title,
      description,
      body: typesText(types, shownOn(`${typesFolder}/${slug}`, placed), true),
    })),
    ...modules.map((module) => modulePage(module, placed)),
  ];
}

/** Every declaration the std offers, once, with its page (banner). */
function placedDeclarations(modules: readonly DescribedModule[]): readonly Placed[] {
  const publicPaths = new Set(modules.map(({ path }) => path));
  const byIdentity = new Map(
    modules.flatMap(({ path, declarations }) =>
      declarations.map((each) => {
        const home = publicPaths.has(each.declaredIn) ? each.declaredIn : path;
        return [
          `${each.declaredIn} ${each.name} ${each.head}`,
          { ...each, page: pageOf(each, home) },
        ] as const;
      }),
    ),
  );
  return [...byIdentity.values()];
}

function pageOf({ kind, name, belongsTo }: Declaration, module: string): string {
  const type = kind === 'type' ? name : belongsTo;
  const page = typePages.find(({ types }) => type !== undefined && types.includes(type));
  return page === undefined ? slugOfModule(module) : `${typesFolder}/${page.slug}`;
}

/** `/std/json` has its page at `/std/json/`. */
const slugOfModule = (path: string) => path.slice(1);

const shownOn = (page: string, placed: readonly Placed[]) =>
  placed.filter((each) => each.page === page);

function modulePage(module: DescribedModule, placed: readonly Placed[]): GeneratedPage {
  const slug = slugOfModule(module.path);
  const name = slug.slice(modulesFolder.length + 1);
  const shown = shownOn(slug, placed);
  const { summary, rest } = introduced(module);
  const types = shown.filter(({ kind }) => kind === 'type').map((each) => each.name);
  const others = shown.filter(
    ({ kind, belongsTo }) =>
      kind !== 'type' && !(belongsTo !== undefined && types.includes(belongsTo)),
  );
  const functions = others.filter(({ kind }) => kind === 'function');
  return {
    slug,
    title: name,
    description: summary,
    body: joined([
      rest,
      name === 'prelude'
        ? 'Every file sees these names without importing them.'
        : code(`from '${module.path}' import * as ${name}`),
      constantsText(others.filter(({ kind }) => kind === 'constant')),
      functions.length === 0 ? '' : `## Functions\n\n${functionsText(functions, 'h3')}`,
      typesText(types, shown, false),
      elsewhereText(module, placed),
    ]),
  };
}

/** A text's first sentence, over as many lines as it takes. */
const firstSentence = /^(?<sentence>[^\n]+?(?:\n[^\n]+?)*?\.)(?=\s|$)/u;

/** A module's docstring as its page's description, the first sentence, and what follows it. */
function introduced({ path, doc }: DescribedModule): { summary: string; rest: string } {
  if (doc === undefined) {
    return { summary: `What ${path} offers.`, rest: '' };
  }
  const text = doc.trim();
  const first = firstSentence.exec(text)?.groups?.sentence;
  return first === undefined
    ? { summary: `What ${path} offers.`, rest: docText(text, path) }
    : {
        summary: first.replaceAll(/\s+/gu, ' ').replaceAll('`', ''),
        rest: docText(text.slice(first.length).trim(), path),
      };
}

/** Each of `types` with its own declaration, then its functions among `shown`. */
function typesText(
  types: readonly string[],
  shown: readonly Placed[],
  isWholePage: boolean,
): string {
  return joined(
    types.map((type) => {
      const own = shown.filter(({ kind, name }) => kind === 'type' && name === type);
      const functions = shown.filter(({ belongsTo }) => belongsTo === type);
      // The one type of a page is its title already.
      return types.length === 1 && isWholePage
        ? joined([...own.map(declarationText), functionsText(functions, 'h2')])
        : joined([`## ${type}`, ...own.map(declarationText), functionsText(functions, 'h3')]);
    }),
  );
}

const headings = { h2: '##', h3: '###' } as const;

/** `functions` by name, the operators last, and the other names some go by in one line. */
function functionsText(functions: readonly Placed[], level: keyof typeof headings): string {
  const heading = headings[level];
  const named = functions.filter(({ aliasFor }) => aliasFor === undefined);
  const isOperator = ({ name }: Placed) => name.startsWith(operatorPrefix);
  const byName = Map.groupBy(
    named.filter((each) => !isOperator(each)),
    ({ name }) => name,
  );
  const operators = named.filter(isOperator);
  const aliases = new Map(
    functions.flatMap(({ name, aliasFor }) => (aliasFor === undefined ? [] : [[name, aliasFor]])),
  );
  return joined([
    ...[...byName].map(([name, overloads]) =>
      joined([`${heading} ${name}`, overloadsText(overloads)]),
    ),
    operators.length === 0 ? '' : joined([`${heading} Operators`, overloadsText(operators)]),
    aliases.size === 0
      ? ''
      : `**Other names:** ${[...aliases].map(([name, original]) => `\`${name}\` for \`${original}\``).join(', ')}. \`ista fmt\` writes the original.`,
  ]);
}

/** Neighbouring overloads with nothing said between them read as one block of code. */
function overloadsText(overloads: readonly Placed[]): string {
  const blocks: { readonly heads: string[]; doc: string | undefined; declaredIn: string }[] = [];
  for (const { head, doc, declaredIn } of overloads) {
    const last = blocks.at(-1);
    if (doc === undefined && last !== undefined && last.doc === undefined) {
      last.heads.push(head);
    } else {
      blocks.push({ heads: [head], doc, declaredIn });
    }
  }
  return joined(
    blocks.map(({ heads, doc, declaredIn }) =>
      joined([code(heads.join('\n')), docText(doc, declaredIn)]),
    ),
  );
}

function constantsText(constants: readonly Placed[]): string {
  return constants.length === 0 ? '' : joined(['## Constants', ...constants.map(declarationText)]);
}

const declarationText = ({ head, doc, declaredIn }: Placed) =>
  joined([code(head), docText(doc, declaredIn)]);

/** What `module` adds to types shown on other pages, each linking there. */
function elsewhereText({ path, declarations }: DescribedModule, placed: readonly Placed[]): string {
  const page = slugOfModule(path);
  const elsewhere = placed.filter(
    (each) =>
      each.page !== page &&
      each.declaredIn === path &&
      declarations.some(({ name, head }) => name === each.name && head === each.head),
  );
  const byType = Map.groupBy(elsewhere, ({ kind, name, belongsTo }) =>
    kind === 'type' ? name : (belongsTo ?? name),
  );
  if (byType.size === 0) {
    return '';
  }
  const lines = [...byType].map(([type, each]) => {
    const names = new Set(
      each
        .filter(({ kind, name }) => kind === 'function' && !name.startsWith(operatorPrefix))
        .map(({ name }) => `\`${name}\``),
    );
    const listed = names.size === 0 ? '' : `: ${[...names].join(', ')}`;
    return `- [${type}](/${each[0]?.page ?? page}/)${listed}`;
  });
  return `## On built-in types\n\n${lines.join('\n')}`;
}

/** A docstring as page text; its examples stand alone, with no setup. */
const docText = (doc: string | undefined, module: string) =>
  doc === undefined
    ? ''
    : readerText(doc, {
        page: module,
        readProgram: () => {
          throw new Error(`${module}: a docstring quotes no program of the site.`);
        },
      });

const code = (text: string) => `\`\`\`ista\n${text}\n\`\`\``;

const joined = (parts: readonly string[]) => parts.filter((part) => part !== '').join('\n\n');

/** Every page of the std, generated once: describing the std checks it whole. */
export const stdPages = generatedPages();

/** The sidebar's sections of the std's pages: the types, then the modules by name. */
export const stdSections: readonly Section[] = [
  {
    label: 'Built-in types',
    folder: typesFolder,
    kind: 'Standard library',
    collapsed: true,
    pages: pagesIn(typesFolder),
  },
  {
    label: 'Standard modules',
    folder: modulesFolder,
    kind: 'Standard library',
    collapsed: true,
    pages: pagesIn(modulesFolder).toSorted(),
  },
];

function pagesIn(folder: string): readonly string[] {
  return stdPages
    .map(({ slug }) => slug)
    .filter((slug) => slug.slice(0, slug.lastIndexOf('/')) === folder)
    .map((slug) => slug.slice(folder.length + 1));
}
