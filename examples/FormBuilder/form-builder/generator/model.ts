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

/** A model node is wrapped in Hidden when every writer of it can be hidden by a `when`. */
export const isHidden = (n: MNode) => 'w' in n && n.w.all > 0 && n.w.all === n.w.hideable;

interface Bound {
  node: MNode;
  canon: string;
} // what a variable is bound to; its canonical path

export class Unit {
  model = group();
  keyCount = 0;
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

/** Resolves a path to the model node it names, creating groups (and, via `make`, the last node). */
function resolve(
  u: Unit,
  path: string,
  env: Map<string, Bound>,
  make?: () => MNode,
): { node: MNode; canon: string; parentVariant?: MNode & { k: 'variant' } } {
  const segs = path.split('.');
  let node: MNode, canon: string;
  if (segs[0] === 'data') {
    node = u.model;
    canon = 'data';
  } else {
    const b = env.get(segs[0]!);
    if (!b) throw new Error(`${u.name}: unbound variable "${segs[0]}" in path "${path}"`);
    node = b.node;
    canon = b.canon;
  }
  for (let i = 1; i < segs.length; i++) {
    const s = segs[i]!,
      last = i === segs.length - 1;
    canon += '.' + s;
    if (node.k === 'variant') {
      if (s === node.tag && last) return { node, canon, parentVariant: node };
      throw new Error(
        `${u.name}: "${path}" reaches into variant fields from outside; use its variable`,
      );
    }
    if (node.k !== 'group') throw new Error(`${u.name}: "${path}" goes through a ${node.k}`);
    let next = node.fields.get(s);
    if (next === undefined) {
      if (last && make === undefined) throw new Error(`${u.name}: nothing writes "${path}"`);
      next = last && make !== undefined ? make() : group();
      node.fields.set(s, next);
    }
    node = next;
  }
  return { node, canon };
}

/** Pass 1: build the model. Structural nodes first, so a field writing a variant's tag finds the variant. */
export function collect(u: Unit, doc: ValidatedForm) {
  const walk = (
    n: ReadNode,
    env: Map<string, Bound>,
    hideable: boolean,
    phase: 'struct' | 'fields',
  ) => {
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
        const r = resolve(u, n.path, env, () => ({
          k: 'field',
          type: '',
          local: false,
          w: writers(),
          required: false,
        }));
        if (r.parentVariant) {
          r.parentVariant.tagWritten = true; // the variant owns its tag; this field writes it
          return;
        }
        const f = r.node;
        if (f.k !== 'field') throw new Error(`${u.name}: "${n.path}" is a ${f.k}, not a field`);
        const base = snapshot ? n.options.rowType : FIELD_TYPES[n.type];
        if (snapshot && !n.options?.rowType)
          throw new Error(`${u.name}: "${n.path}" stores a snapshot but has no rowType`);
        f.type = f.type || base;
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
        const { node: list, canon } = resolve(
          u,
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
        const { node: v, canon } = resolve(u, n.path, env, phase === 'struct' ? make : undefined);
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
        if (phase !== 'struct') return;
        const r = resolve(u, n.path, env, () =>
          n.schema ? { k: 'dynamic', w: writers() } : mountNode(n, doc),
        );
        const m = r.node;
        if (!('w' in m)) throw new Error(`${u.name}: "${n.path}" is not a mount`);
        m.w.all++;
        if (h) m.w.hideable++;
        return;
      }
    }
  };
  walk(u.def.root, new Map(), false, 'struct');
  walk(u.def.root, new Map(), false, 'fields');
  sortModel(u.model, 'data', documentOrder(u.def.root));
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

/** Every path in the order the schema first mentions it, so the model follows the schema. */
function documentOrder(root: ReadNode): Map<string, number> {
  const order = new Map<string, number>();
  const note = (canon: string) => {
    const segs = canon.split('.');
    for (let i = 2; i <= segs.length; i++) {
      const p = segs.slice(0, i).join('.');
      if (!order.has(p)) order.set(p, order.size);
    }
  };
  const canonOf = (path: string, env: Map<string, string>) => {
    const segs = path.split('.');
    return [segs[0] === 'data' ? 'data' : (env.get(segs[0]!) ?? segs[0]), ...segs.slice(1)].join(
      '.',
    );
  };
  const walk = (n: ReadNode, env: Map<string, string>) => {
    const c = n.path ? canonOf(n.path, env) : undefined;
    if (c) note(c);
    if (n.node === 'layout') for (const ch of n.children ?? []) walk(ch, env);
    if (n.node === 'repeat') walk(n.item, new Map(env).set(n.as, c!));
    if (n.node === 'variant')
      for (const [id, cs] of Object.entries<any>(n.cases))
        walk(cs.body, new Map(env).set(n.as, `${c}.${id}`));
  };
  walk(root, new Map());
  return order;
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
