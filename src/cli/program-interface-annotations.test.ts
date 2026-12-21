/**
 * `ista build --interface` writes the annotations of the structs and enums whose schemas it writes
 * (§5.5, §17.3), so a host-side tool reads a row type's `@PrimaryKey` beside its schema: by
 * declaration, its own and its fields', a field by its JSON key, a skipped one by its name.
 */

import { describe, expect, it } from 'vitest';
import { built } from './program-interface.test-kit.ts';

const rows = `from '/std/json' import JsonName, JsonSkip

struct PrimaryKey

struct Column { name: String }

struct References<T>

struct Table { name: String }

struct User:
  @PrimaryKey
  id: Int

@Table{"posts"}
struct Post:
  @PrimaryKey
  id: Int

  @Column{"author_id"}
  @References<User>
  @JsonName{"author"}
  authorId: Int

  title: String

  @JsonSkip
  @Column{"never"}
  cache: Int = 0

fn latest() -> Post: Post{id: 1, authorId: 2, title: "t"}
`;

const named = (name: string, ...types: object[]) => ({
  kind: 'named',
  name: `/pkg/main.${name}`,
  arguments: types,
});
const ref = (name: string) => ({ $ref: `#/$defs/~1pkg~1main.${name}` });

describe('annotations in an interface', () => {
  it("writes a declaration's and its fields' annotations, and those of types its annotations name", async () => {
    const written = await built({ 'main.ista': rows }, '--start', 'latest');
    expect(written).toMatchObject({
      externs: [],
      constants: {},
      annotations: {
        '/pkg/main.Post': {
          declaration: [{ type: named('Table'), schema: ref('Table'), value: { name: 'posts' } }],
          fields: {
            id: [{ type: named('PrimaryKey'), value: {} }],
            author: [
              { type: named('Column'), value: { name: 'author_id' } },
              {
                type: named('References', named('User')),
                schema: ref('References<~1pkg~1main.User>'),
                value: {},
              },
              { value: { name: 'author' } },
            ],
          },
          skipped: { cache: [{}, { type: named('Column'), value: { name: 'never' } }] },
        },
        // Named only through an annotation's type argument, its schema and annotations written too.
        '/pkg/main.User': { declaration: [], fields: { id: [{}] }, skipped: {} },
      },
      types: { write: { '/pkg/main.User': {} } },
    });
    expect(written).not.toHaveProperty(['annotations', '/pkg/main.Column']);
  });

  it("writes the annotations of an annotation's own fields, to a fixpoint", async () => {
    const files = {
      'main.ista': `struct Doc { text: String }

struct Column:
  @Doc{"the column's name"}
  name: String

struct Row:
  @Column{"row_id"}
  id: Int

fn row() -> Row: Row{id: 1}
`,
    };
    expect(await built(files, '--start', 'row')).toMatchObject({
      annotations: {
        '/pkg/main.Row': { fields: { id: [{ value: { name: 'row_id' } }] } },
        '/pkg/main.Column': { fields: { name: [{ value: { text: "the column's name" } }] } },
      },
    });
  });

  it("writes an enum declaration's and its variants' fields' annotations, and a generic declaration's naming its parameter", async () => {
    const files = {
      'main.ista': `struct Note { text: String }

struct Tag<T>

@Tag<T>
struct Box<T>:
  value: T

@Note{"decision"}
enum Decision:
  Approved
  Rejected(
    @Note{"who"}
    by: String,
  )

fn decide() -> Decision: Decision.Approved
fn boxed() -> Box<Int>: Box{value: 1}
`,
    };
    const written = await built(files, '--start', 'decide', '--start', 'boxed');
    expect(written).toMatchObject({
      annotations: {
        '/pkg/main.Decision': {
          declaration: [{ type: named('Note'), value: { text: 'decision' } }],
          // biome-ignore lint/style/useNamingConvention: a variant's name, as declared.
          variants: { Rejected: { fields: { by: [{ value: { text: 'who' } }] }, skipped: {} } },
        },
        '/pkg/main.Box': {
          declaration: [{ type: named('Tag', { kind: 'parameter', name: 'T' }), value: {} }],
          fields: {},
          skipped: {},
        },
      },
    });
    expect(written).not.toHaveProperty([
      'annotations',
      '/pkg/main.Decision',
      'variants',
      'Approved',
    ]);
  });

  it('writes a function in a field annotation as its start key, and refuses one no start lists', async () => {
    const files = {
      'main.ista': `struct Check { run: fn(Int) -> Bool }

struct Row:
  @Check{run: positive}
  id: Int

fn positive(n: Int) -> Bool: n > 0
fn row() -> Row: Row{id: 1}
`,
    };
    expect(await built(files, '--start', 'row', '--start', 'positive')).toMatchObject({
      annotations: {
        '/pkg/main.Row': { fields: { id: [{ value: { run: '/pkg/main.positive(Int)' } }] } },
      },
    });
    expect(await built(files, '--start', 'row')).toEqual({
      code: 1,
      err: 'ista: /pkg/main:4:3: a function in this annotation is no start of this build.\n',
    });
  });

  it('keeps a skipped field apart from a crossing field whose key is its name', async () => {
    const files = {
      'main.ista': `from '/std/json' import JsonName, JsonSkip

struct Note { text: String }

struct Row:
  @Note{"skipped"}
  @JsonSkip
  @JsonName{"other"}
  cache: Int = 0

  @Note{"crossing"}
  @JsonName{"cache"}
  size: Int

fn row() -> Row: Row{size: 1}
`,
    };
    expect(await built(files, '--start', 'row')).toMatchObject({
      annotations: {
        '/pkg/main.Row': {
          fields: { cache: [{ value: { text: 'crossing' } }, { value: { name: 'cache' } }] },
          skipped: {
            cache: [{ value: { text: 'skipped' } }, {}, { value: { name: 'other' } }],
          },
        },
      },
    });
  });

  it('writes the annotations of types a start only reads, and of type arguments', async () => {
    const files = {
      'main.ista': `struct Note { text: String }

struct Inner:
  @Note{"inner"}
  id: Int

struct Box<T>:
  @Note{"boxed"}
  value: T

fn take(box: Box<Inner>) -> Int: box.value.id
`,
    };
    expect(await built(files, '--start', 'take')).toMatchObject({
      annotations: {
        '/pkg/main.Box': { fields: { value: [{ value: { text: 'boxed' } }] } },
        '/pkg/main.Inner': { fields: { id: [{ value: { text: 'inner' } }] } },
      },
    });
  });

  it("refuses a function in a struct declaration's annotation no start lists", async () => {
    const files = {
      'main.ista': `struct Check { run: fn(Int) -> Bool }

@Check{run: positive}
struct Row:
  id: Int

fn positive(n: Int) -> Bool: n > 0
fn row() -> Row: Row{id: 1}
`,
    };
    expect(await built(files, '--start', 'row', '--start', 'positive')).toMatchObject({
      annotations: {
        '/pkg/main.Row': { declaration: [{ value: { run: '/pkg/main.positive(Int)' } }] },
      },
    });
    expect(await built(files, '--start', 'row')).toEqual({
      code: 1,
      err: 'ista: /pkg/main:3:1: a function in this annotation is no start of this build.\n',
    });
  });

  it("writes a held extern's types' annotations, and no extern's no start reaches", async () => {
    const program = `struct Note { text: String }

struct Balance:
  @Note{"owner"}
  owner: String

struct Table<T> { rows: Array<T> }

extern balances: Table<Balance>
`;
    const unreached = await built({ 'main.ista': program });
    expect(unreached).toMatchObject({ externs: [] });
    expect(unreached).toHaveProperty('types', { read: {}, write: {} });
    expect(unreached).toHaveProperty('annotations', {});
    const reached = `${program}\nfn rows() -> Table<Balance>: balances\n`;
    expect(await built({ 'main.ista': reached }, '--start', 'rows')).toMatchObject({
      externs: [{ key: '/pkg/main.balances' }],
      annotations: { '/pkg/main.Balance': { fields: { owner: [{ value: { text: 'owner' } }] } } },
    });
  });
});
