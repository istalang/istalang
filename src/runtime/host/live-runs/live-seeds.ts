/**
 * The seeds of a runtime's live runs (§17.3, §19.2): none is ever persisted, so its name tells
 * nothing of which start it is, and its random source is told apart from every other by the count
 * of the runtime's starts before it (random-draws.ts `instanceSeed`), so two starts under one name
 * draw apart, whichever of the runtime's worlds runs them.
 */

import { instanceSeed } from '../../random-draws.ts';

export class LiveSeeds {
  #started = 0;

  /** The seed of the next live run, named `name`, a host with the seed `hostSeed` starts. */
  next(hostSeed: Uint8Array, name: string): Uint8Array {
    const start = this.#started;
    this.#started = start + 1;
    return instanceSeed(hostSeed, { kind: 'live', name, start });
  }
}
