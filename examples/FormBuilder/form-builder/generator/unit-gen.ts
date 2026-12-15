// Emits one unit, the form or a local def: its model's types and its view, node by node.

import type { AnyNode, FormDocument } from './document.ts';
import { type Access, Emitter, type Scope, type Uses } from './emitter.ts';
import {
  camel,
  declType,
  FIELD_TYPES,
  indent,
  isExpr,
  istaString,
  lit,
  litFloat,
  MODEL_TYPES,
  pascal,
} from './istalang-text.ts';
import { catalogAlias, isHidden, type MNode, type Unit } from './model.ts';
import { WIDGETS } from './widgets.ts';

/** Emits one unit: the form or a local def. */
export class UnitGen {
  u: Unit;
  doc: FormDocument;
  uses: Uses;
  emit: Emitter;
  constructor(u: Unit, doc: FormDocument, uses: Uses) {
    this.u = u;
    this.doc = doc;
    this.uses = uses;
    this.emit = new Emitter(u, doc, uses);
  }

  get P() {
    return pascal(this.u.name);
  }

  // ── the model ──

  /** A field node's value type: its path's declared type, its writers' literals, or its own. */
  fieldType(n: MNode & { k: 'field' }): string {
    const declared = n.canon === undefined ? undefined : this.u.def.types?.[n.canon];
    const t = declared ? declType(declared) : n.literals?.length ? n.literals.join(' | ') : n.type;
    if (MODEL_TYPES.has(t)) this.uses.name(t);
    return t;
  }

  /** The Istalang type of a model node; `aliases` gives a name to row and case types. */
  modelType(n: MNode, canon: string, aliases: string[] = []): string {
    const wrap = (t: string) => {
      let x = t;
      if (n.k === 'field' && n.local) x = `${this.uses.name('Local')}<${x}>`;
      return isHidden(n) ? `${this.uses.name('Hidden')}<${x}>` : x;
    };
    switch (n.k) {
      case 'field':
        return wrap(`${this.uses.name('Field')}<${this.fieldType(n)}>`);
      case 'group':
        return `Group<${this.structType(n, canon, aliases)}>`;
      case 'list': {
        const rowName = this.rowName(canon);
        const rowType =
          n.row!.k === 'group'
            ? `Group<${this.structType(n.row!, canon, aliases)}>`
            : this.modelType(n.row!, canon, aliases);
        aliases.push(`type ${rowName} = ${rowType}`);
        return wrap(`${this.uses.name('List')}<${rowName}>`);
      }
      case 'variant': {
        const name = this.named(canon, 'Cases');
        const cases = [...n.cases]
          .map(([id, g]) => `${id}: Group<${this.structType(g, `${canon}.${id}`, aliases)}>`)
          .join(', ');
        aliases.push(`type ${name} = { ${cases} }`);
        return wrap(`${this.uses.name('Variant')}<${name}>`);
      }
      case 'mount':
        return wrap(n.type);
      case 'dynamic':
        return wrap(this.uses.name('Dynamic'));
    }
  }
  structType(g: MNode & { k: 'group' }, canon: string, aliases: string[]): string {
    return `{ ${[...g.fields].map(([k, f]) => `${k}: ${this.modelType(f, `${canon}.${k}`, aliases)}`).join(', ')} }`;
  }
  rowName(canon: string): string {
    return this.named(canon, 'Row');
  }
  /** The name of a type generated for the node at `canon`: the unit's, then its path's. */
  named(canon: string, suffix: string): string {
    return `${this.P}${pascal(canon.replace(/^data\./u, ''))}${suffix}`;
  }

  /** Resolves a view path to the model, as an Istalang expression for its handle. */
  access(path: string, env: Map<string, Access>, root: string): Access {
    const segs = path.split('.');
    let cur: Access;
    if (segs[0] === 'data') cur = { node: this.u.model, expr: root, canon: 'data' };
    else {
      const a = env.get(segs[0]!);
      if (!a) throw new Error(`unbound ${segs[0]}`);
      cur = a;
    }
    for (let i = 1; i < segs.length; i++) {
      const s = segs[i]!;
      const node = cur.node;
      if (node.k === 'variant')
        return { node, expr: `${this.unhidden(node, cur.expr)}.tag`, canon: `${cur.canon}.${s}` };
      if (node.k !== 'group') throw new Error(`bad path ${path}`);
      const next = node.fields.get(s)!;
      // a group reached through a variable is a Group value (.fields); the root is the model struct itself
      const base = cur.expr === root ? `${root}.${s}` : `${cur.expr}.fields.${s}`;
      cur = { node: next, expr: base, canon: `${cur.canon}.${s}` };
    }
    return cur;
  }

  /** The node a Hidden wraps, or the node itself. */
  unhidden(node: MNode, expr: string): string {
    return isHidden(node) ? `${expr}.node` : expr;
  }

  // ── nodes ──
  view(
    n: AnyNode,
    sc: Scope,
    env: Map<string, Access>,
    root: string,
    rowKeys: string[],
    parentWidget?: string,
  ): string {
    if (n.node === 'ref' && !n.schema) {
      const { node, expr } = this.access(n.path, env, root);
      return this.mount(
        n,
        sc,
        rowKeys,
        `${this.unhidden(node, expr)}.fields`,
        isHidden(node) ? `${expr}.shown` : undefined,
      );
    }
    const key = this.emit.key(rowKeys);
    switch (n.node) {
      case 'layout': {
        const children = (n.children ?? []).map(
          (c: AnyNode) => `fn(at): ${this.view(c, sc, env, root, rowKeys, n.widget)}`,
        );
        return this.emit.built('LayoutView', [
          ...this.emit.common(sc, n, key, parentWidget),
          ['widget', this.emit.widget(sc, n.widget, n.ui)],
          ['label', n.label === undefined ? undefined : this.emit.prop(sc, n.label)],
          ['checks', this.emit.list(this.emit.checks(sc, n, 'rules'))],
          ['children', this.emit.list(children)],
        ]);
      }
      case 'field': {
        const target = n.path ? this.access(n.path, env, root) : undefined;
        const node = target?.node;
        // A field writing a variant's tag holds the tag, which the variant's own hiding covers.
        const writesTag = node?.k === 'variant';
        let field = target && (writesTag ? target.expr : this.unhidden(node!, target.expr));
        if (field && node?.k === 'field' && node.local) field += '.node';
        const valueType = this.fieldValueType(n, node);
        const defaultLit = valueType === 'Float' ? litFloat : lit;
        return this.emit.built('FieldView', [
          ...this.emit.common(sc, n, key, parentWidget),
          ['field', field],
          ['hide', node && !writesTag && isHidden(node) ? `${target!.expr}.shown` : undefined],
          ['widget', this.emit.widget(sc, n.widget, n.ui)],
          ['kind', `${this.uses.name('ValueKind')}.${pascal(n.type)}`],
          ['label', this.emit.prop(sc, n.label)],
          ['help', n.help === undefined ? undefined : this.emit.prop(sc, n.help)],
          ['value', n.computed === undefined ? undefined : this.emit.close(sc, n.computed)],
          [
            'default',
            n.default === undefined ? undefined : this.emit.prop(sc, n.default, defaultLit),
          ],
          ['checks', this.emit.list(this.emit.checks(sc, n, 'field', target?.canon))],
          ['options', n.options ? this.options(sc, n, valueType) : undefined],
        ]);
      }
      case 'repeat': {
        const { node, expr, canon } = this.access(n.path, env, root);
        const l = node as MNode & { k: 'list' };
        const depth = rowKeys.length + 1;
        const rowVar = `row${depth}`;
        const r = `r${depth}`;
        const item: AnyNode = n.item;
        const rowKeysIn = [...rowKeys, rowVar];
        let itemFn: string;
        if (l.row!.k === 'mount') {
          itemFn = `fn(${r}, ${rowVar}, at): ${this.mount(item, sc, rowKeysIn, `${r}.fields`)}`;
        } else if (l.row!.k === 'field') {
          const inner: Scope = { lazy: new Map(sc.lazy).set(n.as, `${r}.scope()`) };
          const innerEnv = new Map(env).set(n.as, { node: l.row!, expr: r, canon });
          itemFn = `fn(${r}, ${rowVar}, at): ${this.view(item, inner, innerEnv, root, rowKeysIn, n.widget)}`;
        } else {
          const innerEnv = new Map(env).set(n.as, { node: l.row!, expr: r, canon });
          const body = this.view(item, sc, innerEnv, root, rowKeysIn, n.widget);
          itemFn = `fn(${r}, ${rowVar}, at): {\n  const ${n.as} = ${r}.scope()\n  ${indent(body, 2)}\n}`;
        }
        const editable = n.editableCount !== false && n.computed === undefined;
        const rows = n.computed === undefined ? n.default : { expr: n.computed };
        return this.emit.built('RepeatView', [
          ...this.emit.common(sc, n, key, parentWidget),
          ['list', this.unhidden(l, expr)],
          ['hide', isHidden(l) ? `${expr}.shown` : undefined],
          ['widget', this.emit.widget(sc, n.widget, n.ui)],
          ['label', n.label === undefined ? undefined : this.emit.prop(sc, n.label)],
          ['checks', this.emit.list(this.emit.checks(sc, n, editable ? 'items' : 'rules'))],
          ['canAdd', String(editable)],
          ['rows', rows === undefined ? undefined : this.emit.prop(sc, rows)],
          ['computedRows', n.computed === undefined ? undefined : 'true'],
          ['rowKey', n.rowKey ? this.emit.close(sc, n.rowKey, n.as) : undefined],
          [
            'recomputeUntil',
            n.recomputeUntil
              ? `${this.uses.name('Recompute')}.${pascal(n.recomputeUntil)}`
              : undefined,
          ],
          ['item', itemFn],
        ]);
      }
      case 'variant': {
        const { node, expr, canon } = this.access(n.path, env, root);
        const v = node as MNode & { k: 'variant' };
        const vexpr = this.unhidden(v, expr);
        const cases = Object.entries<any>(n.cases).map(([id, c]) => {
          const caseGroup = v.cases.get(id)!;
          const caseExpr = `${vexpr}.cases.${id}`;
          const innerEnv = new Map(env).set(n.as, {
            node: caseGroup,
            expr: caseExpr,
            canon: `${canon}.${id}`,
          });
          const body = this.view(c.body, sc, innerEnv, root, rowKeys, n.widget);
          this.uses.name('CaseView');
          return `${id}: CaseView{label: ${this.emit.prop(sc, c.label)}, body: fn(at): {\n  const ${n.as} = ${caseExpr}.scope()\n  ${indent(body, 2)}\n}}`;
        });
        // The variant's own picker answers its tag, unless a default, a computed tag or a field does.
        const picker = n.default === undefined && n.computed === undefined && !v.tagWritten;
        const checks = [
          ...(picker ? ['checks.answered()'] : []),
          ...this.emit.checks(sc, n, 'rules'),
        ];
        if (checks.length) this.uses.checks = true;
        return this.emit.built('VariantView', [
          ...this.emit.common(sc, n, key, parentWidget),
          ['variant', vexpr],
          ['hide', isHidden(v) ? `${expr}.shown` : undefined],
          ['widget', this.emit.widget(sc, n.widget, n.ui)],
          ['label', n.label === undefined ? undefined : this.emit.prop(sc, n.label)],
          ['checks', this.emit.list(checks)],
          ['default', n.default === undefined ? undefined : this.emit.prop(sc, n.default)],
          ['tag', n.computed === undefined ? undefined : this.emit.close(sc, n.computed)],
          ['cases', `struct{\n  ${cases.map((c) => indent(c, 2)).join(',\n  ')},\n}`],
        ]);
      }
      case 'ref': {
        const { node, expr } = this.access(n.path, env, root);
        return this.emit.built('DynamicView', [
          ...this.emit.common(sc, n, key, parentWidget),
          ['value', this.unhidden(node, expr)],
          ['hide', isHidden(node) ? `${expr}.shown` : undefined],
          ['label', n.label === undefined ? undefined : this.emit.prop(sc, n.label)],
          ['schema', this.emit.close(sc, n.schema)],
        ]);
      }
    }
    throw new Error(`unknown node ${n.node}`);
  }

  /**
   * A mounted form: its own view, built at the mount's place with its own scope. Its params are
   * read as its expressions read them, so they track what the mount's expressions read.
   */
  mount(n: AnyNode, sc: Scope, rowKeys: string[], model: string, hide?: string): string {
    const key = this.emit.key(rowKeys);
    const ref: string = n.form;
    const local = ref.startsWith('#');
    const prefix = local ? camel(ref.slice(1)) : catalogAlias(ref);
    if (!local) this.uses.catalogs.add(ref);
    const declared = local ? (this.doc.defs![ref.slice(1)]!.params ?? {}) : {};
    const paramsType = local ? `${pascal(ref.slice(1))}Params` : `${prefix}.Params`;
    const ctxType = local ? `${pascal(ref.slice(1))}Ctx` : `${prefix}.Ctx`;
    const params = Object.entries<any>(n.params ?? {})
      .map(([k, v]) => `${k}: ${isExpr(v) ? `(${v.expr})` : lit(v)}`)
      .join(', ');
    const paramsVal =
      local && Object.keys(declared).length === 0 && !params
        ? paramsType
        : `${paramsType}{${params}}`;
    const viewFn = local ? `${prefix}View` : `${prefix}.view`;
    const at =
      n.when || hide
        ? `at.within(${n.when ? this.emit.close(sc, n.when) : 'none'}, ${hide ?? 'none'})`
        : 'at';
    return `${viewFn}(${at}, ${model}, ${ctxType}{user: ctx.user, paramsFrom: ${this.emit.close(sc, paramsVal)}}, ${key})`;
  }

  options(sc: Scope, n: AnyNode, valueType: string): string {
    const o = n.options;
    if (o.items) {
      const itemLit = valueType === 'Float' ? litFloat : lit;
      this.uses.name('Item');
      const items = o.items.map(
        (it: any) => `Item{value: ${itemLit(it.value)}, label: ${this.emit.prop(sc, it.label)}}`,
      );
      return `${this.uses.name('Options')}.Items(${this.emit.list(items) ?? '[]'})`;
    }
    const snapshot = n.store === 'snapshot';
    const choice = `${this.uses.name('Choice')}{value: ${snapshot ? 'row' : `(${o.value})`}, label: (${o.label})}`;
    const rows = `[for row in ${o.from}: ${choice}]`;
    const resolve = this.emit.close(sc, o.resolve);
    this.uses.name('Options');
    if ((WIDGETS[n.widget]!.provides ?? []).includes('search')) {
      // The widget adds ctx.search, the typed text `from` takes.
      const widened = 'const ctx = struct{search, params: ctx.params, user: ctx.user}';
      return `Options.Search(from: ${this.emit.close(sc, rows, 'search', [widened])}, resolve: ${resolve})`;
    }
    return `Options.Rows(from: ${this.emit.close(sc, rows)}, resolve: ${resolve})`;
  }

  fieldValueType(n: AnyNode, node?: MNode): string {
    if (node?.k === 'variant') return [...node.cases.keys()].map(istaString).join(' | ');
    if (node?.k === 'field') return this.fieldType(node);
    if (n.store === 'snapshot') return n.options.rowType;
    return FIELD_TYPES[n.type]!;
  }
}
