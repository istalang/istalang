/**
 * Field and parameter defaults (§5.2, §6.1), each form a default takes, in each kind of host, left
 * out or given (docs/work/language-coverage/design.md §4): defaults escaped where they met generics,
 * async entries, other defaults and the calls they make (research/bug-history.md, P8). The oracle
 * is the spec's own: a default left out gives what giving its value explicitly gives, so every cell
 * reads its kind's value as made.
 *
 * - A default is the value's making itself, an earlier field or parameter's default, a lambda
 *   called in place, or a call to a function making it.
 * - A site spells its defaulted member, its declaration and the read of its value; a host builds
 *   its run of those alone: a plain one, a generic one, one in async code, or one whose default is
 *   filled by another's default, so every host holds at every site.
 * - A value given is passed by name (§6.1), so it can skip an earlier default.
 */

import { capitalized, type GeneratedRun, type RunBody } from '../generated.ts';
import type { Grid, Row } from '../grids.ts';
import { holderHelpers, type Kind, kinds, returnedWord } from '../holding.ts';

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

/** A declaration a site makes: its name, members, type parameters, and the head of a function. */
interface Declaring {
  readonly name: string;
  readonly kind: Kind;
  readonly members: readonly string[];
  readonly typeParameters: string;
  readonly head: string;
}

/** Where a default stands: a struct's field or a function's parameter. */
interface Site {
  /** `name` as this site's declarations are named. */
  readonly spelled: (name: string) => string;
  /** The member `value` of `kind`, defaulting to `expression`. */
  readonly defaulted: (kind: Kind, expression: string) => string;
  readonly declared: (declaring: Declaring) => string;
  /** The value of `value` read from `name`, given `given` (`member: value` each), after `awaiting`. */
  readonly made: (name: string, given: readonly string[], awaiting: string) => string;
}

const sites = {
  field: {
    spelled: capitalized,
    defaulted: (kind, expression) => `value: ${kind.type} = ${expression}`,
    declared: ({ name, members, typeParameters }) =>
      `struct ${name}${typeParameters} { ${members.join(', ')} }`,
    made: (name, given) => `${name}{${given.join(', ')}}.value`,
  },
  // A function value given back needs its word (§6.1), and `value` is given back.
  parameter: {
    spelled: (name) => name,
    defaulted: (kind, expression) => `${returnedWord(kind)}value: ${kind.type} = ${expression}`,
    declared: ({ name, kind, members, typeParameters, head }) =>
      `${head} ${name}${typeParameters}(${members.join(', ')}) -> ${kind.type}: value`,
    made: (name, given, awaiting) => `${awaiting}${name}(${given.join(', ')})`,
  },
} satisfies Record<string, Site>;

/** What a host builds its run of: the site, the members, the values given by name. */
interface Defaulting {
  readonly site: Site;
  readonly kind: Kind;
  /** The defaulted member, after any earlier one its form reads. */
  readonly members: readonly string[];
  /** `value: <given>`, or nothing where the default is left out. */
  readonly given: readonly string[];
  readonly named: Named;
}

/** A run reading `made` as `kind`, beside `declarations`. */
const reading = (kind: Kind, made: string, declarations: readonly string[]): RunBody => ({
  body: [`const got = ${made}`, kind.read('got')],
  declarations,
});

/** A plain declaration of the defaulted members, named `defaulted`. */
const plainly = ({ site, kind, members, named }: Defaulting, head = 'fn') => {
  const name = site.spelled(named('defaulted'));
  return { name, declaration: site.declared({ name, kind, members, typeParameters: '', head }) };
};

const hosts = {
  plain: (at) => {
    const { name, declaration } = plainly(at);
    return reading(at.kind, at.site.made(name, at.given, ''), [declaration]);
  },
  generic: ({ site, kind, members, given, named }) => {
    const name = site.spelled(named('defaulted'));
    const declaration = site.declared({
      name,
      kind,
      members: ['tag: U', ...members],
      typeParameters: '<U>',
      head: 'fn',
    });
    return reading(kind, site.made(name, ['tag: 0', ...given], ''), [declaration]);
  },
  async: (at) => {
    const { name, declaration } = plainly(at, 'ista async fn');
    const built = at.named('built');
    return reading(at.kind, `await ${built}()`, [
      declaration,
      `ista async fn ${built}() -> ${at.kind.type}: ${at.site.made(name, at.given, 'await ')}`,
    ]);
  },
  nested: (at) => {
    const { site, kind, named } = at;
    const { name, declaration } = plainly(at);
    const outer = site.spelled(named('outer'));
    const outerDeclaration = site.declared({
      name: outer,
      kind,
      members: [site.defaulted(kind, site.made(name, at.given, ''))],
      typeParameters: '',
      head: 'fn',
    });
    return reading(kind, site.made(outer, [], ''), [declaration, outerDeclaration]);
  },
} satisfies Record<string, (at: Defaulting) => RunBody>;

type Dimension = 'kind' | 'site' | 'form' | 'host' | 'given';

export const grid: Grid<Dimension> = {
  name: 'defaults',
  dimensions: {
    // A default may be filled in unmarked code, so a kind only ista code makes has none here.
    kind: Object.keys(kinds).filter((name) => !(kinds[name as keyof typeof kinds] as Kind).ista),
    site: Object.keys(sites),
    form: Object.keys(forms),
    host: Object.keys(hosts),
    given: ['omitted', 'explicit'],
  },
  cell: (row, id) => cellOf(row, id),
};

function cellOf(row: Row<Dimension>, id: number): Omit<GeneratedRun, 'name'> {
  const kind: Kind = kinds[row.kind as keyof typeof kinds];
  const form: Form = forms[row.form as keyof typeof forms];
  const site: Site = sites[row.site as keyof typeof sites];
  const named: Named = (name) => `${name}${id}`;
  const { body, declarations = [] } = hosts[row.host as keyof typeof hosts]({
    site,
    kind,
    members: [
      ...(form.earlier === undefined ? [] : [form.earlier(kind)]),
      site.defaulted(kind, form.expression(kind, named)),
    ],
    given: row.given === 'explicit' ? [`value: ${kind.make}`] : [],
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
