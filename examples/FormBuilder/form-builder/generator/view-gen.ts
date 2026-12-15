// Emits one unit's view, the form's or a local def's, node by node, over the model types
// (model-types.ts) its fields hold.

import type { ReadNode, ValidatedForm } from './document.ts';
import { type Access, Emitter, type Scope, type Uses } from './emitter.ts';
import {
  camel,
  FIELD_TYPES,
  indent,
  isExpr,
  istaString,
  lit,
  litFloat,
  pascal,
} from './istalang-text.ts';
import { catalogAlias, isHidden, type MNode, type Reached, type Unit, walkPath } from './model.ts';
import type { ModelTypes } from './model-types.ts';
import { WIDGETS } from './widgets.ts';

/** Whether a value type is a Float, optional or not: its literals are written with a `.0`. */
const isFloat = (valueType: string) => valueType === 'Float' || valueType === 'Float?';

/** Emits one unit's view: the form's or a local def's. */
export class ViewGen {
  u: Unit;
  doc: ValidatedForm;
  uses: Uses;
  types: ModelTypes;
  emit: Emitter;
  constructor(u: Unit, doc: ValidatedForm, uses: Uses, types: ModelTypes) {
    this.u = u;
    this.doc = doc;
    this.uses = uses;
    this.types = types;
    this.emit = new Emitter(u, doc, uses);
  }

  /** Resolves a view path to the model, as an Istalang expression for its handle. */
  access(path: string, env: ReadonlyMap<string, Access>, root: string): Reached<Access> {
    const data = { node: this.u.model, expr: root, canon: 'data' };
    return walkPath<Access>(this.u.name, path, data, env, {
      // A group reached through a variable is a Group value (.fields); the root is the model struct itself.
      field: (at, group, name, canon) => ({
        node: group.fields.get(name)!,
        expr: at.expr === root ? `${root}.${name}` : `${at.expr}.fields.${name}`,
        canon,
      }),
      tag: (at, variant, canon) => ({
        node: variant,
        expr: `${this.unhidden(variant, at.expr)}.tag`,
        canon,
      }),
    });
  }

  /** The node a Hidden wraps, or the node itself. */
  unhidden(node: MNode, expr: string): string {
    return isHidden(node) ? `${expr}.node` : expr;
  }

  // ── nodes ──
  view(
    n: ReadNode,
    sc: Scope,
    env: ReadonlyMap<string, Access>,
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
        const children = (n.children ?? []).map((c: ReadNode) =>
          this.view(c, sc, env, root, rowKeys, n.widget),
        );
        return this.emit.node('LayoutView', [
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
        const writesTag = target?.tagOf !== undefined;
        let field = target && (writesTag ? target.expr : this.unhidden(node!, target.expr));
        if (field && node?.k === 'field' && node.local) field += '.node';
        const valueType = this.fieldValueType(n, target);
        const defaultLit = isFloat(valueType) ? litFloat : lit;
        return this.emit.node('FieldView', [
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
        const item: ReadNode = n.item;
        const rowKeysIn = [...rowKeys, rowVar];
        let itemFn: string;
        if (l.row!.k === 'mount') {
          itemFn = `fn(${r}, ${rowVar}): ${this.mount(item, sc, rowKeysIn, `${r}.fields`)}`;
        } else if (l.row!.k === 'field') {
          const inner: Scope = { lazy: new Map(sc.lazy).set(n.as, `${r}.scope()`) };
          const innerEnv = new Map(env).set(n.as, { node: l.row!, expr: r, canon });
          itemFn = `fn(${r}, ${rowVar}): ${this.view(item, inner, innerEnv, root, rowKeysIn, n.widget)}`;
        } else {
          const innerEnv = new Map(env).set(n.as, { node: l.row!, expr: r, canon });
          const body = this.view(item, sc, innerEnv, root, rowKeysIn, n.widget);
          itemFn = `fn(${r}, ${rowVar}): {\n  const ${n.as} = ${r}.scope()\n  ${indent(body, 2)}\n}`;
        }
        const editable = n.editableCount !== false && n.computed === undefined;
        const rows = n.computed === undefined ? n.default : { expr: n.computed };
        return this.emit.node('RepeatView', [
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
          return `${id}: CaseView{label: ${this.emit.prop(sc, c.label)}, body: {\n  const ${n.as} = ${caseExpr}.scope()\n  ${indent(body, 2)}\n}}`;
        });
        const checks = this.emit.checks(sc, n, 'rules');
        return this.emit.node('VariantView', [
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
        return this.emit.node('DynamicView', [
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
   * A mounted form: its own view with its own scope, inside a `MountView` when its `when` or hiding
   * gives it a place of its own. Its params are read as its expressions read them, so they track
   * what the mount's expressions read.
   */
  mount(n: ReadNode, sc: Scope, rowKeys: string[], model: string, hide?: string): string {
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
    const view = `${viewFn}(${model}, ${ctxType}{user: ctx.user, paramsFrom: ${this.emit.close(sc, paramsVal)}}, ${key})`;
    if (!n.when && !hide) return view;
    return this.emit.node('MountView', [
      ['when', n.when ? this.emit.close(sc, n.when) : undefined],
      ['hide', hide],
      ['view', view],
    ]);
  }

  options(sc: Scope, n: ReadNode, valueType: string): string {
    const o = n.options;
    if (o.items) {
      const itemLit = isFloat(valueType) ? litFloat : lit;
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

  fieldValueType(n: ReadNode, target?: Reached<Access>): string {
    if (target?.tagOf) return [...target.tagOf.cases.keys()].map(istaString).join(' | ');
    if (target?.node.k === 'field') return this.types.fieldType(target.node);
    if (n.store === 'snapshot') return n.options.rowType;
    return FIELD_TYPES[n.type]!;
  }
}
