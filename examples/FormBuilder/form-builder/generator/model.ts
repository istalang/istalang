// The model: one node per path, collected from the form's nodes before anything is emitted.

import type { ReadNode, ValidatedDef, ValidatedForm } from './document.ts';
import { camel, FIELD_TYPES, isExpr, lit, litFloat, pascal } from './istalang-text.ts';

export type MNode =
  | {
      k: 'field';
      type: string;
      literals?: string[];
      local: boolean;
      w: Writers;
      canon?: string;
      /** Whether a writer requires an answer always; else the field's type is optional. */
      required: boolean;
    }
  | { k: 'group'; fields: Map<string, MNode> }
  | { k: 'list'; row: MNode | null; w: Writers }
  | {
      k: 'variant';
      tag: string;
      cases: Map<string, MNode & { k: 'group' }>;
      w: Writers;
      tagWritten: boolean;
    }
  | { k: 'mount'; type: string; w: Writers }
  | { k: 'dynamic'; w: Writers };
export interface Writers {
  all: number;
  hideable: number;
}
const writers = (): Writers => ({ all: 0, hideable: 0 });
const group = (): MNode & { k: 'group' } => ({ k: 'group', fields: new Map() });
/** collect's passes: the structural nodes', then the fields'. */
type Phase = 'struct' | 'fields';

/** A model node is wrapped in Hidden when every writer of it can be hidden by a `when`. */
export const isHidden = (n: MNode) => 'w' in n && n.w.all > 0 && n.w.all === n.w.hideable;

export class Unit {
  model = group();
  name: string;
  def: ValidatedDef;
  doc: ValidatedForm;
  constructor(name: string, def: ValidatedDef, doc: ValidatedForm) {
    this.name = name;
    this.def = def;
    this.doc = doc;
  }
  get isForm() {
    return this.name === this.doc.id;
  }
}

/** What a path reaches: a model node and its canonical path, rooted at `data`. */
export interface Bound {
  readonly node: MNode;
  readonly canon: string;
}

/** Where a path walk ends, and the variant whose tag the path names, if it names one. */
export type Reached<At extends Bound> = At & { readonly tagOf?: MNode & { k: 'variant' } };

/** How a path walk takes each step: into a group's field, or onto a variant's tag. */
export interface PathSteps<At extends Bound> {
  field(at: At, group: MNode & { k: 'group' }, name: string, canon: string, last: boolean): At;
  tag(at: At, variant: MNode & { k: 'variant' }, canon: string): At;
}

/**
 * Walks `path` of unit `unit` from `data` or the variable it starts with, through groups; a
 * variant is entered only by its variable, so from outside a path may name only its tag, last.
 */
export function walkPath<At extends Bound>(
  unit: string,
  path: string,
  data: At,
  env: ReadonlyMap<string, At>,
  steps: PathSteps<At>,
): Reached<At> {
  const [head, ...fields] = path.split('.');
  let at = head === 'data' ? data : env.get(head!);
  if (at === undefined) throw new Error(`${unit}: unbound variable "${head}" in path "${path}"`);
  for (const [i, name] of fields.entries()) {
    const canon = `${at.canon}.${name}`;
    const last = i === fields.length - 1;
    const node: MNode = at.node;
    if (node.k === 'variant') {
      if (name === node.tag && last) return { ...steps.tag(at, node, canon), tagOf: node };
      throw new Error(
        `${unit}: "${path}" reaches into variant fields from outside; use its variable`,
      );
    }
    if (node.k !== 'group') throw new Error(`${unit}: "${path}" goes through a ${node.k}`);
    at = steps.field(at, node, name, canon, last);
  }
  return at;
}

/** Resolves a path to the model node it names, creating groups (and, via `make`, the last node). */
function resolve(
  u: Unit,
  path: string,
  env: ReadonlyMap<string, Bound>,
  make?: () => MNode,
): Reached<Bound> {
  return walkPath(u.name, path, { node: u.model, canon: 'data' }, env, {
    field: (_, parent, name, canon, last) => {
      let node = parent.fields.get(name);
      if (node === undefined) {
        if (last && make === undefined) throw new Error(`${u.name}: nothing writes "${path}"`);
        node = last && make !== undefined ? make() : group();
        parent.fields.set(name, node);
      }
      return { node, canon };
    },
    tag: (_, variant, canon) => ({ node: variant, canon }),
  });
}

/**
 * Pass 1: build the model. Structural nodes first, so a field writing a variant's tag finds the
 * variant; the fields pass, in document order, notes where each path is first mentioned, which
 * the model's order then follows.
 */
export function collect(u: Unit, doc: ValidatedForm) {
  const order = new Map<string, number>();
  const find = (
    phase: Phase,
    path: string,
    env: ReadonlyMap<string, Bound>,
    make?: () => MNode,
  ) => {
    const r = resolve(u, path, env, make);
    if (phase === 'fields') noteOrder(order, r.canon);
    return r;
  };
  const walk = (n: ReadNode, env: ReadonlyMap<string, Bound>, hideable: boolean, phase: Phase) => {
    const h = hideable || !!n.when;
    switch (n.node) {
      case 'layout':
        for (const c of n.children ?? []) walk(c, env, h, phase);
        return;
      case 'field': {
        if (phase !== 'fields' || !n.path) return;
        const asLit = n.type === 'number' ? litFloat : lit;
        const items: string[] | undefined = n.options?.items?.map((it: any) => asLit(it.value));
        const snapshot = n.store === 'snapshot';
        const r = find(phase, n.path, env, () => ({
          k: 'field',
          type: '',
          local: false,
          w: writers(),
          required: false,
        }));
        if (r.tagOf) {
          r.tagOf.tagWritten = true; // the variant owns its tag; this field writes it
          return;
        }
        const f = r.node;
        if (f.k !== 'field') throw new Error(`${u.name}: "${n.path}" is a ${f.k}, not a field`);
        f.type = f.type || (snapshot ? n.options.rowType : FIELD_TYPES[n.type]);
        if (items && !snapshot)
          f.literals = f.literals ? f.literals.filter((x) => items.includes(x)) : items; // writers intersect
        if (n.store === 'none') f.local = true;
        f.canon = r.canon;
        if (presenceOf(constraintsOf(n, u.def.types?.[r.canon]).required) === 'always')
          f.required = true;
        f.w.all++;
        if (h) f.w.hideable++;
        return;
      }
      case 'repeat': {
        // The structural pass makes the list; the fields pass finds it.
        const make = (): MNode => ({ k: 'list', row: null, w: writers() });
        const { node: list, canon } = find(
          phase,
          n.path,
          env,
          phase === 'struct' ? make : undefined,
        );
        if (list.k !== 'list') throw new Error(`${u.name}: "${n.path}" is not a repeat`);
        if (phase === 'struct') {
          list.w.all++;
          if (h) list.w.hideable++;
        }
        // The row: a group, a single field (an item whose path is the variable), or a mounted form.
        const item = n.item as ReadNode;
        if (!list.row) {
          const single = item.node === 'field' && item.path === n.as;
          const mount = item.node === 'ref' && item.path === n.as;
          list.row = single
            ? { k: 'field', type: '', local: false, w: writers(), required: false }
            : mount
              ? mountNode(item, doc)
              : group();
        }
        const inner = new Map(env).set(n.as, { node: list.row, canon });
        if (list.row.k !== 'mount') walk(item, inner, false, phase);
        return;
      }
      case 'variant': {
        // The structural pass makes the variant and its cases; the fields pass finds them.
        const make = (): MNode => ({
          k: 'variant',
          tag: n.tag,
          cases: new Map(),
          w: writers(),
          tagWritten: false,
        });
        const { node: v, canon } = find(phase, n.path, env, phase === 'struct' ? make : undefined);
        if (v.k !== 'variant') throw new Error(`${u.name}: "${n.path}" is not a variant`);
        if (phase === 'struct') {
          v.w.all++;
          if (h) v.w.hideable++;
          for (const id of Object.keys(n.cases)) if (!v.cases.has(id)) v.cases.set(id, group());
        }
        for (const [id, c] of Object.entries<any>(n.cases))
          walk(
            c.body,
            new Map(env).set(n.as, { node: v.cases.get(id)!, canon: `${canon}.${id}` }),
            false,
            phase,
          );
        return;
      }
      case 'ref': {
        const make = (): MNode => (n.schema ? { k: 'dynamic', w: writers() } : mountNode(n, doc));
        const m = find(phase, n.path, env, phase === 'struct' ? make : undefined).node;
        if (phase !== 'struct') return;
        if (!('w' in m)) throw new Error(`${u.name}: "${n.path}" is not a mount`);
        m.w.all++;
        if (h) m.w.hideable++;
        return;
      }
    }
  };
  walk(u.def.root, new Map(), false, 'struct');
  walk(u.def.root, new Map(), false, 'fields');
  sortModel(u.model, 'data', order);
}

/**
 * A node's constraints: its own over those its path's `types` entry declares, since validation is
 * the union and the node's own word on a shared key wins.
 */
export function constraintsOf(n: ReadNode, declared: any): Record<string, any> {
  const fromTypes =
    declared && typeof declared === 'object' && 'type' in declared
      ? Object.fromEntries(Object.entries(declared).filter(([k]) => k !== 'type'))
      : {};
  return { ...fromTypes, ...(n.constraints ?? {}) };
}

/**
 * What a field's `required` says of its presence: absent or `true`, an answer always; `false`,
 * optional; an expression, optional and required while the expression holds (a check).
 */
export type Presence = 'always' | 'optional' | { readonly when: string };

export function presenceOf(required: unknown): Presence {
  if (required === undefined || required === true) return 'always';
  return isExpr(required) ? { when: required.expr } : 'optional';
}

/** Notes `canon` and each path it goes through, if not yet noted, in the order first met. */
function noteOrder(order: Map<string, number>, canon: string) {
  const segs = canon.split('.');
  for (let i = 2; i <= segs.length; i++) {
    const p = segs.slice(0, i).join('.');
    if (!order.has(p)) order.set(p, order.size);
  }
}
function sortModel(n: MNode, canon: string, order: Map<string, number>) {
  if (n.k === 'group') {
    const entries = [...n.fields].sort(
      ([a], [b]) => (order.get(`${canon}.${a}`) ?? 1e9) - (order.get(`${canon}.${b}`) ?? 1e9),
    );
    n.fields = new Map(entries);
    for (const [k, f] of n.fields) sortModel(f, `${canon}.${k}`, order);
  } else if (n.k === 'list' && n.row) sortModel(n.row, canon, order);
  else if (n.k === 'variant') for (const [id, g] of n.cases) sortModel(g, `${canon}.${id}`, order);
}

function mountNode(n: ReadNode, doc: ValidatedForm): MNode {
  const ref: string = n.form;
  if (ref.startsWith('#')) {
    const d = ref.slice(1);
    if (!doc.defs?.[d]) throw new Error(`unknown def ${ref}`);
    return { k: 'mount', type: `Group<${pascal(d)}Model>`, w: writers() };
  }
  const alias = catalogAlias(ref);
  return { k: 'mount', type: `Group<${alias}.Model>`, w: writers() };
}
export const catalogAlias = (ref: string) =>
  camel(ref.replace(/^catalog:/u, '').replace(/@.*$/u, ''));
// A catalog form's major version is part of its module's name: `catalog:contact-card@^1` is
// `./catalog/contact-card-v1`, as a path segment holds no `@` or `^`.
export const catalogPath = (ref: string) =>
  './catalog/' + ref.replace(/^catalog:/u, '').replace(/@\^?(\d+)$/u, '-v$1');
