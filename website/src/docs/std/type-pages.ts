/**
 * The std's pages for the types every program holds: a reader looks up what they have in hand, so
 * each gathers its types' functions from whichever module declares them, and their modules' pages
 * link there. Types not named here stand on their module's page.
 */

interface TypePage {
  /** Its file name under `std/types/`. */
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  /** The types it holds, in order. */
  readonly types: readonly string[];
}

export const typePages: readonly TypePage[] = [
  {
    slug: 'string',
    title: 'String',
    description:
      'Every function of String: searching, slicing, splitting, replacing and formatting.',
    types: ['String'],
  },
  {
    slug: 'array',
    title: 'Array',
    description: 'Every function of Array: reading, adding, finding, mapping, sorting and slicing.',
    types: ['Array'],
  },
  {
    slug: 'map',
    title: 'Map',
    description:
      'Every function of Map: reading, writing and removing entries, and grouping items.',
    types: ['Map'],
  },
  {
    slug: 'range',
    title: 'Range',
    description: 'Ranges of integers, such as 0..10, and what slices take.',
    types: ['Range', 'RangeEnd'],
  },
  {
    slug: 'numbers',
    title: 'Int and Float',
    description:
      'Every function of Int and Float: arithmetic, comparing, rounding, parsing and converting.',
    types: ['Int', 'Float'],
  },
  {
    slug: 'optional',
    title: 'Optional',
    description: 'What a value that may be none, written T?, offers.',
    types: ['Optional'],
  },
  {
    slug: 'result',
    title: 'Result and Error',
    description: 'What a call that can fail returns, and what it says of the failure.',
    types: ['Result', 'Error'],
  },
  {
    slug: 'future',
    title: 'Future and Resolver',
    description: 'What an async call gives, and what decides it.',
    types: ['Future', 'Awaitable', 'Resolver'],
  },
  {
    slug: 'slot',
    title: 'Slot',
    description: 'A place for one value, which one part of a program fills and another waits for.',
    types: ['Slot'],
  },
  {
    slug: 'shared',
    title: 'Shared and WeakRef',
    description: 'A value several holders change together, and a reference that holds nothing.',
    types: ['Shared', 'WeakRef'],
  },
  {
    slug: 'instance',
    title: 'Instance and Caller',
    description: 'A program running on its own, started with spawn, and who called it.',
    types: ['Instance', 'Caller'],
  },
];
