/** What the language section says, one idea per part of programs/landing/ideas.ista. */

import type { Idea } from './language-ideas.tsx';

export const ideas: readonly Idea[] = [
  {
    part: 'shape',
    glyph: ': Int',
    title: 'Shaped like Python, strictly typed',
    body: 'Indentation and # comments. Parameters and fields have types, and the rest is worked out.',
    from: {
      python: 'The same shape, with every type checked before anything runs.',
      typescript: 'Strict mode always on, no any, and no braces around blocks.',
    },
  },
  {
    part: 'values',
    glyph: 'clone',
    title: 'Values never alias',
    body: 'Two names never share one array. A copy you mean to change is written clone, and & lets a function change yours.',
    from: {
      python: 'Changing b never changes a, whatever b was assigned from.',
      typescript: 'As if objects were compared and copied by what they hold.',
    },
  },
  {
    part: 'shared',
    glyph: '->',
    title: 'Sharing is visible',
    body: 'When several parts must see one thing change, declare it shared. Every use says so with ->.',
    from: {
      python: "A Python object's usual behaviour, asked for by name.",
      typescript: 'Like a class instance, marked wherever it is read.',
    },
  },
  {
    part: 'expressions',
    glyph: 'if :',
    title: 'Everything gives a value',
    body: 'if, match, select and a { } block all give one, and a function returns its last.',
    from: {
      python: 'Like x if c else y, for every kind of branch.',
      typescript: 'No nested ternaries, and no functions called on the spot.',
    },
  },
  {
    part: 'errors',
    glyph: '?',
    title: 'Errors are returned',
    body: 'A call that can fail returns a Result. ? passes a failure up, and ignoring one is an error.',
    from: {
      python: 'Failure is in the signature, in place of raise and except.',
      typescript: 'A caller always sees that a call can fail, and can’t forget it.',
    },
  },
  {
    part: 'enums',
    glyph: 'match',
    title: 'No case left out',
    body: 'A variant carries its own data, and a match must handle every one.',
    from: {
      python: 'Like match, with a missing case refused.',
      typescript: 'A discriminated union with the exhaustiveness check built in.',
    },
  },
  {
    part: 'traits',
    glyph: 'trait',
    title: 'Traits without ceremony',
    body: 'A type meets a trait by having its functions. There is nothing to declare or inherit.',
    from: {
      python: 'Like typing.Protocol, checked everywhere.',
      typescript: 'Structural, as interfaces are, for functions beside a type too.',
    },
  },
  {
    part: 'concurrency',
    glyph: 'async',
    title: 'Call it, and it runs',
    body: 'An async call starts at once and runs alongside you. Await it when you need what it gives.',
    from: {
      python: 'No create_task and no gather.',
      typescript: 'Like a promise, but durable, and stopped when nobody holds it.',
    },
  },
  {
    part: 'lifetimes',
    glyph: 'hold',
    title: 'Cleanup follows blocks',
    body: 'When a block ends, what only it holds goes: calls stop, timers cancel, unread messages are taken back.',
    from: {
      python: 'A with block around everything, without writing one.',
      typescript: 'Like using and AbortController, for every timer and call.',
    },
  },
];
