# Policy-Driven Exact Arithmetic (PDEA)

The owner supplied the specification on 2026-11-27 as the requirements for
the fork's exact numeric type:

- [pdea/policy-driven-exact-arithmetic.md](pdea/policy-driven-exact-arithmetic.md),
  v0.1: the mathematical model `(n / d) * 2^e` in canonical form, the logical
  bit budget, symbolic overflow, the algorithms, execution limits, the Rust
  core, the WASM boundary and interchange.
- [pdea/pdea-elm-addendum-v0.2.md](pdea/pdea-elm-addendum-v0.2.md): Elm
  integration. It supersedes v0.1 on Elm compatibility, policy binding and
  syntax: the new domain is additive and opt-in, policies live in types,
  phantom types come before const-like type arguments.

Both are proposals. Nothing in them has been implemented or measured.

## Owner direction since (2026-11-27)

- **Policies decide totality.** "The spec says that you can define a
  policy, and the policy could (and should) be able to enforce decisions
  such as this. If it doesn't, we should modify the spec to make it
  possible." Here, "this" is quiet_depths' requirement that `+`, `-`, `*` and
  comparisons always return a number, never a Maybe or Result. So the two
  documents do not conflict: total arithmetic is one policy among others.
- **Exact is a new built-in numeric type**, with the spec's aliases and
  extensions (budget arguments such as `Exact 64 ...`).
- **An example policy to support:** every number representable and finite
  between -MAX(64) and +MAX(64), where +MAX(64) is mantissa 2^64 - 1 at
  exponent 0; a nonzero result smaller in magnitude than MIN(64) becomes
  -MIN(64) or +MIN(64), where MIN(64) is mantissa 1 at the smallest exponent
  representable in 64 bits (the owner estimates -63).
- **The arithmetic runs in WASM compiled from the Rust core.** Kernel
  JavaScript is only the bridge. The math operations are defined in Rust
  and called through WASM from the new Elm interface.
- **Fast paths for common budgets.** Optimize 16, 32, 64 and 128 bits; the
  unlimited budget uses a bignum implementation for the mantissas (the
  spec's small-integer optimization, section 8.3).
- **Exact carries a numerator and a denominator** (and the binary
  exponent), as in the spec's `(n / d) * 2^e`.

## Amendments the spec needs

1. Section 3.3 requires a configurable execution limit on every operation.
   A total policy needs "no per-operation limit" as a valid setting;
   exhausting memory is then a host failure, as for any Elm program.
2. Section 5.1 allows saturation only with an explicit interval and a result
   marked as clipped, and forbids it for an unrepresentable value inside the
   interval. The example policy needs saturation that returns a plain value
   of the type, a rule for underflow to ±MIN (the spec has no underflow
   concept), and a rounding rule for in-range results that do not fit the
   budget.
3. Addendum section 6.3 makes comparison return a Result and keeps Exact out
   of `comparable`. Under a total policy (no exceeded states, no work limit),
   comparison is total, so that policy can offer an infallible comparison.

## Answered (owner, 2026-11-27 23:30 to 23:45)

- **In-range results that do not fit** round to the best rational
  approximation whose components fit (continued fractions), with a fixed
  tie rule.
- **Binary exponent**, as the spec says; no decimal or base-256 comparison.
- **The Rust core has its own repository**, `pdea` (created 2026-11-27,
  public at github.com/pmarreck/pdea since 2026-11-28, with its own agent), consumed here as a pinned flake
  input. The Elm side (type, literals, operators, kernel bridge) stays in
  this fork; the ABI is negotiated between the two projects' agents.
- **Width.** The owner's packed picture is a word holding a sign, a signed
  exponent field and the mantissa (for 64 bits: a 7-bit exponent, -64..+63).
  With a numerator and a denominator sharing the mantissa, the packing also
  records where the numerator ends. The owner found 64 bits cramped and
  asked for **128 bits as the default if it costs little**, aligned with
  machine words, and to **experiment with Exact(64) and Exact(128)** first.
- **Proofs:** try Rust's own verification tooling (Verus, Kani, Creusot)
  before Lean 4.

## Open questions for the owner (earlier list; the first three are now answered above)

- **MAX(64) and MIN(64) against the bit budget.** Under the spec's cost
  `2 + L(n) + L(d) + L(|e|)`, 2^64 - 1 at exponent 0 costs 68 bits, so it
  does not fit a 64-bit budget, while 2^(2^59) does. The example range is
  therefore a separate policy from the budget. Which does "64" name: the
  budget, the range, or both under a different cost formula?
- **Rounding inside the range.** 1/3 times a large odd number can exceed any
  finite budget without leaving the range. Which representable value does
  the total policy return?
- **Exponent base.** The spec fixes a binary exponent with odd numerator and
  denominator. Earlier the owner asked to measure binary, decimal and
  base-256 exponents. Keep that measurement, or adopt the spec's choice?
- **Where the Rust core lives.** The spec's `pdea/` workspace is
  language-neutral, which suggests its own repository consumed by this fork
  as a flake input; it could also live here.
- **Name.** The quiet_depths briefing says Num; the spec and the owner's
  latest direction say Exact. This plan uses Exact from now on.

## First measurements from the pdea project (2026-11-28 00:37)

The pdea agent measured four unfrozen packed profiles (its write-up:
`docs/plan_context/exact-64-128-experiment.md` in the pdea repository,
commit 8e1ae14, local only). A 64-bit word balances at about 24-bit odd
numerator and denominator and holds 1/10^19; a 128-bit word with an 8-bit
exponent balances at about 54 bits each and holds 1/10^46. Small
operations took about 90 to 160 ns natively and 230 to 450 ns under
Wasmtime, with no stable extra cost for the 128-bit word on those inputs.
That supports 128 bits as the default; the layout is still the owner's to
freeze. The WASM ABI is not designed yet: the module exports only a
version and a self-test. The first operations the Elm bridge needs are
version, encode and decode, add, subtract, multiply, divide and compare;
128-bit values cross as two i64 values or a length-delimited buffer.

## Layout frozen (owner, 2026-11-28 01:15)

"Freeze it." The frozen layout is exact128-e8 from the pdea experiment:
1 sign bit, an 8-bit biased exponent (-128 through 127), two 7-bit length
fields and a 105-bit payload that the odd numerator and denominator share.
Their leading and trailing 1 bits are implied, so their bit lengths satisfy
L_n + L_d <= 109: about 54 bits each when balanced, up to 107 on one side
when the other is 1 or 3. Powers of two live in the exponent. MAX is
(2^107 - 1) * 2^127 and MIN is 2^-128 / (2^107 - 1). Exact(64) stays
unfrozen.

With MAX and MIN fixed, the total policy applies: + - * saturate to ±MAX,
a nonzero result below MIN in magnitude becomes ±MIN, and an in-range
result that does not fit becomes the best rational approximation that
fits. The pdea agent was asked to add total exports (status 4 marks an
inexact result) next to the checked ones, which keep returning "does not
fit", and to define the approximation's tie rule in the amended spec.

## The split is a build-time choice (owner, 2026-11-28 01:30)

When the freeze was relayed, exact128-e12 (12-bit exponent, about 10^616,
44 decimal places instead of 46) was not shown to the owner; e8 tops out
near 2.8 x 10^70. His direction: make the exponent/payload divide
configurable at compile time, lowered to literal constants, so it is easy
to change. pdea's core is already `Exact<W, const EXP, const LEN>`, so the
remaining work is a build-time profile selection for the WASM module, an
exported profile description the Elm bridge checks, and vectors and
proofs kept generic over the profile. exact128-e8 remains the default
build. The 40-byte ABI v2 records do not change between profiles; a
serialized Exact is portable only between builds of the same profile.

## ABI version 2 delivered (2026-11-28 02:14)

pdea commits 3787fac (module) and 0f95071 (contract,
`docs/plan_context/phase-a-abi.md` in that repository). Status 4
marks an inexact total result; `pdea_profile` returns the exponent width
and writes a 24-byte descriptor. An independent node consumer passes 48/48
on exact128-e8; exact128-e12's total underflow returned status 5, reported
back and fixed in pdea 5af19f1 (both profiles pass at c9b15b3). Rounding a
total result took 140 ms to 17.6 s, also reported; pdea fe70508 added
64-bit arithmetic for small operands and bounded the rounding search, and
in node the reported totals now take 61 to 177 ms. pdea f246a87 cut the
work per rounding candidate: at e4ce7e5 the same totals take 5 to 39 ms
with the same records, and a rounded step of a damping loop about 45 ms.
pdea 516e17f added checked scalar exports to ABI version 2 (`pdea_recip`,
`pdea_powi`, `pdea_sqrt`, `pdea_root`, `pdea_floor`, `pdea_ceil`,
`pdea_trunc`, and `pdea_quot_rem`, `pdea_div_euclid` and `pdea_mod_by`,
which put the quotient at OUT and the remainder at TEXT); the modules grew
to about 116.5 KB. The Elm side does not use them yet. Details:
docs/plan_context/exact-elm-design.md.
