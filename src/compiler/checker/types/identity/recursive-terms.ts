/**
 * The term graph of types holding recursion (§4.6), minimized: what equi-recursive identity is
 * decided on. Closing a group of alias bodies (../algebra/recursion/closing.ts) and keying a type
 * holding a recursive type (type-keys/index.ts) both build one here, so a recursive type's graph
 * and its key agree by construction; lowering's table keys key one through the same walk, by names
 * where a key has identities' numbers (lowering/tables/keys/names.ts).
 *
 * - A term is a type holding recursion: a placeholder (a group alias's own use, standing for its
 *   body), a node of a recursive type's graph, reached through that type, or a type built from
 *   either. A type holding none is a leaf, keyed as any type is.
 * - A union's members are a set: a member that is a union term, or a leaf union, gives its members
 *   (flattening, which equi-recursion makes a recursive alias in a union do), and they are then
 *   normalized by the rules-free core every union's are (union-members.ts); a union of
 *   one member is that member.
 * - Minimizing is partition refinement (term-signatures.ts): terms start in classes by their own
 *   structure (kind, field names, entity, arity), then split by their parts' classes, a union being
 *   the set of its members', until no class splits; a union left with one member's class is that
 *   member. Each class's rank orders it by its unfolding to the depth that split it, a canonical
 *   order however the graph was written, so numbering classes from a root in that order spells a
 *   canonical key: two roots have one key exactly when their unfoldings are equal.
 * - Keys are passed in (`TermSource`): this unit sits below type-keys/index.ts, which keys leaves
 *   and spells a term's own structure around its parts' spellings.
 * - Keying a type (`canonicalKey`) takes no program's rules, and neither does minimizing: the core
 *   reads none, and merging by inclusion needs a closed graph (../algebra/recursion/index.ts).
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Type } from '../type/index.ts';
import { errorType, neverType } from '../type/primitives.ts';
import type { RecursiveGraph } from '../type/recursive-types.ts';
import { holdsRecursion, typeChildren } from '../type/type-children.ts';
import { compareClasses, refinedRanks, type Slot, slotClass } from './term-signatures.ts';
import { type MemberReading, normalizedMembers } from './union-members.ts';

/** What a term graph is built from and keyed by. */
interface TermSource {
  /** The bodies placeholders stand for: a group's own, empty when keying a type. */
  readonly bodies: readonly Type[];
  /** The index of the body the placeholder `type` stands for; undefined for any other type. */
  readonly placeholderOf: (type: Type) => number | undefined;
  /** The key of a type holding no recursion. */
  readonly leafKey: (type: Type) => string;
  /** The key of `type`'s own structure, each of its parts spelled by `partKey`. */
  readonly spell: (type: Type, partKey: (part: Type) => string) => string;
}

/** A term: the type it stands for, and where its parts lead, a union's members flattened. */
interface Term {
  readonly type: Type;
  parts: readonly Slot[];
}

/** A node of a recursive type's graph reached while building, as the term it became. */
interface ImportedNode {
  readonly graph: RecursiveGraph;
  readonly node: number;
  readonly term: number;
}

export class TermGraph {
  readonly #source: TermSource;
  readonly #terms: Term[] = [];
  readonly #ofType = new Map<Type, Slot>();
  readonly #bodies: (Slot | undefined)[] = [];
  readonly #entering = new Set<number>();
  readonly #nodes = new Map<RecursiveGraph, (Slot | undefined)[]>();
  readonly #imported: ImportedNode[] = [];
  readonly #holdsPlaceholder = new Map<Type, boolean>();
  /** Unions standing for one slot: their one member, `Never` or the error type. */
  readonly #redirects = new Map<number, Slot>();
  #ranks: number[] = [];

  constructor(source: TermSource) {
    this.#source = source;
  }

  /** The nodes of other graphs reached, in the order first reached. */
  get imported(): readonly ImportedNode[] {
    return this.#imported;
  }

  /** Where `type` leads, built on demand. */
  slotOf(type: Type): Slot {
    const placeholder = this.#source.placeholderOf(type);
    if (placeholder !== undefined) {
      return this.bodySlot(placeholder);
    }
    if (type.kind === 'recursive') {
      return this.#nodeSlot(type.graph, type.node);
    }
    if (!this.#isTerm(type)) {
      return { kind: 'leaf', type, key: this.#source.leafKey(type) };
    }
    const known = this.#ofType.get(type);
    if (known !== undefined) {
      return known;
    }
    const term = this.#terms.push({ type, parts: [] }) - 1;
    const slot: Slot = { kind: 'term', term };
    this.#ofType.set(type, slot);
    const parts = typeChildren(type).map((part) => this.slotOf(part));
    this.#termAt(term).parts = parts;
    return slot;
  }

  /** Where body `index` leads: where the body it forwards to does. */
  bodySlot(index: number): Slot {
    const known = this.#bodies[index];
    if (known !== undefined) {
      return known;
    }
    const forwarded = this.#forwardedBody(index);
    if (forwarded === undefined) {
      // Bodies each only standing for the next, around a cycle, name no type, which declarations
      // report (constructs/declarations/bodies/body-recursion.ts).
      return this.#leaf(errorType);
    }
    const body = this.#source.bodies[forwarded] ?? errorType;
    if (this.#entering.has(forwarded)) {
      // Reached again from inside: the body's own term, made before its parts.
      return this.#ofType.get(body) ?? unreachable('A body was reached again before its own term.');
    }
    this.#entering.add(forwarded);
    const slot = this.slotOf(body);
    this.#entering.delete(forwarded);
    this.#bodies[forwarded] = slot;
    this.#bodies[index] = slot;
    return slot;
  }

  /**
   * The body body `index` is: itself, or, when it is only a placeholder standing for another body,
   * the body that one is, so a body forwarding to another is that body's term, never a term of its
   * own; undefined when the bodies forward around a cycle.
   */
  #forwardedBody(index: number): number | undefined {
    const passed = new Set<number>();
    let current = index;
    for (;;) {
      if (passed.has(current)) {
        return undefined;
      }
      passed.add(current);
      const next = this.#source.placeholderOf(this.#source.bodies[current] ?? errorType);
      if (next === undefined) {
        return current;
      }
      current = next;
    }
  }

  /** The slot `slot` stands for once unions of one member are that member. */
  resolved(slot: Slot): Slot {
    return slot.kind === 'term' ? (this.#redirects.get(slot.term) ?? slot) : slot;
  }

  /** The class of `term` once minimized. */
  classOf(term: number): number {
    return this.#ranks[term] ?? unreachable('A term was asked for its class before minimizing.');
  }

  /** The type `term` was built from. */
  typeOf(term: number): Type {
    return this.#termAt(term).type;
  }

  /** The final parts of a minimized term, each terminal class of a union once. */
  partsOf(term: number): readonly Slot[] {
    return this.#termAt(term).parts;
  }

  /** Finishes the graph after its last term is built, before reading its classes, parts or keys. */
  minimize(): void {
    this.#flatten();
    this.#refine();
    for (const [index, term] of this.#terms.entries()) {
      if (term.type.kind === 'union') {
        term.parts = distinctItems(
          term.parts,
          (a, b) => slotClass(a, this.#ranks) === slotClass(b, this.#ranks),
          this.#partKey,
        );
        const [only] = term.parts;
        if (term.parts.length === 1 && only !== undefined) {
          this.#redirects.set(index, only);
        }
      }
    }
    // Flattening left no union-to-union edge. Every redirect already ends at a leaf or node.
    for (const term of this.#terms) {
      term.parts = term.parts.map((part) => this.resolved(part));
    }
  }

  /**
   * The canonical key of where `slot` leads (the banner): a leaf's own key; a term's, its reachable
   * classes numbered from it in rank order, each spelled with its parts' numbers.
   */
  canonicalKey(slot: Slot): string {
    const root = this.resolved(slot);
    if (root.kind === 'leaf') {
      return root.key;
    }
    const numbers = new Map<number, number>();
    const order: number[] = [];
    const visit = (term: number): void => {
      const rank = this.classOf(term);
      if (numbers.has(rank)) {
        return;
      }
      numbers.set(rank, order.length);
      order.push(term);
      for (const part of this.#canonicalParts(term)) {
        if (part.kind === 'term') {
          visit(part.term);
        }
      }
    };
    visit(root.term);
    const spelled = (part: Slot): string =>
      part.kind === 'leaf' ? part.key : `~${numbers.get(this.classOf(part.term)) ?? '?'}`;
    const bodies = order.map((term) => {
      const type = this.typeOf(term);
      if (type.kind === 'union') {
        return unionKeyOf(this.#canonicalParts(term).map(spelled));
      }
      return this.#spelled(term, spelled);
    });
    return `~[${bodies.join(';')}]`;
  }

  /** `term`'s parts in canonical order: a union's leaves by key, then its terms by rank. */
  #canonicalParts(term: number): readonly Slot[] {
    const parts = this.partsOf(term);
    if (this.typeOf(term).kind !== 'union') {
      return parts;
    }
    return parts.toSorted((a, b) =>
      compareClasses(slotClass(a, this.#ranks), slotClass(b, this.#ranks)),
    );
  }

  /** The string key used by union normalization preserves the distinction between a leaf and a rank. */
  readonly #partKey = (part: Slot): string => JSON.stringify(slotClass(part, this.#ranks));

  #nodeSlot(graph: RecursiveGraph, node: number): Slot {
    const slots = this.#nodes.get(graph) ?? [];
    this.#nodes.set(graph, slots);
    const known = slots[node];
    if (known !== undefined) {
      return known;
    }
    const slot = this.slotOf(graph.nodes[node] ?? errorType);
    // A node reached again while its body is built set its slot already, the body's own term.
    if (slots[node] === undefined) {
      slots[node] = slot;
      if (slot.kind === 'term') {
        this.#imported.push({ graph, node, term: slot.term });
      }
    }
    return slots[node] ?? slot;
  }

  /** Whether `type` holds recursion, a placeholder or a recursive type, so it is a term. */
  #isTerm(type: Type): boolean {
    if (holdsRecursion(type)) {
      return true;
    }
    if (this.#source.bodies.length === 0) {
      // No body, so no placeholder: keying a type never walks a leaf.
      return false;
    }
    const known = this.#holdsPlaceholder.get(type);
    if (known !== undefined) {
      return known;
    }
    const isTerm =
      this.#source.placeholderOf(type) !== undefined ||
      typeChildren(type).some((part) => this.#isTerm(part));
    this.#holdsPlaceholder.set(type, isTerm);
    return isTerm;
  }

  #termAt(term: number): Term {
    return this.#terms[term] ?? unreachable(`No term ${term}.`);
  }

  /** Each union's members flattened and normalized (the banner). */
  #flatten(): void {
    const flattened = this.#terms.map((term, index) =>
      term.type.kind === 'union' ? this.#membersOf(index, new Set()) : undefined,
    );
    const reading: MemberReading<Slot> = {
      typeOf: (part) => (part.kind === 'leaf' ? part.type : this.typeOf(part.term)),
      keyOf: (slot) => JSON.stringify(slotClass(slot, 'distinct')),
      memberOf: (type) => this.#leaf(type),
    };
    flattened.forEach((members, index) => {
      if (members === undefined) {
        return;
      }
      const parts = normalizedMembers(members, reading);
      this.#termAt(index).parts = parts.length > 0 ? parts : [this.#leaf(neverType)];
    });
  }

  /** The members union `term` gives a union holding it, `inside` the unions on the way to it. */
  #membersOf(term: number, inside: ReadonlySet<number>): readonly Slot[] {
    const entered = new Set([...inside, term]);
    return this.#termAt(term).parts.flatMap((part): readonly Slot[] => {
      if (part.kind === 'leaf') {
        return part.type.kind === 'union'
          ? part.type.members.map((member) => this.#leaf(member))
          : [part];
      }
      if (this.#termAt(part.term).type.kind !== 'union' || entered.has(part.term)) {
        return entered.has(part.term) ? [] : [part];
      }
      return this.#membersOf(part.term, entered);
    });
  }

  #leaf(type: Type): Slot {
    return { kind: 'leaf', type, key: this.#source.leafKey(type) };
  }

  /** A union contributes its set of terminal classes at every refinement, including a singleton. */
  #refine(): void {
    const terms = this.#terms.map((_, index) => index);
    const isUnion = (term: number) => this.typeOf(term).kind === 'union';
    this.#ranks = refinedRanks({
      size: this.#terms.length,
      nodes: terms.filter((term) => !isUnion(term)),
      unions: terms.filter(isUnion),
      spelled: (node, spellPart) => this.#spelled(node, spellPart),
      membersOf: (part) =>
        part.kind === 'term' && isUnion(part.term) ? this.#termAt(part.term).parts : [part],
    });
  }

  /**
   * `term`'s own structure, not a union's, spelled with each of its parts, resolved, by
   * `spellPart`.
   */
  #spelled(term: number, spellPart: (part: Slot) => string): string {
    const { type, parts } = this.#termAt(term);
    const byChild = new Map(typeChildren(type).map((child, index) => [child, parts[index]]));
    return this.#source.spell(type, (child) => {
      const part = byChild.get(child);
      return part === undefined ? this.#source.leafKey(child) : spellPart(part);
    });
  }
}

/** A union's key, its members' keys in the order given: one grammar, inside a term graph or not. */
export function unionKeyOf(memberKeys: readonly string[]): string {
  return `|<${memberKeys.join(',')}>`;
}

/**
 * The canonical key of `type`, a type holding a recursive type (§4.6): its term graph minimized,
 * spelled from it (the banner).
 */
export function canonicalKey(
  type: Type,
  leafKey: (type: Type) => string,
  spell: TermSource['spell'],
): string {
  const graph = new TermGraph({
    bodies: [],
    placeholderOf: () => undefined,
    leafKey,
    spell,
  });
  const root = graph.slotOf(type);
  graph.minimize();
  return graph.canonicalKey(root);
}
