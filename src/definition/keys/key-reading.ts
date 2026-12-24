/**
 * An extern's key read back from its text (extern-key.ts writes it), so the names in it can be
 * spelled anew: a linked package's host module writes its keys as that package sees its modules, and
 * the program holds them as the root sees them (runtime/host/boundary/mounted-externs.ts).
 *
 * - **Read whole, not searched for paths:** a union, `&` and `any` are spelled with their members
 *   sorted by text, so a name spelled anew may move, and a literal type's text may look like a path.
 *   The key is read into its types and written by the same functions that write every key.
 * - A bare name (`Int`, a type parameter's `T`, `true`, `-1`) reads as a parameter whichever it was,
 *   since keys spell all three as they stand.
 * - What a function's type gives reads as far as it goes, as its text says no more: a key spells
 *   a union beside a function without parentheses.
 */

import { type KeyParameter, type KeyType, keyParametersText } from './extern-key.ts';

/** How a name in a key (`/pkg/purchase.Order`) is spelled anew; undefined for one it can't be. */
type Renaming = (name: string) => string | undefined;

/**
 * The extern key `key`, each module-qualified name in it spelled as `rename` says; undefined where
 * it is no extern's key, or `rename` has no name for one it holds.
 */
export function respelledKey(key: string, rename: Renaming): string | undefined {
  return new KeyReader(key, rename).key();
}

/** A module-qualified name: its module's path, whose mounts `:` joins before a `/`, and its own. */
const qualified = /\/(?:[^\s,()<>|&"{}:]|:(?=\/))+/uy;

/** A name of no module, or a literal that is no text. */
const bare = /[^\s,()<>|&"{}:/]+/uy;

/** A literal type's text, quoted as JSON quotes it. */
const quoted = /"(?:[^"\\]|\\.)*"/uy;

/** A field's name, and the `: ` before its type. */
const fieldName = /(?<name>[^\s,()<>|&"{}:/]+): /uy;

const functionHead = /(?:(?<persistence>live|ista) )?fn\(/uy;

class KeyReader {
  readonly #text: string;
  readonly #rename: Renaming;
  #at = 0;
  /** How many parts a key has weren't there: any, and the text is no key, all read of it dropped. */
  #missing = 0;

  constructor(text: string, rename: Renaming) {
    this.#text = text;
    this.#rename = rename;
  }

  /** The whole key: its name, and its parameters unless it is a constant's; undefined for no key. */
  key(): string | undefined {
    const name = this.#name();
    const parameters = this.#takes('(')
      ? keyParametersText(this.#listed(')', () => this.#parameter()))
      : '';
    return this.#missing === 0 && this.#at === this.#text.length
      ? `${name}${parameters}`
      : undefined;
  }

  #parameter(): KeyParameter {
    if (this.#takes('&')) {
      return { type: this.#type(), passing: 'reference' };
    }
    return this.#takes('...')
      ? { type: this.#type(), passing: 'rest' }
      : { type: this.#type(), passing: 'value' };
  }

  /** A type as loosely as one binds: a union, or anything tighter. */
  #type(): KeyType {
    const members = this.#separated(' | ', () => this.#operands());
    const [only] = members;
    return members.length === 1 && only !== undefined ? only : { kind: 'union', members };
  }

  /** A meet, a difference, or a type of no operator. */
  #operands(): KeyType {
    const parts = this.#separated(' & ', () => this.#single());
    const [only] = parts;
    if (parts.length > 1 || only === undefined) {
      return { kind: 'meet', parts };
    }
    return this.#takes(' - ') ? { kind: 'difference', of: only, minus: this.#single() } : only;
  }

  #single(): KeyType {
    if (this.#takes('(')) {
      return this.#parenthesized();
    }
    if (this.#takes('struct { ')) {
      return { kind: 'anonymous', fields: this.#listed(' }', () => this.#field()) };
    }
    if (this.#takes('any ')) {
      return { kind: 'any', traits: this.#separated(' & ', () => this.#named()) };
    }
    const head = this.#matched(functionHead);
    if (head !== undefined) {
      const parameters = this.#listed(')', () => this.#type());
      this.#expect(' -> ');
      const persistence = head.groups?.persistence as 'live' | 'ista' | undefined;
      return { kind: 'function', persistence, parameters, result: this.#type() };
    }
    const text = this.#matched(quoted);
    return text === undefined ? this.#named() : { kind: 'literal', text: text[0] };
  }

  /** What follows a `(`: a tuple, `(A,)` of one, or a type another operator holds. */
  #parenthesized(): KeyType {
    if (this.#takes(')')) {
      return { kind: 'tuple', elements: [] };
    }
    const first = this.#type();
    if (this.#takes(')')) {
      return first;
    }
    if (this.#takes(',)')) {
      return { kind: 'tuple', elements: [first] };
    }
    this.#expect(', ');
    return { kind: 'tuple', elements: [first, ...this.#listed(')', () => this.#type())] };
  }

  #field(): { readonly name: string; readonly type: KeyType } {
    const name = this.#matched(fieldName)?.groups?.name;
    return { name: this.#read(name), type: this.#type() };
  }

  /** A type by its name: a module's, with its arguments, or a bare one. */
  #named(): KeyType {
    if (this.#text[this.#at] === '/') {
      const name = this.#name();
      const typeArguments = this.#takes('<') ? this.#listed('>', () => this.#type()) : [];
      return { kind: 'named', name, arguments: typeArguments };
    }
    return { kind: 'parameter', name: this.#read(this.#matched(bare)?.[0]) };
  }

  /** A module-qualified name, spelled anew. */
  #name(): string {
    const written = this.#matched(qualified)?.[0];
    return this.#read(written === undefined ? undefined : this.#rename(written));
  }

  /** What `read` reads, separated by `, ` up to `end`. */
  #listed<Item>(end: string, read: () => Item): Item[] {
    if (this.#takes(end)) {
      return [];
    }
    const items = this.#separated(', ', read);
    this.#expect(end);
    return items;
  }

  /** What `read` reads, once and after each `separator`. */
  #separated<Item>(separator: string, read: () => Item): Item[] {
    const items = [read()];
    while (this.#takes(separator)) {
      items.push(read());
    }
    return items;
  }

  #expect(text: string): void {
    this.#missing += this.#takes(text) ? 0 : 1;
  }

  /** `name`, which a key has here. */
  #read(name: string | undefined): string {
    this.#missing += name === undefined ? 1 : 0;
    return name ?? '';
  }

  /** Whether `text` stands here, read past if so. */
  #takes(text: string): boolean {
    const stands = this.#text.startsWith(text, this.#at);
    this.#at += stands ? text.length : 0;
    return stands;
  }

  /** What the sticky `pattern` matches here, read past; undefined for nothing. */
  #matched(pattern: RegExp): RegExpExecArray | undefined {
    pattern.lastIndex = this.#at;
    const match = pattern.exec(this.#text) ?? undefined;
    this.#at += match?.[0].length ?? 0;
    return match;
  }
}
