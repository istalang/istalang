---
description: minimal repros of the four kit-checker-gaps bugs, as observed on main f768a0405 — read before fixing or testing any of them
status: active
last_updated: 2026-12-17
---
# Repros (main f768a0405, `ista check main.ista`)

## B1 · 5182 on a generic forwarded closure
```
fn run(draw: fn() -> Unit): draw()

fn within<T>(children: fn() -> T) -> T:
  let out: T? = none
  run { out = children() }
  out ?? panic('x')

fn generic<E>(children: fn() -> E) -> E: within { children() }

fn concrete(children: fn() -> Int) -> Int: within { children() }
```
→ `8:15 error 5182 'children' may be called after the call…` (concrete passes)

## B2 · 5026 on a static through a type parameter as a field default
```
trait Loads { live async fn Self.load(id: Int) -> Self }

struct Home: n: Int

live async fn Home.load(id: Int) -> Home: Home{n: id}

fn pageHome(h: Home) -> String: 'x'

struct Page<P: Loads>:
  title: String
  view: fn(P) -> String
  load: live async fn(Int) -> P = P.load

const app = Page{title: 't', view: pageHome}
```
→ `14:13 error 5026 A top-level const needs a value compile time computes…`

## D1 · wrong field in an anonymous struct argument reports inference failure
```
struct Params: name: String
struct Form<P>: run: fn(P) -> Int
fn take(p: Params) -> Int: 1
const form = Form<Params>{run: take}
fn ask<P>(form: Form<P>, params: P) -> Int: 1
fn a() -> Int: ask(form, struct{nmae: 'x'})
fn b() -> Int: ask(form, struct{name: 3})
```
→ `5100 Can't infer 'P' for 'ask'` on both calls; should name the field (`nmae` missing `name` / `name: Int` not String).
Side observation: `const form = Form{run: take}` without `<Params>` gives 5507 "'take' fits no fn(P) -> Int".

## D2 · trait method returning its own trait's existential → 5007 "recursive"
```
trait Shape:
  fn area(self: Self) -> Int
  fn grow(self: Self) -> any Shape
```
→ `5007 'grow' is recursive, so it needs a declared return type.` (it has one)
