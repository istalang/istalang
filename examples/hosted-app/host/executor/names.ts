/**
 * What an instance's name says of where it sits: the runtime names a spawned instance after its
 * parent, `<parent>/<n>` (spec §17.1), and a context by a key holding no `/`.
 */

/** The instance that spawned `name`, or none for a context. */
export function parentOf(name: string): string | undefined {
  const last = name.lastIndexOf('/');
  return last === -1 ? undefined : name.slice(0, last);
}

/** Whether the instance `name` is `instance` or one it spawned, at any depth. */
export const isWithin = (name: string, instance: string) =>
  name === instance || name.startsWith(`${instance}/`);
