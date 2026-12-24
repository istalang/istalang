# Debts

- [ ] Compiler crash (P2a found it): `ista check` stops with `Unreachable: Bool | Int | Float | String | Array<Json> | Map<String, Json> meets Encodable without a witness` (`witness-closing/index.ts` `ownWitnesses`) where generic code encodes what is left of a `T?` that isn't `none` and `T` is `Json`, instead of refusing it or encoding it as the `Json` it is. Checked as a constant's call:

  ```ista
  from '/std/json' import * as json, Encodable, Json
  fn written<T: Encodable>(value: T?) -> String:
    match value:
      case None: ""
      case known: json.stringify(known)
  fn three() -> String: written<Json>(3)
  const x = three()
  ```

  `examples/orm/library/schema/columns.ista` (`_written`) goes around it by `json.encode<T?>(value)`; once fixed, take that and its comment out.
