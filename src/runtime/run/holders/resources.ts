/**
 * The host values a run holds (§16, §17.2), each from when it is made until it is disposed, its host
 * releasing it through its type's `dispose` (disposal.ts). What a live run that panicked still held is
 * released as it ends (§12).
 *
 * One that crosses from another holder (instances/held-calls/crossing.ts) is one object per payload
 * while it is held, so it compares equal to itself as it comes back.
 */

import { Resource } from '../objects/resource.ts';

export class Resources {
  readonly #held = new Set<Resource>();
  readonly #byPayload = new Map<unknown, Resource>();
  readonly #newId: () => number;

  constructor(newId: () => number) {
    this.#newId = newId;
  }

  /** A new host value of the extern type entry `type` holding `payload`; `release` as `Resource` has it. */
  made(type: number, payload: unknown, release?: () => void): Resource {
    const made = new Resource(this.#newId(), type, payload, release);
    this.#held.add(made);
    return made;
  }

  /** The host value of the extern type entry `type` holding `payload`, made if new. */
  of(type: number, payload: unknown): Resource {
    const known = this.#byPayload.get(payload);
    if (known !== undefined) {
      return known;
    }
    const made = this.made(type, payload);
    this.#byPayload.set(payload, made);
    return made;
  }

  /** Knows `resource`, read back from a snapshot, as the one host value for its payload. */
  restored(resource: Resource): void {
    if (!resource.disposed) {
      this.#held.add(resource);
      this.#byPayload.set(resource.payload, resource);
    }
  }

  /** Those held now, the newest first. */
  held(): readonly Resource[] {
    return [...this.#held].reverse();
  }

  /** Forgets `resource`, disposed. */
  released(resource: Resource): void {
    this.#held.delete(resource);
    if (this.#byPayload.get(resource.payload) === resource) {
      this.#byPayload.delete(resource.payload);
    }
  }
}
