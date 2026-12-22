/**
 * The docs' written pages: the sections of the sidebar in order, and each one's pages in order.
 *
 * A section is a folder of `src/content/docs/`, and a page its file there, so a slug says where a page
 * is. The build refuses a page missing from this list, and an entry with no page
 * (pages-loader.ts). The standard library's pages are generated, and list themselves (std/).
 *
 * A page's title is its own front-matter's, never repeated here.
 */

/** A section, but for its pages. */
export interface SectionHead {
  readonly label: string;
  /** Its folder, which its pages' slugs start with. */
  readonly folder: string;
  /** What reading one of its pages is: the word shown above its title. */
  readonly kind: string;
  /** Whether the sidebar shows it closed until a page of it is open: a long list to look things up in. */
  readonly collapsed?: boolean;
}

export interface Section extends SectionHead {
  readonly pages: readonly string[];
}

export const writtenSections = [
  {
    label: 'Start',
    folder: 'start',
    kind: 'Start here',
    pages: ['what-is-istalang', 'why-istalang', 'install', 'coding-agents', 'quickstart', 'tour'],
  },
  {
    label: 'Tutorials',
    folder: 'tutorials',
    kind: 'Tutorial',
    pages: ['approval', 'payment', 'agent', 'interactive-form'],
  },
  {
    label: 'Concepts',
    folder: 'concepts',
    kind: 'Concept',
    pages: [
      'awaits-and-commits',
      'durable-and-live',
      'values-and-handles',
      'lifetimes',
      'errors-and-panics',
      'instances-and-messages',
      'host',
      'versions',
      'types',
      'processes-and-views',
      'reactive-state',
    ],
  },
  {
    label: 'Coming from',
    folder: 'coming-from',
    kind: 'Coming from',
    pages: ['python', 'typescript', 'kotlin', 'rust', 'workflow-engines'],
  },
  {
    label: 'How-to',
    folder: 'how-to',
    kind: 'How-to',
    collapsed: true,
    pages: [
      'deadlines',
      'reminders',
      'deliver-events',
      'retry',
      'parallel',
      'cancel',
      'idempotent-calls',
      'schedule',
      'call-an-api',
      'json',
      'validate',
      'money',
      'node-host',
      'browser',
      'own-store',
      'limit-code',
      'deploy',
      'fix-frozen',
      'observe',
      'test-time',
      'mock',
      'test-crashes',
      'share-code',
    ],
  },
  {
    label: 'Reference',
    folder: 'reference',
    kind: 'Reference',
    collapsed: true,
    pages: [
      'files-and-names',
      'literals',
      'indented-values',
      'built-in-types',
      'unions-and-optionals',
      'type-aliases',
      'structs-and-tuples',
      'enums',
      'shared-structs',
      'variables-and-constants',
      'references',
      'functions',
      'context-parameters',
      'methods',
      'overloads',
      'closures',
      'trailing-lambdas',
      'generics',
      'traits',
      'built-in-traits',
      'type-conditions',
      'computed-types',
      'marks',
      'operators',
      'blocks-and-loops',
      'comprehensions',
      'patterns',
      'errors',
      'awaiting',
      'futures',
      'slots-and-inboxes',
      'select',
      'disposal',
      'annotations',
      'modules',
      'packages',
      'programs',
      'externs',
      'testing',
      'glossary',
    ],
  },
  {
    label: 'Tools',
    folder: 'tools',
    kind: 'Tools',
    pages: ['cli', 'editors', 'runtime-api', 'tooling-api', 'compiler-errors'],
  },
] as const satisfies readonly Section[];

/**
 * The sections whose pages are generated (std/std-pages.ts), which stand after the reference, whose
 * subjects they hold the functions of. Naming one never describes the std, which takes seconds.
 */
export const stdSections = {
  types: {
    label: 'Built-in types',
    folder: 'std/types',
    kind: 'Standard library',
    collapsed: true,
  },
  modules: {
    label: 'Standard modules',
    folder: 'std',
    kind: 'Standard library',
    collapsed: true,
  },
} as const satisfies Record<string, SectionHead>;
