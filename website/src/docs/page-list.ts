/**
 * The docs' pages, in the order that teaches the language: the sidebar's, `llms.txt`'s, and
 * the way from page to page.
 *
 * - The order goes breadth first: the whole before its parts, and what a page rests on before it. So
 *   the sections go from the idea (start, concepts, tutorials) to the language, then to single tasks
 *   and to what is only looked up, and so do the groups of a section and the pages of a group. A new
 *   page goes where a reader of all those before it is ready for it, never at the end by default.
 * - A section is a folder of `src/content/docs/`, and a page its file there, so a slug says where a
 *   page is. A group is only a heading in the sidebar.
 * - The build refuses a page missing from this list, and an entry with no page (pages-loader.ts),
 *   among them the standard library's, which are generated (std/).
 *
 * A page's title is its own front-matter's, never repeated here.
 */

/** Pages of a section under a heading of their own. */
export interface PageGroup {
  readonly label: string;
  readonly pages: readonly string[];
}

export interface Section {
  readonly label: string;
  /** Its folder, which its pages' slugs start with. */
  readonly folder: string;
  /** What reading one of its pages is: the word shown above its title. */
  readonly kind: string;
  /** Whether the sidebar shows it closed until a page of it is open: a long list to look things up in. */
  readonly collapsed?: boolean;
  /** Whether its pages are read in order, so each leads to the one after it (next-pages.ts). */
  readonly inOrder?: boolean;
  readonly pages: readonly (string | PageGroup)[];
}

/** The folders of the generated pages: a type's, and a module's at the path its import writes. */
export const stdFolders = { types: 'std/types', modules: 'std' } as const;

export const sections: readonly Section[] = [
  {
    label: 'Start',
    folder: 'start',
    kind: 'Start here',
    inOrder: true,
    pages: ['what-is-ista', 'why-ista', 'install', 'quickstart', 'tour', 'coding-agents'],
  },
  {
    label: 'Concepts',
    folder: 'concepts',
    kind: 'Concept',
    inOrder: true,
    pages: [
      {
        label: 'How a program runs',
        pages: [
          'overview',
          'host',
          'durable-and-live',
          'awaits-and-commits',
          'instances-and-messages',
          'errors-and-panics',
          'versions',
        ],
      },
      { label: 'Values, types and lifetimes', pages: ['values-and-handles', 'types', 'lifetimes'] },
    ],
  },
  {
    label: 'Tutorials',
    folder: 'tutorials',
    kind: 'Tutorial',
    inOrder: true,
    pages: ['approval', 'payment', 'agent', 'interactive-form'],
  },
  {
    label: 'Language reference',
    folder: 'reference',
    kind: 'Reference',
    inOrder: true,
    collapsed: true,
    pages: [
      {
        label: 'Basics',
        pages: [
          'files-and-names',
          'variables-and-constants',
          'built-in-types',
          'numbers',
          'text',
          'operators',
          'functions',
          'blocks-and-conditions',
          'arrays',
          'maps',
          'ranges',
          'loops',
          'comprehensions',
          'modules',
          'dates-and-times',
        ],
      },
      {
        label: 'Your own data',
        pages: [
          'structs',
          'methods',
          'enums',
          'patterns',
          'tuples',
          'destructuring',
          'anonymous-structs',
          'indented-values',
        ],
      },
      { label: 'Missing values and failures', pages: ['optionals', 'errors'] },
      {
        label: 'Unions and narrowing',
        pages: ['unions', 'literal-types', 'narrowing', 'type-aliases', 'type-inference'],
      },
      {
        label: 'Functions as values',
        pages: [
          'closures',
          'trailing-lambdas',
          'overloads',
          'context-parameters',
          'transient-variables',
        ],
      },
      {
        label: 'Changing and sharing',
        pages: ['copies', 'references', 'parameter-words', 'shared-structs'],
      },
      {
        label: 'Durable code',
        pages: [
          'programs',
          'marks',
          'awaiting',
          'instances',
          'sendable-values',
          'externs',
          'json-values',
          'jobs',
          'futures',
          'inboxes',
          'slots',
          'select',
        ],
      },
      {
        label: 'Cleaning up',
        pages: ['disposal', 'cleanup', 'disposable-types', 'weak-references'],
      },
      {
        label: 'Testing and packages',
        pages: ['testing', 'mocks', 'testing-instances', 'packages', 'package-copies'],
      },
      {
        label: 'Generic code',
        pages: [
          'generics',
          'type-conditions',
          'traits',
          'any-types',
          'associated-types',
          'operator-functions',
          'built-in-traits',
          'variance',
          'member-parameters',
        ],
      },
      {
        label: 'Structs of any shape',
        pages: ['shapes', 'field-keys', 'mapped-types', 'field-loops'],
      },
      { label: 'Types from types', pages: ['type-matches', 'packs', 'type-operators'] },
      {
        label: 'For library authors',
        pages: ['mark-parameters', 'awaitables', 'annotations', 'own-messages'],
      },
      'glossary',
    ],
  },
  {
    label: 'How-to',
    folder: 'how-to',
    kind: 'How-to',
    collapsed: true,
    pages: [
      { label: 'Waiting', pages: ['deliver-events', 'deadlines', 'reminders', 'schedule'] },
      {
        label: 'Outside calls',
        pages: ['call-an-api', 'retry', 'idempotent-calls', 'parallel', 'cancel'],
      },
      { label: 'Data', pages: ['json', 'validate', 'money'] },
      { label: 'Testing', pages: ['test-time', 'mock', 'test-crashes'] },
      { label: 'Hosting', pages: ['node-host', 'own-store', 'limit-code'] },
      { label: 'In the browser', pages: ['browser', 'reactive-state'] },
      { label: 'In production', pages: ['observe', 'deploy', 'fix-frozen', 'share-code'] },
    ],
  },
  {
    label: 'Built-in types',
    folder: stdFolders.types,
    kind: 'Standard library',
    collapsed: true,
    pages: [
      { label: 'Values', pages: ['numbers', 'string', 'optional', 'result'] },
      { label: 'Collections', pages: ['array', 'map', 'range'] },
      { label: 'Waiting and sharing', pages: ['future', 'slot', 'shared', 'instance'] },
    ],
  },
  {
    label: 'Standard modules',
    folder: stdFolders.modules,
    kind: 'Standard library',
    collapsed: true,
    pages: [
      'prelude',
      {
        label: 'Text, numbers and data',
        pages: ['strings', 'regex', 'math', 'decimal', 'collections', 'json', 'random', 'crypto'],
      },
      {
        label: 'Durable code',
        pages: ['runtime', 'time', 'futures', 'inbox', 'fanout', 'rpc', 'lifetimes', 'log'],
      },
      { label: 'Screens', pages: ['reactives'] },
      { label: 'Projects', pages: ['testing', 'package'] },
    ],
  },
  {
    label: 'Tools',
    folder: 'tools',
    kind: 'Tools',
    pages: ['cli', 'compiler-errors', 'editors', 'runtime-api', 'tooling-api'],
  },
];
