/**
 * `x as T` (§10.2): `x` read as the wider type `T` it fits, whatever narrowing knows of it, so a
 * declaration's narrowed start (proposal 19) can be read at the type written for it. Each row is a
 * program and the codes it reports (5001 a value not fitting, 5016 an operator's operand types, 5406
 * a `??` that does nothing, 5009 a `let` never reassigned); the `u2_`/`u3_` rows pin that a pattern's,
 * a `select` case's and an import's `as`, and a list's items, read as they did.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../check.test-kit.ts';

const rows: readonly (readonly [string, readonly number[], string])[] = [
  ['u1_brief_read_wider', [5009, 5016], 'fn f() -> Int:\n  let x: Int? = 5\n  (x as Int?) + 1\n'],
  [
    'u1_brief_narrowed_still_int',
    [5009],
    'fn f() -> Int:\n  let x: Int? = 5\n  const y = x as Int?\n  x + 1\n',
  ],
  [
    'u1_y_is_wide',
    [5009, 5016],
    'fn f() -> Int:\n  let x: Int? = 5\n  const y = x as Int?\n  y + 1\n',
  ],
  ['u1_string_to_text_err', [5001], 'fn f() -> Int:\n  const s = 5 as String\n  0\n'],
  ['u1_downcast_err', [5001], 'fn f(x: Int?) -> Int:\n  const y = x as Int\n  y\n'],
  [
    'u1_downcast_after_narrow_ok',
    [],
    'fn f(x: Int?) -> Int:\n  if x != none:\n    const y = x as Int\n    return y\n  0\n',
  ],
  ['u1_literal_to_opt_ok', [], 'fn f() -> Int:\n  const x = 5 as Int?\n  x ?? 0\n'],
  ['u1_literal_wrong_err', [5001], 'fn f() -> Int:\n  const x = "a" as Int?\n  0\n'],
  ['u1_coalesce_after_as_no_warn', [5009], 'fn f() -> Int:\n  let x: Int? = 5\n  x as Int? ?? 0\n'],
  ['u1_coalesce_without_as_warns', [5009, 5406], 'fn f() -> Int:\n  let x: Int? = 5\n  x ?? 0\n'],
  ['u1_coalesce_parens_no_warn', [5009], 'fn f() -> Int:\n  let x: Int? = 5\n  (x as Int?) ?? 0\n'],
  [
    'u1_coalesce_chain',
    [5009, 5009],
    'fn f() -> Int:\n  let x: Int? = 5\n  let y: Int? = none\n  x as Int? ?? y ?? 0\n',
  ],
  [
    'u1_union_type',
    [],
    'fn f() -> Int:\n  const x = 5 as Int | String\n  match x:\n    case Int as n: n\n    case String: 0\n',
  ],
  ['u1_int_to_float_type', [5001], 'fn f() -> Int:\n  const a = 2 as Float\n  a + 1 + "x"\n'],
  ['u1_array_type', [], 'fn f() -> Int:\n  const xs = [1, 2] as Array<Int>\n  xs.length()\n'],
  ['u1_empty_array_expected', [], 'fn f() -> Int:\n  const xs = [] as Array<Int>\n  xs.length()\n'],
  ['u1_tuple_type', [], 'fn f() -> Int:\n  const t = (1, "a") as (Int, String)\n  t.0\n'],
  [
    'u1_fn_type_lambda',
    [],
    'fn f() -> Int:\n  const g = fn(a: Int) -> Int: a + 1\n  const h = g as fn(Int) -> Int\n  h(1)\n',
  ],
  ['u1_chained_as', [], 'fn f() -> Int:\n  const x = 5 as Int? as Int | String | None\n  0\n'],
  ['u1_precedence_plus', [5001], 'fn f() -> Int:\n  const a = 1 + 2 as Float\n  0\n'],
  ['u1_precedence_plus_ok', [], 'fn f() -> Int:\n  const a = (1 + 2) as Int?\n  a ?? 0\n'],
  ['u1_precedence_compare_eq', [], 'fn f(x: Int?) -> Bool:\n  x as Int? == none\n'],
  ['u1_precedence_compare_lt', [], 'fn f(a: Int, b: Int) -> Bool:\n  (a as Int) < b\n'],
  ['u1_precedence_not', [], 'fn f(x: Bool) -> Bool:\n  not x as Bool\n'],
  ['u1_precedence_and', [], 'fn f(x: Bool, y: Bool) -> Bool:\n  x as Bool and y\n'],
  ['u1_precedence_range', [], 'fn f() -> Int:\n  const r = 1..3 as Range\n  0\n'],
  ['u1_precedence_unary_minus', [], 'fn f(x: Int) -> Int:\n  -x as Int\n'],
  ['u1_precedence_member', [], 'struct S:\n  v: Int?\nfn f(s: S) -> Int:\n  s.v as Int? ?? 0\n'],
  ['u1_postfix_before_as', [5411], 'fn f(x: Int?) -> Int:\n  x! as Int\n'],
  ['u1_call_before_as', [], 'fn g() -> Int: 1\nfn f() -> Int:\n  g() as Int\n'],
  ['u1_index_before_as', [], 'fn f(xs: Array<Int>) -> Int:\n  xs[0] as Int\n'],
  ['u1_chain_before_as', [], 'struct S:\n  v: Int\nfn f(s: S?) -> Int?:\n  s?.v as Int?\n'],
  ['u1_missing_type', [2001], 'fn f(x: Int) -> Int:\n  x as\n'],
  ['u1_unknown_type', [4000], 'fn f(x: Int) -> Int:\n  x as Foo\n'],
  [
    'u1_is_binding_unaffected',
    [],
    'fn f(x: Int | String) -> Int:\n  if x is Int as n:\n    return n + 1\n  0\n',
  ],
  [
    'u1_is_binding_then_upcast',
    [],
    'fn f(x: Int | String) -> Int:\n  if x is Int as n:\n    const m = n as Int?\n    return m ?? 0\n  0\n',
  ],
  [
    'u1_match_binding_unaffected',
    [],
    'fn f(x: Int | String) -> Int:\n  match x:\n    case Int as n: n\n    case String as s: s.length()\n',
  ],
  [
    'u1_match_guard_upcast',
    [],
    'fn f(x: Int | String) -> Int:\n  match x:\n    case Int as n if (n as Int?) != none: n\n    case _: 0\n',
  ],
  ['u1_is_then_as_expr', [], 'fn f(x: Int | String) -> Bool:\n  (x is Int) as Bool\n'],
  ['u1_as_then_is', [], 'fn f(x: Int) -> Bool:\n  x as Int | String is Int\n'],
  ['u1_as_is_paren', [], 'fn f(x: Int) -> Bool:\n  (x as Int | String) is Int\n'],
  [
    'u1_for_header',
    [],
    'fn f(xs: Array<Int>) -> Int:\n  let n = 0\n  for x in xs as Array<Int>:\n    n += x\n  n\n',
  ],
  ['u1_if_cond', [], 'fn f(x: Int) -> Int:\n  if (x as Int?) == none:\n    return 1\n  2\n'],
  [
    'u1_lambda_body',
    [],
    'fn f() -> Int:\n  const g = fn(a: Int) -> Int?: a as Int?\n  g(1) ?? 0\n',
  ],
  [
    'u1_variant_enum_resets',
    [5013],
    'enum D:\n  A\n  R(by: String)\nfn f(d: D) -> String:\n  if d is R(...):\n    return (d as D).by\n  "-"\n',
  ],
  [
    'u1_variant_enum_kept',
    [],
    'enum D:\n  A\n  R(by: String)\nfn f(d: D) -> String:\n  if d is R(...):\n    const e = d as D\n    return d.by\n  "-"\n',
  ],
  [
    'u1_variant_ctor_to_enum',
    [5013],
    'enum D:\n  A\n  R(by: String)\nfn f() -> String:\n  const e = R(by: "x") as D\n  e.by\n',
  ],
  [
    'u1_overload_choice_wide',
    [5009],
    'fn pick(x: Int) -> String: "int"\nfn pick(x: Int?) -> String: "opt"\nfn f() -> String:\n  let x: Int? = 5\n  pick(x as Int?)\n',
  ],
  ['u1_generic_upcast', [], 'fn f<T>(x: T) -> T?:\n  x as T?\n'],
  [
    'u1_assign_target_err',
    [2018, 5009],
    'fn f() -> Int:\n  let x: Int? = 5\n  (x as Int?) = none\n  0\n',
  ],
  [
    'u1_amp_of_upcast_err',
    [2023, 5009],
    'fn take(x: &Int?) -> Unit:\n  x = none\nfn f() -> Int:\n  let x: Int? = 5\n  take(&(x as Int?))\n  0\n',
  ],
  ['u1_never_upcast', [], 'fn f() -> Int:\n  panic("x") as Int\n'],
  [
    'u1_upcast_in_decl_declared_type',
    [5009, 5016],
    'fn f() -> Int:\n  let y: Int? = 5 as Int?\n  y + 1\n',
  ],
  [
    'u1_upcast_decl_start_wide_no_5421',
    [5009],
    'fn f() -> Int:\n  let y = 5 as Int?\n  if y == none:\n    return 1\n  2\n',
  ],
  [
    'u1_upcast_decl_assign_none_ok',
    [],
    'fn f() -> Int:\n  let y = 5 as Int?\n  y = none\n  y ?? 0\n',
  ],
  [
    'u1_narrowed_after_upcast_decl_test',
    [5009, 5009],
    'fn f() -> Int:\n  let x: Int? = 5\n  let y = x as Int?\n  if y != none:\n    return y + 1\n  0\n',
  ],
  ['u1_literal_type', [], 'fn f() -> Int:\n  const x = 1 as 1 | 2\n  0\n'],
  ['u1_literal_type_err', [5001], 'fn f() -> Int:\n  const x = 3 as 1 | 2\n  0\n'],
  [
    'u1_struct_to_shape',
    [],
    'struct P:\n  a: Int\n  b: Int\nfn f() -> Int:\n  const p = P{a: 1, b: 2} as P\n  p.a\n',
  ],
  ['u1_as_in_const_module', [], 'const k = 3 as Int?\nfn f() -> Int:\n  k ?? 0\n'],
  ['u1_as_in_argument', [], 'fn g(x: Int?) -> Int: x ?? 0\nfn f() -> Int:\n  g(3 as Int?)\n'],
  ['u1_as_in_return', [], 'fn f() -> Int?:\n  return 3 as Int?\n'],
  ['u1_as_in_list', [], 'fn f() -> Int:\n  const xs = [1 as Int?, none]\n  xs.length()\n'],
  [
    'u1_as_in_struct_field',
    [],
    'struct S:\n  v: Int?\nfn f() -> Int:\n  const s = S{v: 3 as Int?}\n  s.v ?? 0\n',
  ],
  [
    'u2_select_as_binding_unaffected',
    [],
    'ista async fn f(s: Slot<Int>) -> Int:\n  await select:\n    case s.read() as n: n\n    case s.take() as m: m\n',
  ],
  [
    'u2_select_upcast_future_parens',
    [],
    'ista async fn f(s: Slot<Int>) -> Int:\n  await select:\n    case (s.read() as Future<Int, "ista">) as n: n\n',
  ],
  [
    'u2_select_upcast_in_body',
    [],
    'ista async fn f(s: Slot<Int>) -> Int:\n  const r = await select:\n    case s.read() as n: n as Int?\n    case s.take() as m: m as Int?\n  r ?? 0\n',
  ],
  ['u2_import_as_still', [], "import * as runtime from 'runtime'\nfn f() -> Int: 1\n"],
  ['u2_as_in_map_literal', [], 'fn f() -> Int:\n  const m = ["a": 1 as Int?]\n  0\n'],
  [
    'u2_as_in_if_expression_value',
    [],
    'fn f(c: Bool) -> Int:\n  const x = if c: 1 as Int? else: none\n  x ?? 0\n',
  ],
  [
    'u2_as_in_match_scrutinee',
    [],
    'fn f(x: Int) -> Int:\n  match x as Int | String:\n    case Int as n: n\n    case String: 0\n',
  ],
  [
    'u2_as_pattern_after_is_then_as_type',
    [],
    'fn f(x: Int | String) -> Int:\n  if x is Int as n and (n as Int?) != none:\n    return n\n  0\n',
  ],
  [
    'u2_as_in_guard_no_parens',
    [],
    'fn f(x: Int | String) -> Int:\n  match x:\n    case Int as n if n as Int? != none: n\n    case _: 0\n',
  ],
  [
    'u2_as_after_case_pattern_binding_conflict',
    [],
    'fn f(x: Int | String) -> Int:\n  match x:\n    case Int as n: n as Int\n    case _: 0\n',
  ],
  ['u2_as_optional_then_coalesce_space', [], 'fn f(x: Int?) -> Int:\n  x as Int? ?? 0\n'],
  ['u2_as_optional_coalesce_nospace', [5001, 5406], 'fn f(x: Int?) -> Int:\n  x as Int??0\n'],
  [
    'u2_as_union_then_coalesce',
    [5001],
    'fn f(x: Int?) -> Int:\n  (x as Int | String | None) ?? 0 + 1\n',
  ],
  [
    'u2_as_in_assign_rhs',
    [],
    'fn f() -> Int:\n  let y: Int | String = 1\n  y = 2 as Int | String\n  0\n',
  ],
  ['u2_as_chain_member_after_paren', [], 'struct S:\n  v: Int\nfn f(s: S) -> Int:\n  (s as S).v\n'],
  ['u2_as_ref_param', [], 'fn f(x: &Int?) -> Int:\n  const y = x as Int?\n  y ?? 0\n'],
  ['u2_as_on_handle_deref', [], 'fn f(x: Int) -> Int:\n  x as Int\n'],
  [
    'u2_as_trailing_lambda_arg',
    [],
    'fn f(xs: Array<Int>) -> Int:\n  xs.map { it as Int? }.length()\n',
  ],
  [
    'u2_as_with_await',
    [],
    'ista async fn g() -> Int: 1\nista async fn f() -> Int:\n  const x = await g() as Int?\n  x ?? 0\n',
  ],
  [
    'u3_list_cont_as',
    [],
    'fn g(a: Int?, b: Int) -> Int: b\nfn f(x: Int?) -> Int:\n  g(\n    x\n      as Int?,\n    2\n  )\n',
  ],
  [
    'u3_list_cont_as_end',
    [],
    'fn g(a: Int?, b: Int) -> Int: b\nfn f(x: Int?) -> Int:\n  g(\n    x as\n      Int?,\n    2\n  )\n',
  ],
  [
    'u3_list_item_as_type_then_item',
    [],
    'fn g(a: Int?, b: Int) -> Int: b\nfn f(x: Int?) -> Int:\n  g(\n    x as Int?\n    3\n  )\n',
  ],
  [
    'u3_list_type_next_line_start',
    [],
    'fn f(x: Int) -> Int:\n  const ys = [\n    x as Int?\n    none\n  ]\n  ys.length()\n',
  ],
  [
    'u3_list_as_union_multiline',
    [],
    'fn f(x: Int) -> Int:\n  const ys = [\n    x as Int | String\n    "a"\n  ]\n  ys.length()\n',
  ],
  [
    'u3_list_as_type_args_next_line',
    [],
    'fn f(x: Int) -> Int:\n  const ys = [\n    [x] as Array<Int>\n    [3]\n  ]\n  ys.length()\n',
  ],
  [
    'u3_list_as_array_item_followed_by_paren_item',
    [],
    'fn f(x: Int) -> Int:\n  const ys = [\n    x as Int?\n    (1 as Int?)\n  ]\n  ys.length()\n',
  ],
  [
    'u3_list_as_union_then_negative_item',
    [],
    'fn f(x: Int) -> Int:\n  const ys = [\n    x as Int | None\n    -1\n  ]\n  ys.length()\n',
  ],
  [
    'u3_list_as_type_then_none_item',
    [],
    'fn f(x: Int) -> Int:\n  const ys = [\n    x as Int?\n    none\n    x as Int?\n  ]\n  ys.length()\n',
  ],
  [
    'u4_trait_obj_type',
    [5013],
    'trait Shower:\n  fn show(self: Self) -> String\nstruct Box { label: String }\nfn show(self: Box) -> String: self.label + "!"\nfn f() -> Int:\n  const s = Box{label: "a"} as any(Shower)\n  s.label + 1\n',
  ],
  [
    'u4_generic_container_upcast',
    [],
    'fn f(xs: Array<Int>) -> Int:\n  const ys = xs as Array<Int>\n  ys.length()\n',
  ],
  ['u4_never_to_any_type', [], 'fn f() -> Int:\n  const x = panic("p") as Int\n  x\n'],
  [
    'u4_narrowed_decl_start',
    [5009],
    'fn f(x: Int | String) -> Int:\n  if x is Int:\n    let y = x as Int | String\n    if y is Int:\n      return 1\n  0\n',
  ],
  [
    'u4_upcast_decided_5421_none',
    [],
    'fn f(x: Int) -> Int:\n  if (x as Int?) == none:\n    return 1\n  2\n',
  ],
  [
    'u4_upcast_decided_5421_is',
    [5421],
    'fn f(x: Int) -> Int:\n  if x is Int:\n    return 1\n  2\n',
  ],
  [
    'u4_upcast_wide_is_not_decided',
    [],
    'fn f(x: Int) -> Int:\n  if (x as Int | String) is String:\n    return 1\n  2\n',
  ],
];

describe('an upcast', () => {
  it.each(rows)('%s', (_, expected, source) => {
    expect(reported(source).codes.toSorted()).toEqual(expected);
  });

  it('converts the value into the type written, as fitting it there would', async () => {
    const body = [
      'const a = 3 as Int?',
      'const b = 4 as Int | String',
      'const c = a as Int? ?? 0',
      'const d = match b:',
      '  case Int as n: n',
      '  case String: 0',
      '`${a == none} ${c + d}`',
    ].join('\n');
    expect(await mainGives('String', body)).toBe('false 7');
  });
});
