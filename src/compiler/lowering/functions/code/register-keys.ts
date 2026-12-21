/**
 * What each register of an entry being written holds, named once for a `park` keeping it
 * (keep-keys.ts), the first name a register gets standing: spelled only for a register some park
 * keeps, once finishing the entry knows which (code-entry.ts).
 */

import type { Register } from '../../../../definition/operands.ts';

/** A register's key, spelled on demand. */
export type LazyKey = () => string;

export class RegisterKeys {
  readonly #keys = new Map<Register, LazyKey>();

  /** Names what `register` holds by `key`, unless something named it first. */
  name(register: Register, key: LazyKey): void {
    if (!this.#keys.has(register)) {
      this.#keys.set(register, key);
    }
  }

  /** The key each of `registers` is named by; undefined for one nothing named. */
  of(registers: readonly Register[]): readonly (LazyKey | undefined)[] {
    return registers.map((register) => this.#keys.get(register));
  }
}
