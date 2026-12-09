/**
 * Where a value goes in a union's enum (docs/arch/definition.md, "Dictionaries"): what an
 * `intoUnion` states, or a dictionary slot holds where the instances of a shared entry differ.
 * It names variants alone, never a union's member types, so code putting a value into `T?` is
 * alike whatever members an instantiation's `T` has.
 */

import { z } from 'zod';
import { variantIndex } from '../operands.ts';

/**
 * Where a member's variant goes in a union (`members`): the variant of the same member, holding
 * what it holds; the variant `literalIn` of its literal's base, holding the literal (types.ts); or
 * none, a member a test ruled out.
 */
const memberPlacement = z.union([
  variantIndex,
  z.strictObject({ literalIn: variantIndex }),
  z.null(),
]);

export type MemberPlacement = z.output<typeof memberPlacement>;

/**
 * Where `intoUnion` puts its value in its union's enum: as it stands, a value of the union already;
 * as the one field of member `variant`'s variant; or, the value of a union whose members it holds,
 * its variant `i` where `variants[i]` says.
 */
export const placement = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('itself') }),
  z.strictObject({ kind: z.literal('member'), variant: variantIndex }),
  z.strictObject({ kind: z.literal('members'), variants: z.array(memberPlacement) }),
]);

export type Placement = z.output<typeof placement>;
