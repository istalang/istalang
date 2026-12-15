// What every node's view is written with: keys, closures over a scope, props, widgets and checks,
// recording what the module uses of the runtime so it imports that and nothing else.

import type { AnyNode, AnyProp, FormDocument, Json } from './document.ts';
import {
  indent,
  isExpr,
  istaString,
  lit,
  litFloat,
  pascal,
  templateSpans,
  variantCall,
} from './istalang-text.ts';
import type { MNode, Unit } from './model.ts';
import { ENUM_PROPS, WIDGETS } from './widgets.ts';

/** What a module uses of the runtime, so it imports that and nothing else. */
export class Uses {
  names = new Set<string>();
  checks = false;
  catalogs = new Set<string>();
  name(n: string): string {
    this.names.add(n);
    return n;
  }
}

/** A scope: what its closures read besides the variables in place. */
export interface Scope {
  /** A single-field row's variable, read off the row as a closure naming it runs. */
  lazy: ReadonlyMap<string, string>;
}
/** Where a variable leads in the model, as an Istalang expression reaching that node. */
export interface Access {
  node: MNode;
  expr: string;
  canon: string;
}

/** Writes the parts of one unit's views: the form or a local def. */
export class Emitter {
  u: Unit;
  doc: FormDocument;
  uses: Uses;
  constructor(u: Unit, doc: FormDocument, uses: Uses) {
    this.u = u;
    this.doc = doc;
    this.uses = uses;
  }

  // ── the view ──

  key(rowKeys: string[]): string {
    const k = `n${++this.u.keyCount}`;
    const prefix = this.u.isForm ? '' : '${k}/';
    return rowKeys.length || prefix
      ? `\`${prefix}${k}${rowKeys.map((r) => '@${' + r + '}').join('')}\``
      : istaString(k);
  }

  /**
   * A closure over the scope giving `body`, after `statements`, reading what it names of a
   * single-field row as it runs.
   */
  close(sc: Scope, body: string, params = '', statements: string[] = []): string {
    const reads = [...sc.lazy]
      .filter(([name]) => new RegExp(`\\b${name}\\b`, 'u').test(body))
      .map(([name, read]) => `const ${name} = ${read}`);
    const before = [...statements, ...reads];
    if (!before.length) return `fn(${params}): ${body}`;
    return `fn(${params}): {\n  ${[...before, indent(body, 2)].join('\n  ')}\n}`;
  }

  /** A string a translation exists for, in the user's language. */
  translated(s: string): string {
    this.uses.checks = true;
    return `checks.t(translations, ctx.user.lang, ${istaString(s)}, ${istaString(s)}, [])`;
  }

  /** A Template as an expression yielding the text, localized when the form has a translation. */
  template(t: string): string {
    const { rendered, args } = templateSpans(t);
    if (args.length) this.uses.checks = true;
    if (!this.doc.localization?.[t]) return rendered;
    this.uses.checks = true;
    const textArgs = args.map((a) => `checks.text(${a})`);
    return `checks.t(translations, ctx.user.lang, ${istaString(t)}, ${rendered}, [${textArgs.join(', ')}])`;
  }

  /** A prop: a closure giving its literal, its translation, or its expression. */
  prop(sc: Scope, v: AnyProp, asLiteral: (j: Json) => string = lit): string {
    if (isExpr(v)) return this.close(sc, v.expr);
    if (typeof v === 'string' && this.doc.localization?.[v]) return `fn(): ${this.translated(v)}`;
    return `fn(): ${asLiteral(v as Json)}`;
  }

  /** The widget with its ui props, as one closure. */
  widget(sc: Scope, id: string, ui: Record<string, AnyProp> = {}): string {
    const info = WIDGETS[id];
    if (!info) throw new Error(`unknown widget ${id}`);
    this.uses.name(info.enumName);
    const field = (name: string, v: AnyProp | undefined): string => {
      if (v === undefined) return 'none';
      if (isExpr(v)) return `(${v.expr})`;
      if (typeof v === 'string' && ENUM_PROPS[name])
        return `${this.uses.name(ENUM_PROPS[name])}.${pascal(v)}`;
      if (typeof v === 'string' && this.doc.localization?.[v]) return this.translated(v);
      return info.ui[name]?.startsWith('Float') ? litFloat(v as Json) : lit(v as Json);
    };
    const props = Object.keys(info.ui);
    const body = props.length
      ? variantCall(
          `${info.enumName}.${info.variant}`,
          props.map((p) => [p, field(p, ui[p])]),
        )
      : `${info.enumName}.${info.variant}`;
    return this.close(sc, body);
  }

  /** ui.parent: what the parent widget reads about this node. */
  parent(sc: Scope, parentWidget: string | undefined, ui: any): string | undefined {
    const p = ui?.parent;
    if (!(p && parentWidget)) return undefined;
    const info = WIDGETS[parentWidget]!;
    const props = Object.keys(info.childUi ?? {});
    const asLit = (k: string, val: Json) =>
      info.childUi?.[k]?.startsWith('Float') ? litFloat(val) : lit(val);
    const body = variantCall(
      `${this.uses.name('ParentUi')}.${info.variant}`,
      props.map((k) => [
        k,
        p[k] === undefined ? 'none' : isExpr(p[k]) ? `(${p[k].expr})` : asLit(k, p[k]),
      ]),
    );
    return this.close(sc, body);
  }

  // ── checks ──
  checks(sc: Scope, n: AnyNode, kind: 'field' | 'items' | 'rules', canon?: string): string[] {
    const out: string[] = [];
    // Validation is the union: the node's constraints, plus those its path's `types` entry declares.
    const declared = canon ? this.u.def.types?.[canon] : undefined;
    const fromTypes =
      declared && typeof declared === 'object' && 'type' in declared
        ? Object.fromEntries(Object.entries(declared).filter(([k]) => k !== 'type'))
        : {};
    const c = { ...fromTypes, ...(n.constraints ?? {}) };
    const isFloatField = kind === 'field' && n.type === 'number';
    const P = (v: AnyProp, k: string) =>
      this.prop(
        sc,
        v,
        (isFloatField && (k === 'min' || k === 'max')) || k === 'multipleOf' ? litFloat : lit,
      );
    // A stored field must be answered unless it has a default or a computed value, or is
    // `required`, which says the same of an empty value too.
    if (
      kind === 'field' &&
      n.path &&
      n.default === undefined &&
      n.computed === undefined &&
      c.required !== true
    )
      out.push('checks.answered()');
    for (const [k, v] of Object.entries<any>(c)) {
      if (k === 'rules') continue;
      if (k === 'format') out.push(`checks.format(checks.Format.${pascal(v)})`);
      else if (k === 'accept') out.push(`checks.accept(${lit(v)})`);
      else if (k === 'maxBytes') out.push(`checks.maxBytes(${lit(v)})`);
      else if (k === 'required')
        out.push(kind === 'items' ? `checks.someItems(${P(v, k)})` : `checks.required(${P(v, k)})`);
      else out.push(`checks.${k}(${P(v, k)})`);
    }
    for (const r of c.rules ?? [])
      out.push(
        `checks.rule(${this.close(sc, r.check)}, ${this.close(sc, this.template(r.message))})`,
      );
    if (out.length) this.uses.checks = true;
    return out;
  }

  list(items: string[]): string | undefined {
    if (!items.length) return undefined;
    return `[\n  ${items.map((i) => indent(i, 2)).join(',\n  ')},\n]`;
  }

  /** A view struct built at `at`, its fields one per line. */
  built(name: string, fields: [string, string | undefined][]): string {
    this.uses.name(name);
    const fs = fields.filter(([, v]) => v !== undefined) as [string, string][];
    return `${name}{\n  ${fs.map(([k, v]) => `${k}: ${indent(v, 2)}`).join(',\n  ')},\n}.build(at)`;
  }

  /** The common fields of a view struct: its key, its parent's ui and its `when`. */
  common(
    sc: Scope,
    n: AnyNode,
    key: string,
    parentWidget?: string,
  ): [string, string | undefined][] {
    return [
      ['key', key],
      ['parent', this.parent(sc, parentWidget, n.ui)],
      ['when', n.when ? this.close(sc, n.when) : undefined],
    ];
  }
}
