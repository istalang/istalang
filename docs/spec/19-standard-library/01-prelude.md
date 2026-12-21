---
description: the prelude's declarations: built-in types, futures, resolvers, slots, weak references, instances, callers, spawn and lifetime helpers; read before changing the prelude
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-21
tags: [language, spec]
---

# 19.1 Prelude

The **prelude** declares the built-in types and their core functions. Some are `extern`s the runtime implements, using the same mechanism programs use (§17.2), and the rest are written in Istalang. Their signatures, as the prelude writes them:

```ista fragment
extern struct Array<gives T>                # an Array<Int> is an Array<Int?> (§8.1)
extern struct Map<K, gives V>               # keys invariant: widening them would rehash
shared struct Slot<T>                       # a handle, not sendable
extern shared struct WeakRef<T: Disposable>
extern struct Live                          # the kinds of data and code (§9.1, §14)
extern struct Ista
type Persistence = Live | Ista              # a mark is a type within it (§9.1)
extern shared struct Future<T, K in Persistence> { type Mode = K }   # waited on in its kind
shared struct Resolver<T, K in Persistence>   # one wait's one-shot resolver (§15.2)
extern struct Tethered                      # what tethers a function's values (§6.4)
extern struct Disposing
type Captures = Tethered | Disposing        # a Send is a type within it (§6.4)
extern struct Fn<
  takes Args
  gives Result
  gives Mark: Persistence = Never
  # what tethers its values (§6.4)
  gives Send: Captures = Captures
  # the struct of its context (§6.1), none for none
  Context: {} = struct {}
>
extern sendable struct Instance<T>          # compared by identity, never Encodable (§17.4)
extern struct Caller                        # the key of a function's caller (§6.1)
shared struct Shared<T> { value: T }        # not sendable (§5.4)

trait Awaitable<T>:                         # what `await` and a `select` case wait on (§15.2, §15.4)
  type Mode in Persistence
  Self.Mode fn onAwait(self: Self, done: Resolver<T, Self.Mode>)
K fn onAwait<T, K in Persistence>(self: Future<T, K>, done: Resolver<T, K>)   # the runtime's
K fn resolve<T, K in Persistence>(self: Resolver<T, K>, esc value: T)   # a second one panics
K fn tryResolve<T, K in Persistence>(self: Resolver<T, K>, esc value: T) -> Bool   # took it?
K fn Resolver.of<T, K in Persistence>(esc callback: Fn<(T,), Unit, K>) -> Resolver<T, K>   # calls back
K fn Resolver.at<T, K in Persistence>(done: Resolver<(Int, T), K>, position: Int) -> Resolver<T, K>   # decides done
K fn onCancel<T, K in Persistence>(self: Resolver<T, K>, esc callback: Fn<(), Unit, K>)   # once cancelled

ista fn Slot.create<T>() -> Slot<T>                         # starts empty; a slot is ista data
ista fn put<T>(self: Slot<T>, esc value: T) -> Future<Unit, Ista>   # waits until empty, then fills
ista fn take<T>(self: Slot<T>) -> Future<T, Ista>                  # waits until full, then empties
ista fn read<T>(self: Slot<T>) -> Future<T, Ista>                  # waits until full, keeps the value
extern fn WeakRef.from<T: Disposable>(value: T) -> WeakRef<T>   # WeakRef(x): the one weak handle to x
fn deref<T: Disposable>(self: WeakRef<T>) -> T?
extern ista fn disposed<T: Disposable>(self: WeakRef<T>) -> Future<Unit, Ista>
ista async fn result<T: Sendable>(self: Instance<T>) -> Result<T>   # its first end (§17.1)
extern ista fn spawn<R>(f: sendable ista async fn() -> R) -> Instance<R>   # a new instance running f (§17.1)
fn clone<T>(value: T) -> T
fn annotation<A: { [_]: _ }, S: { [_]: _ }, K in keyof(S)>() -> A?   # a field's annotation, decided at compile time (§5.5)
fn annotation<A: { [_]: _ }, S>() -> A?                                # the declaration's, a struct's or an enum's
extern fn panic(message: String) -> Never
```

The prelude also contains `type Optional<T> = T?`, whose static functions are every optional's (§4.6), `Pick<S, K>` and `Omit<S, K>`, TypeScript's: the fields of the struct type `S` the key set `K: keyof(S)` names (§8.1), and those the names `K: String` don't, so a generic `Omit<R, "id">` needs no `id` in `R`'s shape (§5.2), `Result`, `Step` (§8.4), `Error`, the re-exported `try`, `catch` and `Cancelled` (§12), the re-exported `Using`, which provides a context, `Using{g: x} { … }` (§6.1), the built-in traits (§8.4, including `Disposable`, `Stringable` and `Parsable`; `Int`, `Float`, `Bool` and `String` satisfy `Stringable` and `Parsable`, a `Float`'s text keeping `.0` when whole and the sign of a zero (`-0.0`), so `parse` reads back the same value, and no primitive is `Disposable`), the `Warn`, `BlocksRelease`, `OnEmpty`, `OnUnmet` and `MustUse` (§5.5) and `Waypoint` (§18) annotations, `TypeName`, the name `annotation` answers for every declared struct and enum (§5.5), `panic`, `todo()`, a panic standing for code not written yet, which warns at each use and blocks a release build (§5.5), `spawn`, which starts a new instance running its function (§17.1), `clone`, which gives a second holder of its argument made in O(1), sharing it: what it gives equals its argument, and a write through either holder later copies what it changes, as a write to any shared value does (§7.2), and the re-exported `lifetimes` declarations `Holder`, `holder`, `Deferred`, `onExit` and `start` (§16), and what a `Caller` is: its key's text, 16 lowercase hex digits of a digest of how the compiler names the caller (§6.1), which `toString` writes and `Caller.parse` reads back, refusing any other text, so `==`, map keys and JSON (§17.4) compare and carry callers, and no code builds one but by parsing a key.

The prelude declares the collection operators. It re-exports the primitive types from their homes (§4.1) and the previously public overloads of their functions, including the §10.2 operators. For example, the String overload of `length` in `strings` joins the Array overload in the prelude, so `xs.map(length)` works for an `Array<String>`. A bare reference to `trim` needs an import. An explicit call such as `op_add(1, 2)` selects the same declaration as `1 + 2`.
