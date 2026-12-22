/**
 * An object built field by field, each of its type's stated: one it may leave out given as
 * `undefined`, then left out. So what copies a value of a type by hand fails to compile when the type
 * gains a field, optional ones too, where a spread would pass it on unread.
 */

/** Every field of `T`, one `T` may leave out as `undefined`. */
type Stated<T> = {
  readonly [Field in keyof T]-?: Partial<Record<Field, never>> extends Pick<T, Field>
    ? T[Field] | undefined
    : T[Field];
};

/** `fields` as a `T`, those `undefined` left out (the banner). */
export function allOf<T extends object>(fields: Stated<T>): T {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;
}
