/**
 * Field and parameter defaults (§5.2, §6.1), each form a default takes, in each kind of host, left
 * out or given (docs/work/language-coverage/design.md §4): defaults escaped where they met generics,
 * async entries, other defaults and the calls they make (research/bug-history.md, P8). The oracle
 * is the spec's own: a default left out gives what giving its value explicitly gives, so every cell
 * reads its kind's value as made.
 *
 * - A default is the value's making itself, an earlier field or parameter's default, a lambda
 *   called in place, or a call to a function making it.
 * - A host is a plain struct or function, a generic one, an async function, or one whose default
 *   is filled by another's default: a struct field defaulting to a struct with its own defaults, a
 *   parameter defaulting to a call taking its default.
 * - A value given is passed by name (§6.1), so it can skip an earlier default.
 */

import { capitalized, type GeneratedRun, type RunBody } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import { holderHelpers, type Kind, kinds } from '../holding.ts';

/** What a cell's own declarations are named after, unique among the grid's cells. */
type Named = (name: string) => string;

/** A default's form: its expression, and what it needs declared before or beside it. */
interface Form {
  readonly expression: (kind: Kind, named: Named) => string;
  /** A field or parameter declared before the defaulted one, which the expression reads. */
  readonly earlier?: (kind: Kind) => string;
  readonly declarations?: (kind: Kind, named: Named) => readonly string[];
}

const forms = {
  direct: { expression: (kind) => kind.make },
  derived: { expression: () => 'base', earlier: (kind) => `base: ${kind.type} = ${kind.make}` },
  lambda: { expression: (kind) => `(fn(): ${kind.make})()` },
  call: {
    expression: (_kind, named) => `${named('made')}()`,
    declarations: (kind, named) => [`fn ${named('made')}() -> ${kind.type}: ${kind.make}`],
  },
} satisfies Record<string, Form>;

/** Where a default stands, in a host: the run reading the defaulted value, given or left out. */
interface Site {
  readonly reading: (at: Defaulting) => RunBody;
}

/** What a site builds its run of. */
interface Defaulting {
  readonly kind: Kind;
  readonly host: Host;
  /** The defaulted member's declaration, after any earlier one its form reads, alike as a field
   *  and as a parameter (`name: T = default`). */
  readonly members: readonly string[];
  /** The value given by name, or nothing where the default is left out. */
  readonly given: string | undefined;
  readonly named: Named;
}

const hosts = ['plain', 'generic', 'async', 'nested'] as const;

type Host = (typeof hosts)[number];

const fields: Site = {
  reading: ({ kind, host, members, given, named }) => {
    const struct = named('Defaulted');
    const generic = host === 'generic';
    const declared = `struct ${struct}${generic ? '<U>' : ''} { ${[
      ...(generic ? ['tag: U'] : []),
      ...members,
    ].join(', ')} }`;
    const built = `${struct}{${[...(generic ? ['tag: 0'] : []), ...(given === undefined ? [] : [`value: ${given}`])].join(', ')}}`;
    if (host === 'nested') {
      const outer = named('Outer');
      return {
        body: [`const got = ${outer}{}.inner.value`, kind.read('got')],
        declarations: [declared, `struct ${outer} { inner: ${struct} = ${built} }`],
      };
    }
    if (host === 'async') {
      return {
        body: [`const got = await ${named('built')}()`, kind.read('got')],
        declarations: [
          declared,
          `ista async fn ${named('built')}() -> ${kind.type}: ${built}.value`,
        ],
      };
    }
    return { body: [`const got = ${built}.value`, kind.read('got')], declarations: [declared] };
  },
};

const parameters: Site = {
  reading: ({ kind, host, members, given, named }) => {
    const generic = host === 'generic';
    const head = host === 'async' ? 'ista async fn' : 'fn';
    const taking = named('taking');
    // A function value given back needs its word (§6.1); the member it is given back as is `value`.
    const word = kind.returnedAs === undefined ? '' : `${kind.returnedAs} `;
    const worded = members.map((member) =>
      member.startsWith('value:') ? `${word}${member}` : member,
    );
    const parameterList = [...(generic ? ['tag: U'] : []), ...worded];
    const declared = `${head} ${taking}${generic ? '<U>' : ''}(${parameterList.join(', ')}) -> ${kind.type}: value`;
    const argumentList = [
      ...(generic ? ['0'] : []),
      ...(given === undefined ? [] : [`value: ${given}`]),
    ];
    const call = `${host === 'async' ? 'await ' : ''}${taking}(${argumentList.join(', ')})`;
    if (host === 'nested') {
      const outer = named('outer');
      return {
        body: [`const got = ${outer}()`, kind.read('got')],
        declarations: [
          declared,
          `fn ${outer}(${word}value: ${kind.type} = ${call}) -> ${kind.type}: value`,
        ],
      };
    }
    return { body: [`const got = ${call}`, kind.read('got')], declarations: [declared] };
  },
};

const sites = { field: fields, parameter: parameters } satisfies Record<string, Site>;

type Dimension = 'kind' | 'site' | 'form' | 'host' | 'given';

export const grid: Grid<Dimension> = {
  name: 'defaults',
  dimensions: {
    kind: Object.keys(kinds),
    site: Object.keys(sites),
    form: Object.keys(forms),
    host: [...hosts],
    given: ['omitted', 'explicit'],
  },
  cell: (row, id) => cellOf(row, id),
};

function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const kind: Kind = kinds[row.kind as keyof typeof kinds];
  const form: Form = forms[row.form as keyof typeof forms];
  const named: Named = (name) => `${name}${capitalized(String(id))}`;
  const members = [
    ...(form.earlier === undefined ? [] : [form.earlier(kind)]),
    `value: ${kind.type} = ${form.expression(kind, named)}`,
  ];
  const site: Site = sites[row.site as keyof typeof sites];
  const { body, declarations = [] } = site.reading({
    kind,
    host: row.host as Host,
    members,
    given: row.given === 'explicit' ? kind.make : undefined,
    named,
  });
  return {
    declarations: [
      ...holderHelpers,
      ...(kind.declarations ?? []),
      ...(form.declarations?.(kind, named) ?? []),
      ...declarations,
    ],
    body,
    type: 'String',
    mark: 'ista',
    expected: { outcome: JSON.stringify(kind.shows) },
  };
}
