// The Istalang types of one unit's model: a node per path as a Field, Group, List, Variant, a
// mounted form's model or Dynamic, wrapped in Local and Hidden as its writers say. A list's row
// and a variant's cases get named aliases, which the unit's section declares beside its model.

import type { Uses } from './emitter.ts';
import { declType, MODEL_TYPES, pascal } from './istalang-text.ts';
import { isHidden, type MNode, type Unit } from './model.ts';

/** The model types of one unit, recording in `uses` what of the runtime they name. */
export class ModelTypes {
  readonly #u: Unit;
  readonly #uses: Uses;
  constructor(u: Unit, uses: Uses) {
    this.#u = u;
    this.#uses = uses;
  }

  /**
   * A field node's value type: its path's declared type, its writers' literals, or its own;
   * optional when no writer requires an answer.
   */
  fieldType(n: MNode & { k: 'field' }): string {
    const declared = n.canon === undefined ? undefined : this.#u.def.types?.[n.canon];
    const t = declared ? declType(declared) : n.literals?.length ? n.literals.join(' | ') : n.type;
    if (MODEL_TYPES.has(t)) this.#uses.name(t);
    if (n.required) return t;
    return t.includes(' | ') ? `(${t})?` : `${t}?`;
  }

  /** The Istalang type of a model node; `aliases` gets the row and case types it names. */
  modelType(n: MNode, canon: string, aliases: string[]): string {
    const wrap = (t: string) => {
      let x = t;
      if (n.k === 'field' && n.local) x = `${this.#uses.name('Local')}<${x}>`;
      return isHidden(n) ? `${this.#uses.name('Hidden')}<${x}>` : x;
    };
    switch (n.k) {
      case 'field':
        return wrap(`${this.#uses.name('Field')}<${this.fieldType(n)}>`);
      case 'group':
        return `Group<${this.#structType(n, canon, aliases)}>`;
      case 'list': {
        const rowName = this.#named(canon, 'Row');
        const rowType =
          n.row!.k === 'group'
            ? `Group<${this.#structType(n.row!, canon, aliases)}>`
            : this.modelType(n.row!, canon, aliases);
        aliases.push(`type ${rowName} = ${rowType}`);
        return wrap(`${this.#uses.name('List')}<${rowName}>`);
      }
      case 'variant': {
        const name = this.#named(canon, 'Cases');
        const cases = [...n.cases]
          .map(([id, g]) => `${id}: Group<${this.#structType(g, `${canon}.${id}`, aliases)}>`)
          .join(', ');
        aliases.push(`type ${name} = { ${cases} }`);
        return wrap(`${this.#uses.name('Variant')}<${name}>`);
      }
      case 'mount':
        return wrap(n.type);
      case 'dynamic':
        return wrap(this.#uses.name('Dynamic'));
    }
  }

  #structType(g: MNode & { k: 'group' }, canon: string, aliases: string[]): string {
    return `{ ${[...g.fields].map(([k, f]) => `${k}: ${this.modelType(f, `${canon}.${k}`, aliases)}`).join(', ')} }`;
  }

  /** The name of a type generated for the node at `canon`: the unit's, then its path's. */
  #named(canon: string, suffix: string): string {
    return `${pascal(this.#u.name)}${pascal(canon.replace(/^data\./u, ''))}${suffix}`;
  }
}
