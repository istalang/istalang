Write `expressions.ista`: whole-number expressions, read from text, written back and worked out. It exports:

- the enum `Expr`: `Number(value: Int)`, `Name(name: String)`, `Negate(of: Expr)` and
  `Binary(op: Op, left: Expr, right: Expr)`, with `enum Op { Add, Subtract, Multiply, Divide }`;
- `struct Problem { at: Int, message: String }`;
- `parse(text: String) -> Result<Expr, Problem>`. A number is digits; a name is a letter, then letters and
  digits. `*` and `/` bind tighter than `+` and `-`; all four group from the left; a `-` before an operand
  negates it, binds tightest and may repeat (`--2`); parentheses group; spaces between are ignored. What
  can't be read is a `Problem` with `at`, the position in the text, counting from 0, of the first character
  that doesn't fit, or the text's length when it ends too soon, and any message;
- `show(expr: Expr) -> String`, the expression as text with one space around each binary operator, none
  after a negation, and parentheses only where reading it back would otherwise give another expression;
- `evaluate(expr: Expr, names: Map<String, Int>) -> Result<Int, String>`. Division drops the fraction, so
  `-7 / 2` is `-3`. Dividing by zero is `Err("division by zero")`, and a name `names` doesn't hold is
  `Err("unknown name: <name>")`. The left side is worked out first, so its error is the one given.
