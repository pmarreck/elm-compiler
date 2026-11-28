# Requirements from quiet_depths

quiet_depths is a browser simulation game whose simulation is being ported
from TypeScript to Elm, module by module, with differential tests proving each
module bit-exact against the TypeScript. Its priorities, in order: no runtime
errors, then determinism and correctness. It will consume this compiler as a
Nix flake input. It stays on `Float` until its simulation switches over.

What it needs from the fork, in order:

1. The let-annotation crash fixed.
2. A kernel-backed `Num` package (Level 1).
3. Operators on `Num` (Level 2).
4. A measurement of `Num` as kernel JavaScript, as WASM and as bare `Float`.

## 1. Type-solver crashes

Annotating a `let` binding with type variables that the enclosing signature
does not bind, when the binding is not actually polymorphic, crashes Elm 0.19.2
in `compiler/src/Type/Solve.hs` (`[rank = 3]`, then `thread blocked
indefinitely in an MVar operation`) instead of reporting a type error. The
original reproduction is a record annotation inside a `let` in a larger module;
reducing it to a single-file SSCCE is part of the work.

The same family is open upstream: elm/compiler #2206 (closest), #2100, #1639,
#2014, #2185, #2301, #2153, #2001, #2066, #2013, #2077, #2146, #2176, #1789.
Fix every one that reproduces.

## Code generation the port works around

Possible fork targets, not yet requested as work items:

- `<`, `<=`, `>`, `>=` between two non-literal operands compile to
  `_Utils_cmp`, which orders NaN as greater, so `a > b` and `a >= b` are true
  when either side is NaN. Native operators are emitted only when one side is
  a literal.
- Under `--optimize`, `x == 0` compiles to `!x` (true for NaN) and `x /= 0` to
  `!!x`.
- `//` and `truncate` go through `| 0` and wrap past 32 bits.
- `Basics.max`, `min` and `abs` differ from JavaScript on NaN and signed zero
  (elm/core, not the compiler).
- Calls to multi-argument functions go through `A2`/`F2`. An opaque wrapper
  around `Float` runs a tight arithmetic kernel 43 times slower than bare
  `Float`, all of it call overhead. Direct calls at known arity would help any
  non-`Float` number type.

## 2. Level 1: a kernel-backed `Num`

Elm 0.19 allows kernel JavaScript only in `elm/*` and `elm-explorations/*`
packages. The fork can relax that, or a Nix-built `ELM_HOME` can supply such a
package. An opaque `Num` holding a signed mantissa and a signed exponent:

- precision at least a double's (53-bit mantissa or wider) with
  round-half-even;
- no NaN or Infinity: division by zero, out-of-domain roots and logarithms,
  and overflow return `Maybe` or `Result`;
- deterministic transcendentals (sin, cos, atan2, exp, log, sqrt, hypot)
  implemented in the package, not through `Math.*`, whose results ECMAScript
  leaves engine-dependent;
- conversion to and from `Float`, and JSON encoding.

Open decision: a binary exponent (cheap normalization, exact conversion from
doubles) or a decimal one (exact decimal literals such as 0.1).

### Finite and rational by construction (owner, 2026-11-27 19:15)

Prompted by a NaN bug in quiet_depths (a guard `amount <= 0` that NaN passes
left the hull NaN with no error anywhere), the owner asked for a numeric type
that must be rational and finite. For `Num`:

- No NaN or infinity values exist; a mantissa-and-exponent pair has no
  encoding for them, so every `Num` is a finite rational.
- Every operation that could leave the finite rationals says so in its type:
  division by zero, square roots of negatives, logarithms of non-positives,
  `acos` outside [-1, 1], and overflow past the exponent's range (including
  `exp` of large values) return `Maybe`/`Result`, or take a refined argument
  (`NonZero`, `NonNegative`) so the check happens once, where the value is
  made, rather than at every use.
- `fromFloat` is the boundary and returns `Maybe Num` (NaN and infinities
  rejected); decoders and interop meet the type there.
- `+`, `-`, `*` and comparisons stay total, apart from overflow if the
  exponent is bounded. Open: whether overflow returns `Maybe`, saturates or
  grows the exponent; the exponent-base measurements can inform it.

A stock-Elm opaque `Finite` wrapping `Float` gives the same guarantee only if
every `+` and `*` returns `Maybe`, because `Float` overflows; the fork's
dedicated operators remove that ceremony.

### Kernel JavaScript stays narrow

Elm's no-runtime-errors guarantee rests partly on banning hand-written
JavaScript outside the official packages: the type checker cannot see inside
kernel code. Owner direction (2026-11-27): the fork admits kernel JavaScript
only for its own `Num` package (including the WASM experiment), never for
applications or arbitrary packages. Because the fork writes all of that code,
it can carry its own assurance:

- fuzzing against an exact rational oracle, concentrated on boundaries (zero,
  extreme mantissas and exponents, rounding ties) and long chains of
  consecutive operations, failing on any thrown exception, non-canonical
  result or rounding error beyond half an ulp;
- Lean 4 proofs of the arithmetic and rounding against a model of the
  operations, sharing one specification with the fuzzer so each checks the
  other.

## 3. Level 2: operators

The type checker hard-codes `number` and `comparable` as Int and Float (plus
the other comparables), and code generation runs after types are erased and
always emits JavaScript `+` for `Basics.add`. Operators on `Num` need
type-directed code generation. Runtime dispatch in every arithmetic operation
should be avoided.

Number-polymorphic functions are compiled once. `List.sum`, `List.product`,
`max`, `min`, `abs`, `clamp`, `negate` and user code with `number` in its
signature compile to JavaScript `+`, `*` and `<`. If `Num` merely joins
`number`, the checker accepts `List.sum` over `Num` and the output applies
JavaScript `+` to objects: wrong results, not an error. The same holds for
`comparable` (`compare`, non-literal `<`, `List.sort`, `Dict` and `Set` keys
all use the structural `_Utils_cmp`) and for `==` (structural `_Utils_eq` is
correct only for a canonical representation with a single zero).

Options:

1. Specialize each number- or comparable-polymorphic function per numeric
   type it is used at (whole-program, so call-site types are known; costs code
   size).
2. Dictionary passing (changes the calling convention, slows polymorphic Int
   and Float code).
3. Keep `Num` out of `number` and `comparable` and give it its own operators.
4. Runtime dispatch in the kernel (taxes every Int and Float operation;
   probably ruled out).

Whatever is chosen, a test should run every core function with a `number` or
`comparable` signature on `Num` and fail if any reaches a JavaScript operator.

Also open: how number literals are typed.

## Compatibility: stock Elm by default

Owner requirement (2026-11-27): a project that switches to this fork for its
bug fixes must not break or change behavior. Standard Elm number semantics
stay the default.

Proposed design (awaiting the owner's confirmation):

- **`Int` and `Float` never change meaning.** A project-wide switch that
  reinterpreted `Float` would also change every dependency's arithmetic, and
  it cannot deliver `Num`'s main property: total functions with partiality in
  the types. `Basics.(/)` returns `Float`, so a `Num` division that returns
  `Maybe` cannot sit behind the same signature without breaking existing code.
- **`Num` is opt-in by use.** It is a separate type in the fork's own package;
  a project that never imports it compiles exactly as before.
- **A switch selects `Num`'s lowering, not Elm's numbers.** Kernel JavaScript
  or WASM is a backend choice that only affects code using `Num`.
- **Fork changes fall into three classes.** Fixes that turn a compiler crash
  into a diagnostic change no valid program, so they are on by default. Changes
  to the runtime behavior of stock types (NaN in comparisons, `x == 0` under
  `--optimize`, `//` wrapping) change observable output, so they are opt-in and
  off by default. New features (`Num`, its operators) are opt-in by use.
- **Where the configuration lives is open.** elm.json is read by other tools
  (elm-review, elm-test, editors), so a new field may need checking against
  them; a compiler flag is simpler but makes output depend on how the compiler
  was invoked.

## 4. WASM measurement

Stock Elm cannot call WASM synchronously; the fork can. Measure `Num`
operations as kernel JavaScript (`Math.clz32`, `Math.imul`, typed-array bit
access), as WASM (native i64) and as bare `Float`. Boundary costs to watch: a
JavaScript-to-WASM call costs a few nanoseconds, i64 crosses as BigInt, multi-
value returns allocate arrays, and values kept in WASM memory behind handles
are invisible to the garbage collector.

quiet_depths' baseline (Node 24, `--optimize`, one tick's arithmetic in
miniature): `Float` 4.0 ns per step; an opaque wrapper 173 ns (43 times); a
pure-Elm 26-bit mantissa 1,040 ns (257 times), drifting 0.32% over two million
steps. Its unmeasured estimate for a double-precision kernel JavaScript `Num`
is 80 to 150 times `Float`.

## Boundaries

Anything posted upstream (issues, comments, pull requests) needs the owner's
approval first.
