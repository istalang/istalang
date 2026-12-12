/**
 * The checker's diagnostics of collections, indexing and iteration, codes 5300–5399 (§3.3, §10.2,
 * §8.4), with those of the locals whose uses decide their type (§7.1), an empty collection's first
 * among them: a part of the checker's one catalog (index.ts).
 */

import {
  iterateFunction,
  operatorFunctions,
} from '../../../foundation/language/well-known/implicit-calls.ts';

export const collectionTemplates = {
  emptyCollection: {
    code: 5300,
    message: (literal: string) =>
      `An empty '${literal}' needs an expected type; annotate it, as in 'let xs: Array<Int> = []'.`,
  },
  itemTypes: {
    code: 5301,
    message: (part: 'element' | 'key' | 'value', expected: string, found: string) =>
      `Every ${part} of a collection literal must have one type: expected ${expected}, found ${found}.`,
  },
  notIterable: {
    code: 5302,
    message: (type: string) =>
      `${type} isn't iterable: no '${iterateFunction}' takes it and returns a cursor, fn() -> Step<T> (§8.4).`,
  },
  notIndexAssignable: {
    code: 5303,
    message: (container: string, key: string) =>
      `Elements of ${container} can't be written: no '${operatorFunctions.setIndex}' takes ${container} with ${key} keys.`,
  },
  mapLiteralType: {
    code: 5304,
    message: (type: string) =>
      `A map literal of type ${type} needs a static '${type}.default()' and an '${operatorFunctions.setIndex}' that takes its entries.`,
  },
  mapSpreadItems: {
    code: 5305,
    message: (item: string) =>
      `A spread in a map literal needs (key, value) items, but iterating gives ${item}.`,
  },
  asyncCollectionFunction: {
    code: 5306,
    message: (name: string) =>
      `'${name}' is async, but a collection runs its '${name}' at once, so it must be a plain function (§10.2).`,
  },
  lentToAsync: {
    code: 5307,
    message: (callee: string) =>
      `An element or a handle's value can't be passed by '&' to '${callee}', which is async: such a place is lent to a call only while it runs (§7.3). Copy it into a 'let', pass that, and assign it back.`,
  },
  placesOverlap: {
    code: 5308,
    message: (callee: string) =>
      `'${callee}' is passed two places by '&' that may be one, or one a part of the other (§7.3). Pass them in separate calls.`,
  },
  handlesMayAlias: {
    code: 5309,
    message: (callee: string) =>
      `'${callee}' is passed two places by '&' behind handles that may be one handle (§7.3). Pass them in separate calls.`,
  },
  elementNoPlace: {
    code: 5311,
    message: (container: string) =>
      `An element of ${container} is no place: its 'op_index' computes it, so it can't be passed by '&' or changed through (§7.3, §10.2). Change a copy, as in 'let e = clone(g[i]); e.f(); g[i] = e'.`,
  },
  lentPlaceWritten: {
    code: 5312,
    message: (callee: string) =>
      `A closure '${callee}' runs may change what holds the place it is lent: the variable it is in, or a handle that may be the one it is behind, could move it under the lend (§7.3). Pass them in separate calls, or change a copy and assign it back.`,
  },
  lentRootWritten: {
    code: 5313,
    message: (callee: string, through: string) =>
      `'${callee}' may write through '${through}', which may be the handle holding the place it is lent (§7.3). Change a copy and assign it back.`,
  },
  lentRootReached: {
    code: 5314,
    message: (callee: string, type: string) =>
      `'${callee}' may write ${type} that other code reaches, which may hold the place it is lent (§7.3). Change a copy and assign it back.`,
  },
  lentThroughAsync: {
    code: 5315,
    message: (callee: string, parameter: string) =>
      `An element or a handle's value can't be passed by '&' to '${callee}': it passes its '&' parameter '${parameter}' on to an async call, which may run past the lend (§7.3). Copy it into a 'let', pass that, and assign it back.`,
  },
  lentToFunction: {
    code: 5316,
    message: (callee: string, parameter: string) =>
      `'${callee}' lends its '&' place to '${parameter}', and the function passed for it may change what holds that place (§7.3). Pass a function that leaves it alone, or change a copy and assign it back.`,
  },
  localUses: {
    code: 5310,
    message: (found: string, earlier: string, chosen: boolean) =>
      `This use gives ${found}, where ${chosen ? 'a choice made now settled it as' : 'an earlier use gave'} ${earlier}: no one type allows both; annotate the local (§7.1).`,
  },
} as const;
